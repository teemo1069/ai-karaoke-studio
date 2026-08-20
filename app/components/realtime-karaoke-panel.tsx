"use client";

import { useEffect, useRef, useState } from "react";
import type { RealtimeAiClient, RealtimeClientStatus } from "@/packages/audio-engine/src/realtime-client";

type RealtimeConfig = {
  enabled: boolean;
  modelFamily: string;
  bufferSeconds: number;
  reason: string | null;
};

type RealtimeSession = { gatewayUrl: string; sessionId: string; token: string; expiresAt: number };

type CapturedSources = { music: MediaStream; microphone: MediaStream };

const statusText: Record<RealtimeClientStatus, string> = {
  connecting: "連接 AI GPU", buffering: "累積 AI 緩衝", running: "AI 伴奏串流中", stopped: "尚未啟動", error: "連線錯誤",
};

export function RealtimeKaraokePanel() {
  const [config, setConfig] = useState<RealtimeConfig | null>(null);
  const [sourcesReady, setSourcesReady] = useState(false);
  const [musicLabel, setMusicLabel] = useState("尚未選擇播放分頁");
  const [microphoneLabel, setMicrophoneLabel] = useState("尚未允許麥克風");
  const [status, setStatus] = useState<RealtimeClientStatus>("stopped");
  const [detail, setDetail] = useState("");
  const [latency, setLatency] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [preparing, setPreparing] = useState(false);
  const sourcesRef = useRef<CapturedSources | null>(null);
  const clientRef = useRef<RealtimeAiClient | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/realtime/config").then((response) => response.json()).then((value: RealtimeConfig) => { if (active) setConfig(value); }).catch(() => { if (active) setConfig({ enabled: false, modelFamily: "", bufferSeconds: 4, reason: "無法讀取即時服務設定。" }); });
    return () => {
      active = false;
      clientRef.current?.stop();
      sourcesRef.current?.music.getTracks().forEach((track) => track.stop());
      sourcesRef.current?.microphone.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function prepareSources() {
    if (!navigator.mediaDevices?.getDisplayMedia || !navigator.mediaDevices?.getUserMedia) {
      setError("目前瀏覽器不支援分頁音訊與麥克風擷取，請使用桌機版 Chrome 或 Edge。");
      return;
    }
    setPreparing(true); setError("");
    try {
      sourcesRef.current?.music.getTracks().forEach((track) => track.stop());
      sourcesRef.current?.microphone.getTracks().forEach((track) => track.stop());
      const music = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: true } as MediaTrackConstraints,
      });
      const audioTrack = music.getAudioTracks()[0];
      if (!audioTrack) {
        music.getTracks().forEach((track) => track.stop());
        throw new Error("沒有收到分頁音訊，分享時請勾選「分享分頁音訊」。");
      }
      music.getVideoTracks().forEach((track) => track.stop());
      const microphone = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, sampleRate: { ideal: 48_000 } },
      });
      audioTrack.addEventListener("ended", () => { setSourcesReady(false); setMusicLabel("分頁音訊已停止"); }, { once: true });
      sourcesRef.current = { music: new MediaStream([audioTrack]), microphone };
      setMusicLabel(audioTrack.label || "已取得分頁音訊");
      setMicrophoneLabel(microphone.getAudioTracks()[0]?.label || "已取得麥克風");
      setSourcesReady(true);
    } catch (caught) {
      setSourcesReady(false);
      setError(caught instanceof Error ? caught.message : "無法取得音訊來源。");
    } finally { setPreparing(false); }
  }

  async function startRealtimeAi() {
    if (!sourcesRef.current || !config?.enabled) return;
    setError(""); setLatency(null);
    try {
      const sessionResponse = await fetch("/api/realtime/session", {
        method: "POST",
        headers: { "x-ai-karaoke-session": getRealtimeOwnerId() },
      });
      if (!sessionResponse.ok) throw new Error("無法取得即時 AI 安全憑證。");
      const session = (await sessionResponse.json()) as RealtimeSession;
      const { RealtimeAiClient: Client } = await import("@/packages/audio-engine/src/realtime-client");
      const client = new Client({
        gatewayUrl: session.gatewayUrl,
        sessionId: session.sessionId,
        authToken: session.token,
        onStatus: (next, message) => { setStatus(next); setDetail(message ?? ""); },
        onLatency: setLatency,
      });
      clientRef.current = client;
      await client.start(sourcesRef.current.music, sourcesRef.current.microphone);
    } catch (caught) {
      setStatus("error");
      setError(caught instanceof Error ? caught.message : "即時 AI 啟動失敗。");
    }
  }

  async function stopRealtimeAi() {
    await clientRef.current?.stop();
    clientRef.current = null;
    setStatus("stopped"); setDetail(""); setLatency(null);
  }

  const running = status === "connecting" || status === "buffering" || status === "running";
  return <section className="realtime-workspace">
    <article className="panel realtime-guide">
      <div className="panel-heading"><span className="step-number">01</span><div><h2>準備播放來源</h2><p>先在另一個分頁打開 YouTube 或 KTV 影片</p></div></div>
      <ol className="instruction-list"><li>點擊下方按鈕</li><li>分享視窗選擇正在播放歌曲的分頁</li><li>一定要勾選「分享分頁音訊」</li><li>允許麥克風後戴上耳機</li></ol>
      <button type="button" className="secondary-action" onClick={prepareSources} disabled={preparing || running}>{preparing ? "正在取得權限…" : sourcesReady ? "重新選擇來源" : "允許分頁音訊與麥克風"}</button>
    </article>

    <article className="panel source-panel">
      <div className="panel-heading"><span className="step-number">02</span><div><h2>音訊來源</h2><p>原始歌曲會送往即時 AI，只回傳伴奏</p></div></div>
      <div className="source-check"><span className={sourcesReady ? "source-dot ready" : "source-dot"} /><div><strong>分頁伴奏來源</strong><small>{musicLabel}</small></div></div>
      <div className="source-check"><span className={sourcesReady ? "source-dot ready" : "source-dot"} /><div><strong>你的麥克風</strong><small>{microphoneLabel}</small></div></div>
      <p className="headphone-warning">請使用耳機，避免伴奏重新進入麥克風造成回授。</p>
    </article>

    <article className="panel realtime-control">
      <div className="panel-heading"><span className="step-number">03</span><div><h2>即時 AI 引擎</h2><p>採用約 {config?.bufferSeconds ?? 4} 秒前置緩衝，確保是真正模型推論</p></div></div>
      <div className="engine-state"><div><span className={`engine-light ${status}`} /><strong>{statusText[status]}</strong><small>{detail || config?.modelFamily || "等待來源"}</small></div>{latency !== null && <b>{latency} ms</b>}</div>
      {config && !config.enabled && <p className="service-notice"><strong>即時 AI 程式已完成，GPU 尚未綁定</strong><span>{config.reason}</span></p>}
      <div className="action-row"><button type="button" className="primary-action" disabled={!sourcesReady || !config?.enabled || running} onClick={startRealtimeAi}>開始即時 AI</button><button type="button" className="stop-action" disabled={!running} onClick={stopRealtimeAi}>停止</button></div>
      {error && <p className="error-message">{error}</p>}
    </article>
  </section>;
}

function getRealtimeOwnerId(): string {
  const key = "ai-karaoke-session";
  let value = localStorage.getItem(key);
  if (!value) { value = crypto.randomUUID(); localStorage.setItem(key, value); }
  return value;
}
