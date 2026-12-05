# RehabCounselor AI｜復康輔導智能訓練平台

以香港職業復康情境練習 ACT、動機式訪談（MI）及 ICF 全人評估。純前端、無後端架構（Vanilla ES Modules + 輕量 Vite 建置＋離線 PWA 殼層）；面談紀錄、自定義個案與逐題練習歷程均保存在使用者瀏覽器的 IndexedDB。

- 正式入口：https://rehab-counselor-ai.vercel.app/
- 唯一來源：https://github.com/wongsir1011/rehab-counselor-ai （`main`）
- [交接及部署現況](PROJECT.md) · [實機驗收表](docs/ACCEPTANCE.md)
- [產品要求](PRD.md) · [架構與已知差距](ARCHITECTURE.md) · [路線圖](Product_Roadmap.md) · [變更紀錄](CHANGELOG.md)
- [中央 Project Registry](https://github.com/wongsir1011/andrew-project-registry)

## 啟動

需要 Node.js 22+ 與 Python 3；安裝依賴並啟動本地開發伺服器：

```bash
npm install
npm run dev
```

建置正式靜態產物（輸出至 `dist/`）與預覽離線 PWA：

```bash
npm run build
npm run preview
```

無 Gemini 金鑰時可使用**預設劇本示範**（含香港高風險臨床披露演練個案）；這不代表離線生成 AI 回應或臨床評分。圖示（Font Awesome Free）已透過 Vite 本地打包，並附 `manifest.json` 與 `sw.js` 支援斷網後重整與離線示範操作（Google Fonts 在離線時自動退回系統繁體中文字型）。需要真實 AI 對話時在設定頁填入自己的 Gemini 金鑰（現役支援 `gemini-3.5-flash-lite`、`gemini-3.8-flash`、`gemini-4-neon`）；MiniMax 粵語語音另需自己的帳戶設定。密鑰留在此瀏覽器的 `localStorage`，不是加密保管庫。

## 維護及檢查

執行全套語法、依賴圖、單元／安全測試、Vite 建置與 Playwright 瀏覽器 E2E：

```bash
npm run check
npm run build
npm run test:e2e
```

`check` 涵蓋 `check_syntax.py`、`scripts/check_project.py`（Node ESM 解析與實況資源檢查）及 `tests/*.test.mjs`（45 項單元／資安／DAG 測試）；`test:e2e` 驅動真實 Chromium 驗證 PWA 離線重整、鍵盤 ICF 沙盒、高風險面談與 IndexedDB v2 跨重載持久化；GitHub Actions `Project checks` 亦鏡像執行相同閘口。

變更使用工作分支及 PR。產品里程碑仍依 [CLAUDE.md](CLAUDE.md) 與路線圖先提計劃；正式部署產物由 Vite 自動內容雜湊管理（不再使用手動 `?v=` 戳記）。

## 資料及授權

訓練請使用虛構／去識別化個案。模型及語音呼叫會把所需內容傳至相應供應商；「本地保存」不等於 AI 請求不離開裝置。JSON 保險箱備份嚴格排除 API 密鑰。先備份再清理瀏覽器資料。

本專案採用 **[MIT License](LICENSE)** 授權條款公開釋出。
