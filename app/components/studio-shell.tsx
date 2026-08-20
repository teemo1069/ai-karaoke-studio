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
            <div className="poster-kicker"><span>臺灣歌舞新聲</span><b>第壹號</b></div>
            <p className="eyebrow">AI KARAOKE STUDIO · HIGH FIDELITY</p>
            <h1 id="studio-title">
              {realtime ? <>即時 AI<br /><em>歌唱劇場</em></> : <>AI 音軌<br /><em>分離製片所</em></>}
            </h1>
            <p className="lead">{realtime ? "擷取其他分頁正在播放的歌曲，由串流 AI 取出乾淨伴奏，再與你的麥克風即時合演。" : "上傳完整歌曲，以錄音室品質拆分人聲、伴奏與樂器音軌，另區完整保存。"}</p>
            <div className="hero-features" aria-label="系統特色">
              <span>真實 AI 推論</span><span>高傳真音訊</span><span>雙工作區</span>
            </div>
          </div>
          <div className="poster-seal" aria-label="AI 雙引擎">
            <strong>AI</strong><span>雙引擎</span><small>聲光鉅獻</small>
          </div>
        </header>
      </section>

      <section className="studio-console" aria-label="AI 音訊工作區">
        <div className="console-heading">
          <div><span className="chapter-mark">選擇場次</span><h2>兩套工具・各自獨立</h2></div>
          <p>依照你的使用方式，進入即時演唱或完整檔案分離。</p>
        </div>
        <nav className="workspace-tabs" aria-label="功能切換">
          <button type="button" aria-pressed={realtime} className={realtime ? "active" : ""} onClick={() => setWorkspace("realtime")}>
            <span className="tab-index">壹</span><span className="tab-copy"><strong>即時 AI KTV</strong><small>分頁音訊＋麥克風</small></span><span className="tab-arrow" aria-hidden="true">→</span>
          </button>
          <button type="button" aria-pressed={!realtime} className={!realtime ? "active" : ""} onClick={() => setWorkspace("separation")}>
            <span className="tab-index">貳</span><span className="tab-copy"><strong>AI 檔案分離</strong><small>完整歌曲高品質輸出</small></span><span className="tab-arrow" aria-hidden="true">→</span>
          </button>
        </nav>
        <div className="workspace-stage">
          {realtime ? <RealtimeKaraokePanel /> : <FileSeparationPanel />}
        </div>
      </section>
      <footer className="studio-footer"><span>AI KARAOKE STUDIO</span><span>為每一首歌，重新開幕</span></footer>
    </main>
  );
}
