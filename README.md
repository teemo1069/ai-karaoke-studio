# AI Karaoke Studio

免費、本機執行的 AI 伴唱與音軌分離網站。

- 網站：<https://ai-karaoke-studio.teem0.chatgpt.site>
- GitHub 入口：<https://teemo1069.github.io/ai-karaoke-studio/>

## 功能

- 即時 KTV：選擇歌曲分頁後立即抑制中央人聲，WebGPU 可用時再以 HTDemucs 精修
- 麥克風預設關閉，可由使用者自由開關
- 檔案分離：輸出人聲／伴奏或人聲／鼓／貝斯／其他樂器
- 檔案分離優先使用 WebGPU，必要時使用有硬逾時的 WASM
- 即時模式不啟動慢速 WASM；AI 逾時仍維持即時人聲抑制
- 模型下載後使用瀏覽器快取
- 音訊不會上傳，不需要 API Key
- 下載標準 44.1kHz 立體聲 WAV

## 開發

需要 Node.js 22.13 以上：

```bash
npm ci
npm run dev
```

驗證：

```bash
npm audit --audit-level=high
npm run lint
npm test
```

## 專案結構

```text
app/                         網站介面
packages/audio-engine/       本機音訊、Web Worker、HTDemucs
public/worklets/             AudioWorklet 分頁音訊擷取
tests/                       單元、建置與頁面測試
services/                    未部署的伺服器版研究架構
```

正式網站只部署瀏覽器版本。`services/`、`infra/` 與 `models/manifests/` 保留為日後自建 GPU 版本的獨立研究區，不會被網站呼叫。

## 模型與授權

- 網站程式使用 `demucs-web` 與 ONNX Runtime Web
- HTDemucs 源自 Meta Demucs，Demucs 專案採 MIT License
- 模型檔由瀏覽器直接取得，不包含在本 Git 儲存庫

使用者必須確認自己有權處理所選音訊。本專案不提供影音網站下載功能。
