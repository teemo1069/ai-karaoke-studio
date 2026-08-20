# ADR 0001：模型必須透過 Registry 路由

## 決定

所有模型由 manifest 宣告架構、adapter、checkpoint checksum、程式碼授權、權重授權、商用許可、支援模式與發布階段。應用程式不得直接在任務程式碼中硬編模型名稱。

## 原因

- 模型品質與 VRAM 需求會持續變化。
- 開源程式碼不代表模型權重可商用。
- 可在不修改產品 API 的情況下做 canary、回滾與 A/B benchmark。
- 未通過授權審查的候選模型可保留在 Registry，但永遠不會被正式路由。
