"use client";

import { useEffect, useRef, useState } from "react";
import { LocalRealtimeAiClient } from "@/packages/audio-engine/src/local-realtime-client";
import {
  MAX_KEY_SHIFT,
  MIN_KEY_SHIFT,
  clampKeyShift,
  formatKeyShift,
} from "@/packages/audio-engine/src/key-shift";
import {
  CapturedTabMonitor,
  captureKaraokeSources,
  captureMicrophone,
  type CapturedSources,
} from "@/packages/audio-engine/src/source-capture";
import type { RealtimeClientStatus } from "@/packages/audio-engine/src/realtime-client";

const statusText: Record<RealtimeClientStatus, string> = {
  connecting: "載入本機 AI",
  buffering: "即時抑制中",
  running: "AI 伴奏播放中",
  stopped: "原音播放",
  error: "即時抑制中",
};

type EngineMode = "idle" | "loading" | "dsp" | "ai";

export function RealtimeKaraokePanel() {
  const [sourcesReady, setSourcesReady] = useState(false);
  const [musicLabel, setMusicLabel] = useState("尚未選擇分頁");
  const [microphoneEnabled, setMicrophoneEnabled] = useState(false);
  const [microphoneReady, setMicrophoneReady] = useState(false);
  const [microphoneChanging, setMicrophoneChanging] = useState(false);
  const [microphoneLabel, setMicrophoneLabel] = useState("未開啟");
  const [status, setStatus] = useState<RealtimeClientStatus>("stopped");
  const [detail, setDetail] = useState("選擇來源後會直接播放聲音");
  const [error, setError] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [active, setActive] = useState(false);
  const [engineMode, setEngineMode] = useState<EngineMode>("idle");
  const [keyShift, setKeyShift] = useState(0);
  const sourcesRef = useRef<CapturedSources | null>(null);
  const monitorRef = useRef<CapturedTabMonitor | null>(null);
  const clientRef = useRef<LocalRealtimeAiClient | null>(null);

  useEffect(() => () => {
    void clientRef.current?.stop();
    void monitorRef.current?.close();
    stopTracks(sourcesRef.current);
  }, []);

  async function prepareSources(): Promise<void> {
    setPreparing(true);
    setError("");
    try {
      await stopAi();
      await monitorRef.current?.close();
      monitorRef.current = null;
      stopTracks(sourcesRef.current);
      sourcesRef.current = null;

      const sources = await captureKaraokeSources(microphoneEnabled);
      sourcesRef.current = sources;
      const monitor = await CapturedTabMonitor.create(sources.music, keyShift);
      monitorRef.current = monitor;
      const audioTrack = sources.music.getAudioTracks()[0];
      audioTrack.addEventListener("ended", () => {
        if (sourcesRef.current !== sources) return;
        sourcesRef.current = null;
        void stopAi();
        void monitorRef.current?.close();
        monitorRef.current = null;
        stopTracks(sources);
        setSourcesReady(false);
        setMusicLabel("分頁音訊已停止");
        setMicrophoneReady(false);
        setMicrophoneLabel(sources.microphone ? "來源已停止" : "未開啟");
        setDetail("選擇來源後會直接播放聲音");
      }, { once: true });
      setMusicLabel(audioTrack.label || "已取得分頁音訊");
      setMicrophoneReady(Boolean(sources.microphone?.getAudioTracks().length));
      setMicrophoneLabel(sources.microphone?.getAudioTracks()[0]?.label || "未開啟");
      setSourcesReady(true);
      setStatus("stopped");
      setDetail("來源聲音正在播放");
    } catch (caught) {
      await monitorRef.current?.close();
      monitorRef.current = null;
      stopTracks(sourcesRef.current);
      sourcesRef.current = null;
      setSourcesReady(false);
      setMicrophoneReady(false);
      setError(caught instanceof Error ? caught.message : "無法取得音訊來源。");
    } finally {
      setPreparing(false);
    }
  }

  function changeKeyShift(value: number): void {
    const next = clampKeyShift(value);
    setKeyShift(next);
    monitorRef.current?.setKeyShift(next);
    clientRef.current?.setKeyShift(next);
  }

  async function changeMicrophone(enabled: boolean): Promise<void> {
    if (active || preparing || microphoneChanging) return;
    setMicrophoneEnabled(enabled);
    setError("");

    const sources = sourcesRef.current;
    if (!sources) {
      setMicrophoneReady(false);
      setMicrophoneLabel(enabled ? "選擇來源後開啟" : "未開啟");
      return;
    }

    if (!enabled) {
      sources.microphone?.getTracks().forEach((track) => track.stop());
      sources.microphone = null;
      setMicrophoneReady(false);
      setMicrophoneLabel("未開啟");
      return;
    }

    setMicrophoneChanging(true);
    setMicrophoneLabel("正在取得權限…");
    try {
      const microphone = await captureMicrophone();
      if (sourcesRef.current !== sources) {
        microphone.getTracks().forEach((track) => track.stop());
        return;
      }
      sources.microphone?.getTracks().forEach((track) => track.stop());
      sources.microphone = microphone;
      setMicrophoneReady(true);
      setMicrophoneLabel(microphone.getAudioTracks()[0]?.label || "已開啟麥克風");
    } catch (caught) {
      setMicrophoneEnabled(false);
      setMicrophoneReady(false);
      setMicrophoneLabel("未開啟");
      setError(caught instanceof Error ? caught.message : "無法開啟麥克風。");
    } finally {
      setMicrophoneChanging(false);
    }
  }

  async function startAi(): Promise<void> {
    if (!sourcesRef.current || active) return;
    setError("");
    monitorRef.current?.setOriginalVolume(1);
    monitorRef.current?.setVocalReduction(true);
    setStatus("connecting");
    setEngineMode("loading");
    setDetail("已啟動即時人聲抑制・準備 AI 精修");
    const client = new LocalRealtimeAiClient({
      keyShift,
      onStatus: (next, message) => {
        setStatus(next);
        if (message) setDetail(message);
        if (next === "running") setEngineMode("ai");
        if (next === "error") {
          setError(`AI 精修未啟動，已維持即時人聲抑制。${message ? ` ${message}` : ""}`);
          clientRef.current = null;
        }
      },
      onPlaybackStart: () => {
        setEngineMode("ai");
        monitorRef.current?.setOriginalVolume(0);
      },
      onFallback: () => {
        setEngineMode("dsp");
        monitorRef.current?.setOriginalVolume(1);
      },
    });
    clientRef.current = client;
    setActive(true);
    try {
      await client.start(sourcesRef.current.music, sourcesRef.current.microphone);
    } catch (caught) {
      await client.stop();
      clientRef.current = null;
      setStatus("error");
      const message = caught instanceof Error ? caught.message : "本機 AI 啟動失敗。";
      setDetail(`即時抑制中・${message}`);
      setError(`AI 精修未啟動，已維持即時人聲抑制。 ${message}`);
    }
  }

  async function stopAi(): Promise<void> {
    const client = clientRef.current;
    clientRef.current = null;
    if (client) await client.stop();
    monitorRef.current?.setOriginalVolume(1);
    monitorRef.current?.setVocalReduction(false);
    setActive(false);
    setEngineMode("idle");
    setStatus("stopped");
    setDetail(sourcesRef.current ? "來源聲音正在播放" : "選擇來源後會直接播放聲音");
  }

  return <section className="realtime-workspace">
    <article className="panel realtime-guide">
      <div className="panel-heading"><span className="step-number">01</span><div><h2>選擇分頁</h2><p>歌曲播放分頁</p></div></div>
      <ol className="instruction-list"><li>點擊選擇來源</li><li>選擇正在播放歌曲的分頁</li><li>勾選「分享分頁音訊」</li></ol>
      <button type="button" className="secondary-action" onClick={prepareSources} disabled={preparing || active}>{preparing ? "正在取得權限…" : sourcesReady ? "重新選擇來源" : "選擇來源"}</button>
    </article>

    <article className="panel source-panel">
      <div className="panel-heading"><span className="step-number">02</span><div><h2>音訊來源</h2><p>麥克風自由開關</p></div></div>
      <div className="source-check"><span className={sourcesReady ? "source-dot ready" : "source-dot"} /><div><strong>歌曲</strong><small>{musicLabel}</small></div></div>
      <label className="microphone-control">
        <input
          type="checkbox"
          checked={microphoneEnabled}
          disabled={active || preparing || microphoneChanging}
          onChange={(event) => void changeMicrophone(event.target.checked)}
        />
        <span className={`source-dot ${microphoneReady ? "ready" : ""}`} aria-hidden="true" />
        <span className="microphone-copy"><strong>麥克風</strong><small>{microphoneLabel}</small></span>
        <span className="microphone-switch" aria-hidden="true"><i /></span>
        <b>{microphoneEnabled ? "開" : "關"}</b>
      </label>
      {microphoneEnabled && <p className="headphone-warning">請戴耳機，避免回授。</p>}
    </article>

    <article className="panel realtime-control">
      <div className="panel-heading"><span className="step-number">03</span><div><h2>本機 AI</h2><p>即時抑制・AI 精修</p></div></div>
      <div className="engine-state"><div><span className={`engine-light ${status}`} /><strong>{statusText[status]}</strong><small>{detail}</small></div><b>{engineMode === "ai" ? "HTDemucs" : engineMode === "loading" ? "載入中" : engineMode === "dsp" ? "DSP" : "LOCAL"}</b></div>
      <div className="key-control" role="group" aria-label="升降 Key">
        <div className="key-copy"><strong>升降 Key</strong><small>速度不變</small></div>
        <div className="key-stepper">
          <button type="button" aria-label="降 Key" disabled={preparing || keyShift <= MIN_KEY_SHIFT} onClick={() => changeKeyShift(keyShift - 1)}>−</button>
          <button type="button" className="key-value" aria-label="回到原調" disabled={preparing || keyShift === 0} onClick={() => changeKeyShift(0)}>{formatKeyShift(keyShift)}</button>
          <button type="button" aria-label="升 Key" disabled={preparing || keyShift >= MAX_KEY_SHIFT} onClick={() => changeKeyShift(keyShift + 1)}>＋</button>
        </div>
      </div>
      <p className="privacy-note">聲音只在此裝置處理，不會上傳。</p>
      <div className="action-row"><button type="button" className="primary-action" disabled={!sourcesReady || active} onClick={startAi}>開始即時 AI</button><button type="button" className="stop-action" disabled={!active} onClick={stopAi}>停止 AI</button></div>
      {error && <p className="error-message">{error}</p>}
    </article>
  </section>;
}

function stopTracks(sources: CapturedSources | null): void {
  sources?.music.getTracks().forEach((track) => track.stop());
  sources?.microphone?.getTracks().forEach((track) => track.stop());
}
