# AI Karaoke Studio

AI Karaoke Studio 是一套真正使用音樂來源分離模型的即時 KTV 與檔案分離系統。產品分為兩個獨立工作區：即時 AI KTV 擷取其他分頁音訊並以 GPU 滑動視窗持續產生伴奏；AI 檔案分離則處理完整歌曲並輸出高品質 stems。

- GitHub Pages：<https://teemo1069.github.io/ai-karaoke-studio/>
- 完整網站：<https://ai-karaoke-studio.teem0.chatgpt.site>

## 現有能力

- 音訊／影片上傳與 250MB 限制
- 瀏覽器分頁音訊與麥克風擷取
- AudioWorklet Float32 PCM 串流
- WebSocket 即時 AI Gateway
- Demucs 預載模型與 4 秒滑動視窗推論
- D1 任務與事件狀態、R2 原始檔儲存
- 快速／Studio、二軌／四軌任務契約
- 可替換的模型 Registry 與 Adapter
- Demucs `htdemucs` 實際 CLI Pipeline
- FFprobe 探測與 FFmpeg 44.1kHz Float32 標準化
- FastAPI 控制平面與 Temporal 耐久工作流程骨架
- Docker 開發基礎設施

## 專案結構

```text
app/                         可部署的 Web 與邊緣控制平面
db/                          D1 schema 與執行期初始化
services/control_plane/      FastAPI 與 Temporal 工作流程
services/gpu_worker/         模型路由、FFmpeg、Demucs Worker
services/realtime_gateway/   即時 WebSocket GPU 推論
models/manifests/            模型授權與執行資訊
packages/contracts/          跨服務事件契約
infra/docker/                本機服務與容器映像
docs/                        架構與決策紀錄
```

## GPU Worker

需要 Python 3.11+、FFmpeg，以及 CUDA 或 CPU 版 PyTorch：

```bash
pip install -e 'services/gpu_worker[demucs]'
ai-karaoke-worker song.mp3 --job-id local-test --output ./outputs/local-test --manifests ./models/manifests --tier fast --mode two_stem
```

## 安全原則

- 不提供 YouTube 下載器
- 不以使用者音訊訓練模型
- 模型程式碼與權重授權分開審核
- 不核准的模型無法被 Registry 路由
- 原始檔與成果預設 24 小時到期
- 寫入 API 同源檢查、IP／工作階段速率限制與嚴格上傳長度驗證
- 即時 WebSocket 使用兩分鐘效期的 HMAC 簽章憑證
- CSP、禁止嵌框、權限政策、HSTS 與 no-sniff 安全標頭
- GitHub CodeQL、依賴稽核與 Dependabot 自動檢查

詳細設計請閱讀 `docs/architecture/system.md`。

## 即時 AI Gateway

即時模式必須在 NVIDIA GPU 主機執行，不能部署到一般靜態網站主機：

```bash
docker compose -f infra/docker/compose.yaml --profile gpu up realtime-gateway
```

網站執行環境的 `REALTIME_GATEWAY_URL` 必須設定為具有效 TLS 的 `wss://` 位址。網站端的 `REALTIME_SIGNING_SECRET` 與 GPU 端的 `AI_KARAOKE_REALTIME_SIGNING_SECRET` 必須使用同一組隨機產生、至少 32 字元的秘密，且只能存放在部署平台的加密環境變數。沒有 GPU Gateway 時，網站仍允許測試分頁與麥克風權限，但不會以一般聲道消除冒充 AI。

任何真實 API Key、Token、密碼或私鑰都不可加入 Git。公開前請執行：

```bash
npm audit --audit-level=high
npm run lint
npm run build
python -m compileall -q services
```
