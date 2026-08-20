# 系統架構

## 執行平面

1. 瀏覽器向控制平面取得上傳票證。
2. 原始媒體進入物件儲存，metadata 與工作狀態寫入資料庫。
3. 控制平面以耐久工作流程啟動探測、路由、分離、品質檢查、編碼與發布。
4. GPU Worker 根據 Model Registry 載入已核准模型。
5. 每個階段產生遞增事件，客戶端可在斷線後補取。
6. 成果以短效下載授權提供，Lifecycle 負責清除原始檔、輸出與未完成 multipart。

## 即時 AI KTV

1. 使用者透過 `getDisplayMedia` 選擇正在播放歌曲的分頁並分享音訊。
2. AudioWorklet 將雙聲道音訊累積為 Float32 PCM frame，原始音訊不進入輸出混音。
3. WebSocket 只傳送音樂來源；麥克風留在瀏覽器本機處理。
4. GPU Gateway 預載模型，以 4 秒視窗、2 秒 hop、1 秒左右 context 進行 Demucs 推論。
5. Gateway 只提交視窗中央的穩定區域，依序回傳 AI 伴奏 PCM。
6. 瀏覽器使用小型 jitter buffer 排程伴奏，並與本機麥克風混音。

這是持續串流 AI，但不是零延遲：第一段伴奏約需 3 秒音訊緩衝再加一次模型推論時間。若 GPU 的單次推論超過 2 秒 hop，服務不得接受更多連線，避免延遲不斷累積。

## 邊界

- `app/` 是目前可部署的產品垂直切片，使用 D1/R2 驗證上傳與任務流程。
- `services/control_plane/` 是正式擴充平面，負責 PostgreSQL、Temporal、額度與 GPU Pool。
- `services/gpu_worker/` 不信任檔案名稱或 MIME，FFprobe 探測成功後才進入模型。
- Worker 只接受物件儲存 key，不接受任意 URL，避免 SSRF。

## 一致性

- 工作流程 ID 固定為 `separation-{job_id}`，同一任務不得啟動兩次。
- 所有建立 API 必須支援 idempotency key。
- 每個輸出由來源 checksum、模型 checksum、參數與後製版本共同識別。
- 發布成果前，必須先寫入物件，再以單一資料庫交易切換任務為 ready。

## 品質閘門

- 音軌存在且可解碼
- 音軌數量符合 mode
- 所有 stem 長度誤差在允許範圍
- 不得出現 NaN、Inf 或嚴重 clipping
- 人聲加伴奏應近似原始混音
- 未通過時不得發布為 ready
