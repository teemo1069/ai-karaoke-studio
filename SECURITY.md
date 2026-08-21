# Security Policy

## 正式網站

- 音訊只在使用者瀏覽器內處理，不上傳到本站。
- 正式網站不需要 API Key、Token、密碼或 GPU 服務憑證。
- 網站沒有公開的檔案上傳 API。
- 外部 AI 模型只允許從固定的 Hugging Face HTTPS 位址下載。
- CSP、COOP、COEP、HSTS、no-sniff、禁止嵌框與權限政策由邊緣 Worker 統一設定。
- GitHub 持續執行依賴稽核、CodeQL 與 Dependabot。

## 憑證

任何真實憑證都不可加入 Git、Issue、日誌或聊天室。`.env*`、私鑰、建置輸出與本機執行資料均由 `.gitignore` 排除。

## 回報問題

請使用 GitHub 的 Private vulnerability reporting。不要在公開 Issue 放入漏洞細節、私密網址、憑證或使用者資料。
