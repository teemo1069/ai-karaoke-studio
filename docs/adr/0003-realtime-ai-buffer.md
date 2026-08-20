# ADR 0003：即時模式使用有緩衝的真正 AI

## 決定

即時 KTV 使用分頁音訊擷取、AudioWorklet PCM 串流與 GPU 滑動視窗模型。產品明確顯示約四秒前置緩衝，不使用 Mid/Side、L-R 或頻段消除冒充 AI。

## 原因

Demucs、RoFormer 類模型需要前後文，若強行逐幀執行會造成品質劇烈下降。使用 context window 並只提交中央 hop，可以在維持連續輸出的同時降低視窗邊界破音。麥克風不送往伺服器，能降低頻寬與隱私風險。
