"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { browserAssetBaseUrl } from "@/packages/audio-engine/src/browser-assets";
import { LOCAL_AI_SAMPLE_RATE, safeDownloadName } from "@/packages/audio-engine/src/local-audio";
import type { LocalSeparationMode, LocalSeparatorRequest, LocalSeparatorResponse } from "@/packages/audio-engine/src/local-separator-protocol";
import {
  createLocalSeparatorWorker,
  terminateLocalSeparatorWorker,
} from "@/packages/audio-engine/src/local-separator-worker-loader";

type Phase = "idle" | "decoding" | "model" | "engine" | "separating" | "encoding" | "ready";
type OutputStem = "vocals" | "instrumental" | "drums" | "bass" | "other";
type OutputFile = { stem: OutputStem; url: string; downloadName: string };

const stemLabels: Record<OutputStem, string> = {
  vocals: "人聲",
  instrumental: "伴奏",
  drums: "鼓",
  bass: "貝斯",
  other: "其他樂器",
};

const phaseLabels: Record<Phase, string> = {
  idle: "尚未開始",
  decoding: "讀取音訊",
  model: "載入 AI 模型",
  engine: "建立 AI 引擎",
  separating: "AI 分離中",
  encoding: "製作 WAV",
  ready: "完成",
};

const FILE_DECODE_TIMEOUT_MS = 30_000;
const FILE_READ_TIMEOUT_MS = 30_000;
const FILE_MODEL_STALL_TIMEOUT_MS = 45_000;
const FILE_ENGINE_TIMEOUT_MS = 90_000;
const FILE_SEPARATION_STALL_TIMEOUT_MS = 180_000;
const FILE_ENCODING_TIMEOUT_MS = 60_000;

