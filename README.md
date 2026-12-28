# MySpeak AI

英語口說與發音練習 PWA 網頁應用程式（支援 Android Chrome 與 iPhone Safari 加入主畫面），採用深紫黑漸層暗黑風格。

**線上網址**：https://klausyeung-ctrl.github.io/myspeak-ai/

## 核心功能

- **逐字音標發音分析（Azure + Gemini 雙引擎）**：
  - 內建 CEFR A1–C1 分級句子（共 25 句）及自訂句子輸入，支援標準發音播放（TTS）與語速調整。
  - 串接 Microsoft Azure Speech Pronunciation Assessment API，分析準確度、流利度、完整度與語調分數，逐字與逐音標以紅／黃／綠燈顯示（80+ 綠燈、60–79 黃燈、60 以下紅燈）。
  - 廣東話糾音教練：結合 Azure 失分音標與錄音交給 Gemini API，用地道廣東話解釋舌位、嘴形與香港人常見口音盲點。
  - **自動降級模式**：未輸入 Azure Key 時，自動單靠 Gemini API 分析錄音並給出評分與廣東話建議。
- **AI 角色扮演對話**：內建歐洲旅遊（餐廳點餐、酒店入住、問路交通）、日常社交與商務溝通情境，支援語音與文字對話，每句附帶「更道地說法建議」及中文翻譯。
- **學習進度與打卡**：使用 `LocalStorage`（並預留 Supabase `myspeak_progress` 同步接口）記錄每日 XP、連續練習天數與錯題生字庫。
- **PWA 與設定頁**：所有 API Key 僅儲存於使用者本機瀏覽器 `LocalStorage`；附完整 `manifest.json`、Service Worker 及 PNG 圖示。

## 快速開始

1. 使用手機開啟 https://klausyeung-ctrl.github.io/myspeak-ai/
2. **安裝到主畫面**：
   - iPhone / iPad Safari：點按「分享」→「加入主畫面」
   - Android Chrome：點按選單「⋮」→「安裝應用程式」
3. 到「設定」頁填入你的 **Gemini API Key**（必填）及選填 **Azure Speech Key + Region**（預設 `eastasia`）即可開始使用。
