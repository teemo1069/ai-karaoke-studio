"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ApiError, SeparationJob, SeparationMode, SeparationTier, UploadTicket } from "@/app/lib/contracts";
import { isTerminalJob } from "@/app/lib/contracts";

const statusLabels: Record<string, string> = {
  uploading: "上傳中", queued: "等待 AI Worker", preprocessing: "音訊標準化",
  separating: "AI 分離中", postprocessing: "音軌拼接", quality_check: "品質檢查",
  encoding: "輸出轉檔", publishing: "準備下載", ready: "處理完成",
  failed_retryable: "暫時失敗，準備重試", failed_permanent: "處理失敗", cancelled: "已取消",
};

function getSessionId() {
  const key = "ai-karaoke-session";
  let value = localStorage.getItem(key);
  if (!value) { value = crypto.randomUUID(); localStorage.setItem(key, value); }
  return value;
}

async function readError(response: Response) {
  const payload = (await response.json().catch(() => null)) as ApiError | null;
  return payload?.error.message ?? `請求失敗（${response.status}）`;
}

export function FileSeparationPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [tier, setTier] = useState<SeparationTier>("fast");
  const [mode, setMode] = useState<SeparationMode>("two_stem");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [job, setJob] = useState<SeparationJob | null>(null);
  const pollRef = useRef<number | null>(null);
  const activeJobId = job?.id;
  const activeJobStatus = job?.status;
  const localUrl = useMemo(() => file ? URL.createObjectURL(file) : "", [file]);

  useEffect(() => () => { if (localUrl) URL.revokeObjectURL(localUrl); }, [localUrl]);
  useEffect(() => {
    if (!activeJobId || !activeJobStatus || isTerminalJob(activeJobStatus)) return;
    pollRef.current = window.setInterval(async () => {
      const response = await fetch(`/api/separations/${activeJobId}`, { headers: { "x-ai-karaoke-session": getSessionId() } });
      if (response.ok) setJob((await response.json()) as SeparationJob);
    }, 2500);
    return () => { if (pollRef.current) window.clearInterval(pollRef.current); };
  }, [activeJobId, activeJobStatus]);

  const selectedSummary = useMemo(() => file ? `${file.name} · ${(file.size / 1024 / 1024).toFixed(1)} MB` : "支援 MP3、WAV、FLAC、M4A、MP4，單檔上限 250MB", [file]);

  async function startSeparation() {
    if (!file || busy) return;
    setBusy(true); setError(""); setJob(null); setUploadProgress(0);
    const sessionId = getSessionId();
    try {
      const ticketResponse = await fetch("/api/uploads/initiate", {
        method: "POST", headers: { "content-type": "application/json", "x-ai-karaoke-session": sessionId },
        body: JSON.stringify({ filename: file.name, mimeType: file.type || "audio/mpeg", sizeBytes: file.size }),
      });
      if (!ticketResponse.ok) throw new Error(await readError(ticketResponse));
      const ticket = (await ticketResponse.json()) as UploadTicket;
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", ticket.uploadUrl);
        xhr.setRequestHeader("content-type", file.type || "audio/mpeg");
        xhr.setRequestHeader("x-ai-karaoke-session", sessionId);
        xhr.upload.onprogress = (event) => event.lengthComputable && setUploadProgress(Math.round((event.loaded / event.total) * 100));
        xhr.onerror = () => reject(new Error("檔案上傳中斷，請重新嘗試。"));
        xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`上傳失敗（${xhr.status}）`));
        xhr.send(file);
      });
      const jobResponse = await fetch("/api/separations", {
        method: "POST", headers: { "content-type": "application/json", "x-ai-karaoke-session": sessionId },
        body: JSON.stringify({ uploadId: ticket.uploadId, tier, mode }),
      });
      if (!jobResponse.ok) throw new Error(await readError(jobResponse));
      setJob((await jobResponse.json()) as SeparationJob);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "建立任務失敗。"); }
    finally { setBusy(false); }
  }

  return <section className="workspace-grid separation-workspace">
    <article className="panel upload-panel">
      <div className="panel-heading"><span className="step-number">01</span><div><h2>選擇檔案</h2><p>{selectedSummary}</p></div></div>
      <label className="dropzone"><input type="file" accept="audio/*,video/mp4,video/webm" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /><span className="dropzone-title">{file ? "更換檔案" : "選擇歌曲或影片"}</span><span>檔案預設 24 小時後刪除</span></label>
      {localUrl && <audio className="source-player" controls preload="metadata" src={localUrl} />}
    </article>
    <article className="panel settings-panel">
      <div className="panel-heading"><span className="step-number">02</span><div><h2>分離設定</h2><p>這裡是完整檔案分離，不影響即時 KTV</p></div></div>
      <fieldset><legend>品質</legend><div className="segmented"><button type="button" className={tier === "fast" ? "active" : ""} onClick={() => setTier("fast")}>快速</button><button type="button" className={tier === "studio" ? "active" : ""} onClick={() => setTier("studio")}>Studio</button></div></fieldset>
      <fieldset><legend>輸出音軌</legend><div className="segmented"><button type="button" className={mode === "two_stem" ? "active" : ""} onClick={() => setMode("two_stem")}>人聲＋伴奏</button><button type="button" className={mode === "four_stem" ? "active" : ""} onClick={() => setMode("four_stem")}>四軌</button></div></fieldset>
      <button className="primary-action" type="button" disabled={!file || busy} onClick={startSeparation}>{busy ? "正在建立任務…" : "開始 AI 分離"}</button>
    </article>
    <article className="panel status-panel">
      <div className="panel-heading"><span className="step-number">03</span><div><h2>處理狀態</h2><p>任務離開頁面後仍會保留</p></div></div>
      {!job && !busy && <div className="empty-state">尚未建立分離任務</div>}
      {busy && <div className="progress-block"><div className="progress-meta"><span>上傳原始檔</span><strong>{uploadProgress}%</strong></div><div className="progress-track"><span style={{ width: `${uploadProgress}%` }} /></div></div>}
      {job && <div className="progress-block"><div className="progress-meta"><span>{statusLabels[job.status] ?? job.stage}</span><strong>{job.progress}%</strong></div><div className="progress-track"><span style={{ width: `${job.progress}%` }} /></div><dl className="job-meta"><div><dt>任務</dt><dd>{job.id.slice(0, 8)}</dd></div><div><dt>模式</dt><dd>{job.requestedTier} / {job.requestedMode}</dd></div><div><dt>模型</dt><dd>{job.resolvedModel ?? "等待路由"}</dd></div></dl>{job.status === "queued" && <p className="notice">任務已進入 GPU 處理佇列。</p>}</div>}
      {error && <p className="error-message">{error}</p>}
    </article>
  </section>;
}
