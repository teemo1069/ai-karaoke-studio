"use client";

import { useState } from "react";
import { FileSeparationPanel } from "@/app/components/file-separation-panel";
import { RealtimeKaraokePanel } from "@/app/components/realtime-karaoke-panel";

type Workspace = "realtime" | "separation";

export function StudioShell() {
  const [workspace, setWorkspace] = useState<Workspace>("realtime");
  const realtime = workspace === "realtime";

  return (
    <main className="studio-page">
      <section className="poster-hero" aria-labelledby="studio-title">
        <header className="studio-header">
          <div className="hero-copy">
            <div className="poster-kicker"><span>本機 AI 音樂工具</span><b>01</b></div>
            <p className="eyebrow">AI KARAOKE</p>
            <h1 id="studio-title">
              {realtime ? <>即時 AI<br /><em>KTV</em></> : <>AI 音軌<br /><em>分離</em></>}
            </h1>
            <p className="lead">{realtime ? "本機去人聲，直接開唱。" : "選擇歌曲，輸出獨立音軌。"}</p>
            <div className="hero-features" aria-label="系統特色">
              <span>本機 AI</span><span>不需上傳</span><span>免費使用</span>
            </div>
          </div>
          <div className="poster-seal" aria-label="AI 音樂工具">
            <strong>AI</strong><span>伴唱</span><small>音軌分離</small>
          </div>
        </header>
      </section>

      <section className="studio-console" aria-label="AI 音訊工作區">
        <div className="console-heading">
          <div><span className="chapter-mark">功能</span><h2>選擇工具</h2></div>
          <p>即時伴唱・音軌分離</p>
        </div>
        <nav className="workspace-tabs" aria-label="功能切換">
          <button type="button" aria-pressed={realtime} className={realtime ? "active" : ""} onClick={() => setWorkspace("realtime")}>
            <span className="tab-index">壹</span><span className="tab-copy"><strong>即時 AI KTV</strong><small>去人聲・直接唱</small></span><span className="tab-arrow" aria-hidden="true">→</span>
          </button>
          <button type="button" aria-pressed={!realtime} className={!realtime ? "active" : ""} onClick={() => setWorkspace("separation")}>
            <span className="tab-index">貳</span><span className="tab-copy"><strong>AI 音軌分離</strong><small>人聲・伴奏・樂器</small></span><span className="tab-arrow" aria-hidden="true">→</span>
          </button>
        </nav>
        <div className="workspace-stage">
          {realtime ? <RealtimeKaraokePanel /> : <FileSeparationPanel />}
        </div>
      </section>
      <footer className="studio-footer"><span>AI KARAOKE</span><span>本機運算・音訊不上傳</span></footer>
    </main>
  );
}