export function FileSeparationPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<LocalSeparationMode>("two_stem");
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [backend, setBackend] = useState("");
  const [results, setResults] = useState<OutputFile[]>([]);
  const workerRef = useRef<Worker | null>(null);
  const workerTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resultUrlsRef = useRef<string[]>([]);
  const localUrl = useMemo(() => file ? URL.createObjectURL(file) : "", [file]);
  const selectedSummary = file
    ? `${file.name} · ${(file.size / 1024 / 1024).toFixed(1)} MB`
    : "MP3、WAV、FLAC、M4A、MP4";

  useEffect(() => () => { if (localUrl) URL.revokeObjectURL(localUrl); }, [localUrl]);
  useEffect(() => () => {
    if (workerTimeoutRef.current !== null) clearTimeout(workerTimeoutRef.current);
    terminateLocalSeparatorWorker(workerRef.current);
    resultUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function clearResults(): void {
    resultUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    resultUrlsRef.current = [];
    setResults([]);
  }

  function chooseFile(next: File | null): void {
    if (busy) return;
    clearResults();
    setError("");
    setPhase("idle");
    setProgress(0);
    setFile(next);
  }

  async function startSeparation(): Promise<void> {
    if (!file || busy) return;
    if (file.size > 250 * 1024 * 1024) {
      setError("檔案不可超過 250MB。");
      return;
    }
    clearResults();
    setBusy(true);
    setError("");
    setBackend("");
    setPhase("decoding");
    setProgress(3);

    try {
      let encoded: ArrayBuffer;
      try {
        encoded = await withTimeout(
          file.arrayBuffer(),
          FILE_READ_TIMEOUT_MS,
          "檔案讀取逾時，請重新選擇檔案。",
        );
      } catch (caught) {
        const reason = caught instanceof Error ? caught.message : "無法讀取檔案。";
        throw new Error(`檔案讀取失敗：${reason}`);
      }
      // File decoding does not need an output device. OfflineAudioContext also
      // works on desktops without an active speaker and in automated QA.
      let context: OfflineAudioContext;
      try {
        context = new OfflineAudioContext(1, 1, LOCAL_AI_SAMPLE_RATE);
      } catch (caught) {
        const reason = caught instanceof Error ? caught.message : "無法建立音訊引擎。";
        throw new Error(`音訊引擎建立失敗：${reason}`);
      }
      let audio: AudioBuffer;
      try {
        audio = await withTimeout(
          context.decodeAudioData(encoded),
          FILE_DECODE_TIMEOUT_MS,
          "音訊解碼逾時，請改用較短的 MP3 或 WAV。",
        );
      } catch (caught) {
        const reason = caught instanceof Error ? caught.message : "無法解碼音訊。";
        throw new Error(`音訊解碼失敗：${reason}`);
      }
      const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
      const durationLimit = memory <= 4 ? 8 * 60 : 20 * 60;
      if (audio.duration > durationLimit) throw new Error(`這台裝置單次最多處理 ${durationLimit / 60} 分鐘音訊。`);
      const left = new Float32Array(audio.getChannelData(0));
      const right = new Float32Array(audio.numberOfChannels > 1 ? audio.getChannelData(1) : audio.getChannelData(0));
      const requestId = createRequestId();
      const worker = await createLocalSeparatorWorker("local-ai-separator");
      workerRef.current = worker;
      worker.onmessage = (event: MessageEvent<LocalSeparatorResponse>) => handleWorkerMessage(event.data, requestId, file.name);
      worker.onerror = (event) => {
        const reason = event.message?.trim();
        finishWithError(reason ? `本機 AI 啟動失敗：${reason}` : "本機 AI Worker 啟動失敗。");
      };
      worker.onmessageerror = () => finishWithError("本機 AI 通訊失敗，請重新整理後再試。");
      armWorkerTimeout(15_000, "AI Worker 啟動逾時，請重新整理後再試。");
      const initializeRequest: LocalSeparatorRequest = {
        type: "initialize",
        backendPreference: "auto",
        assetBaseUrl: browserAssetBaseUrl(),
      };
      worker.postMessage(initializeRequest);
      const request: LocalSeparatorRequest = { type: "separate", requestId, mode, left: left.buffer, right: right.buffer };
      worker.postMessage(request, [left.buffer, right.buffer]);
    } catch (caught) {
      finishWithError(caught instanceof Error ? readableDecodeError(caught.message) : "無法讀取這個檔案。");
    }
  }

  function handleWorkerMessage(message: LocalSeparatorResponse, requestId: string, sourceName: string): void {
    if (message.type === "booted") {
      setPhase("model");
      setProgress(5);
      armWorkerTimeout(FILE_MODEL_STALL_TIMEOUT_MS, "AI 模型載入逾時，請檢查網路後重試。");
      return;
    }
    if (message.type === "model-progress") {
      const ratio = message.total > 0 ? message.loaded / message.total : 0;
      setPhase("model");
      setProgress(5 + Math.round(ratio * 25));
      armWorkerTimeout(FILE_MODEL_STALL_TIMEOUT_MS, "AI 模型載入逾時，請檢查網路後重試。");
      return;
    }
    if (message.type === "engine-progress") {
      setBackend(message.backend);
      setPhase("engine");
      setProgress(30);
      armWorkerTimeout(FILE_ENGINE_TIMEOUT_MS, "AI 引擎建立逾時，請使用支援 WebGPU 的 Chrome 或 Edge。 ");
      return;
    }
    if (message.type === "ready") {
      setBackend(message.backend);
      setPhase("separating");
      setProgress(32);
      armWorkerTimeout(FILE_SEPARATION_STALL_TIMEOUT_MS, "AI 分離逾時，請改用較短的音檔。");
      return;
    }
    if (message.type === "separation-progress" && message.requestId === requestId) {
      setPhase("separating");
      setProgress(32 + Math.round(message.progress * 60));
      armWorkerTimeout(FILE_SEPARATION_STALL_TIMEOUT_MS, "AI 分離逾時，請改用較短的音檔。");
      return;
    }
    if (message.type === "encoding" && message.requestId === requestId) {
      setPhase("encoding");
      setProgress(94);
      armWorkerTimeout(FILE_ENCODING_TIMEOUT_MS, "WAV 製作逾時，請改用較短的音檔。");
      return;
    }
    if (message.type === "file-result" && message.requestId === requestId) {
      const base = safeDownloadName(sourceName);
      const nextResults = message.files.map(({ stem, wav }) => {
        const url = URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
        resultUrlsRef.current.push(url);
        return { stem, url, downloadName: `${base}-${stem}.wav` };
      });
      setResults(nextResults);
      setPhase("ready");
      setProgress(100);
      setBusy(false);
      clearWorkerTimeout();
      terminateLocalSeparatorWorker(workerRef.current);
      workerRef.current = null;
      return;
    }
    if (message.type === "error" && (!message.requestId || message.requestId === requestId)) finishWithError(message.message);
  }

  function cancel(): void {
    clearWorkerTimeout();
    terminateLocalSeparatorWorker(workerRef.current);
    workerRef.current = null;
    setBusy(false);
    setPhase("idle");
    setProgress(0);
  }

  function finishWithError(message: string): void {
    clearWorkerTimeout();
    terminateLocalSeparatorWorker(workerRef.current);
    workerRef.current = null;
    setBusy(false);
    setPhase("idle");
    setProgress(0);
    setError(message);
  }

  function armWorkerTimeout(milliseconds: number, message: string): void {
    clearWorkerTimeout();
    workerTimeoutRef.current = setTimeout(() => finishWithError(message.trim()), milliseconds);
  }

  function clearWorkerTimeout(): void {
    if (workerTimeoutRef.current === null) return;
    clearTimeout(workerTimeoutRef.current);
    workerTimeoutRef.current = null;
  }

  return <section className="workspace-grid separation-workspace">
    <article className="panel upload-panel">
      <div className="panel-heading"><span className="step-number">01</span><div><h2>選擇檔案</h2><p>{selectedSummary}</p></div></div>
      <label className="dropzone"><input type="file" disabled={busy} accept="audio/*,video/mp4,video/webm" onChange={(event) => chooseFile(event.target.files?.[0] ?? null)} /><span className="dropzone-title">{file ? "更換檔案" : "選擇歌曲或影片"}</span><span>檔案不會上傳</span></label>
      {localUrl && <audio className="source-player" controls preload="metadata" src={localUrl} />}
    </article>

    <article className="panel settings-panel">
      <div className="panel-heading"><span className="step-number">02</span><div><h2>輸出音軌</h2><p>HTDemucs 本機 AI</p></div></div>
      <fieldset><legend>音軌</legend><div className="segmented"><button disabled={busy} type="button" aria-pressed={mode === "two_stem"} className={mode === "two_stem" ? "active" : ""} onClick={() => setMode("two_stem")}>人聲＋伴奏</button><button disabled={busy} type="button" aria-pressed={mode === "four_stem"} className={mode === "four_stem" ? "active" : ""} onClick={() => setMode("four_stem")}>四軌</button></div></fieldset>
      <p className="privacy-note">AI 在此裝置執行，不需帳號或 API Key。</p>
      <button className="primary-action" type="button" disabled={!file || busy} onClick={startSeparation}>{busy ? phaseLabels[phase] : "開始 AI 分離"}</button>
      {busy && <button className="cancel-action" type="button" onClick={cancel}>取消</button>}
    </article>

    <article className="panel status-panel">
      <div className="panel-heading"><span className="step-number">03</span><div><h2>輸出結果</h2><p>{backend || "本機處理"}</p></div></div>
      {phase === "idle" && results.length === 0 && <div className="empty-state">尚未開始</div>}
      {busy && <div className="progress-block"><div className="progress-meta"><span>{phaseLabels[phase]}</span><strong>{progress}%</strong></div><div className="progress-track"><span style={{ width: `${progress}%` }} /></div></div>}
      {results.length > 0 && <div className="result-list">{results.map((result) => <div className="result-item" key={result.stem}><div><strong>{stemLabels[result.stem]}</strong><a className="download-action" href={result.url} download={result.downloadName}>下載 WAV</a></div><audio controls preload="metadata" src={result.url} /></div>)}</div>}
      {error && <p className="error-message">{error}</p>}
    </article>
  </section>;
}

function createRequestId(): string {
  const bytes = new Uint32Array(2);
  crypto.getRandomValues(bytes);
  return `${bytes[0].toString(16)}${bytes[1].toString(16)}`;
}

function readableDecodeError(message: string): string {
  if (/decode|encoding|format|supported/i.test(message)) return "瀏覽器無法讀取這個格式，請改用 MP3、WAV、FLAC 或 M4A。";
  return message;
}

async function withTimeout<T>(promise: Promise<T>, milliseconds: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), milliseconds);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
