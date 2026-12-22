// RehabCounselor AI - Global Settings, Usage Guardrail, TTS Diagnostics & Local Vault UI
import { MOCK_CASES } from "../data/mockData.js";
import { GEMINI_MODELS, getDailyUsage, setDailyCap, MIN_DAILY_CAP, MAX_DAILY_CAP } from "../services/geminiService.js";
import { RehabCounselorDB } from "../utils/db.js";
import {
  escHtml,
  sanitizeImportedCase,
  sanitizeUserName,
  safeWriteStorage,
  safeRemoveStorage,
  KEY_STORAGE_MODES,
  normalizeKeyStorageMode,
  writeSecretStorage,
  clearAllSecretStorage
} from "../utils/sanitize.js";
import { state, updateStaticUIStrings, updateApiBadge } from "../core/state.js";
import { AudioSynth } from "../core/audioSynth.js";
import { enhanceModalDialog } from "../core/a11y.js";
import { validatePassphrase, isWebCryptoAvailable } from "../utils/vaultCrypto.js";
import { getCustomCases, persistCustomCases, persistPracticeAttempt, vaultDegradedNotice, downloadVaultBackup, restoreVaultBackup, inspectBackupFileText } from "../core/vaultController.js";
import { extractGroupIdFromJwt, fetchMiniMaxTTSAudio } from "../core/speechEngine.js";
import { VOICE_INPUT_MODES, normalizeVoiceInputMode } from "../core/multimodalAudio.js";
import { switchView } from "../core/router.js";

export function bindDailyCapInput(input) {
  if (!input) return;
  input.addEventListener("change", () => {
    const applied = setDailyCap(input.value);
    if (String(applied) !== input.value.trim()) {
      input.value = applied;
      alert(`每日上限需介於 ${MIN_DAILY_CAP} 至 ${MAX_DAILY_CAP} 之間，已調整為 ${applied}。`);
    }
    const panel = input.closest(".daily-usage-panel");
    if (panel) panel.outerHTML = renderDailyUsagePanel();
    bindDailyCapInput(document.getElementById("set-daily-cap"));
  });
}

export function renderDailyUsagePanel() {
  const { used, cap, remaining } = getDailyUsage();
  const pct = cap > 0 ? Math.min(100, Math.round((used / cap) * 100)) : 0;
  const nearLimit = remaining <= Math.max(5, Math.round(cap * 0.1));

  return `
    <div class="daily-usage-panel">
      <div class="daily-usage-header">
        <span class="daily-usage-label"><i class="fa-solid fa-gauge-high"></i> 今日 AI 呼叫額度</span>
        <span class="daily-usage-figure${nearLimit ? " daily-usage-figure-warn" : ""}">
          已用 <strong>${used}</strong> / ${cap}　·　尚餘 <strong>${remaining}</strong> 次
        </span>
      </div>
      <div class="daily-usage-bar" role="presentation">
        <div class="daily-usage-bar-fill${nearLimit ? " daily-usage-bar-warn" : ""}" style="width:${pct}%;"></div>
      </div>
      <div class="daily-usage-controls">
        <label for="set-daily-cap" class="daily-usage-cap-label">每日上限</label>
        <input type="number" id="set-daily-cap" class="daily-usage-cap-input"
               min="${MIN_DAILY_CAP}" max="${MAX_DAILY_CAP}" step="10" value="${cap}"
               aria-describedby="daily-usage-hint">
        <span class="daily-usage-cap-range">（${MIN_DAILY_CAP}–${MAX_DAILY_CAP}）</span>
      </div>
      <p class="daily-usage-hint" id="daily-usage-hint">
        額度於<strong>明日自動重置</strong>。一次面談回合、一次評估報告、一次個案合成各計 1 次；
        離線示範模式不會呼叫 AI，因此不計入。這是你自己的金鑰與帳單，上限可自行調整。
      </p>
    </div>
  `;
}

export function renderSettings(container) {
  container.innerHTML = `
    <div class="glass-card" style="max-width: 600px; margin: 0 auto; display:flex; flex-direction:column; gap:16px;">
      <h3 style="font-size:1.2rem; font-weight:800; color:var(--text-bright); display:flex; align-items:center; gap:8px;">
        <i class="fa-solid fa-sliders" style="color:var(--accent-purple);"></i> 平台全局設定
      </h3>
      
      <form id="settings-form" style="display:flex; flex-direction:column; gap:12px;">
        
        <div class="form-group">
          <label>同工姓名 / 用戶姓名 (User Name)</label>
          <input type="text" id="set-user-name" value="${escHtml(state.userName || '')}" placeholder="例如：陳大文 (請輸入你的姓名)" />
          <p style="font-size:0.75rem; color:var(--text-muted); margin-top:2px;">
            👤 輸入你的姓名後，左下角的「職業復康同工」將會更新為「職業復康同工 (你的姓名)」。
          </p>
        </div>

        <div class="form-group">
          <label>Google Gemini API 金鑰 (API Key)</label>
          <input type="password" id="set-api-key" value="${escHtml(state.apiKey)}" placeholder="輸入 AI 在線模式的金鑰 (AI-ZASy...)" />
          <p style="font-size:0.75rem; color:var(--text-muted); margin-top:2px;">
            🔑 金鑰只存放於你本地瀏覽器（可切換為「共用電腦分頁暫存」），純前端直連 Google Gemini REST 端點，保障機構數據安全。如無金鑰，系統將以預設的高質量示範劇本運行離線體驗模式。
          </p>

          <div style="margin-top:10px; padding:10px 12px; border-radius:8px; background:var(--nested-bg-light); border:1px solid var(--border-subtle); display:flex; flex-direction:column; gap:8px;">
            <label for="set-key-storage-mode" style="font-size:0.78rem; font-weight:700; color:var(--text-bright);">
              <i class="fa-solid fa-shield-halved" style="color:var(--accent-cyan);" aria-hidden="true"></i> 金鑰儲存安全模式（共用電腦／個人裝置）
            </label>
            <select id="set-key-storage-mode">
              <option value="${KEY_STORAGE_MODES.LOCAL}" ${state.keyStorageMode === KEY_STORAGE_MODES.LOCAL ? 'selected' : ''}>個人專用裝置：長期保存於本機瀏覽器 (localStorage)</option>
              <option value="${KEY_STORAGE_MODES.SESSION}" ${state.keyStorageMode === KEY_STORAGE_MODES.SESSION ? 'selected' : ''}>機構共用電腦／平板推薦 ⭐：僅本次分頁暫存，關閉分頁即自動清除 (sessionStorage)</option>
            </select>
            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
              <button type="button" id="btn-clear-api-keys" class="btn" style="padding:5px 12px; font-size:0.75rem; background:rgba(244,63,94,0.1); border:1px solid rgba(244,63,94,0.4); color:var(--accent-rose);">
                <i class="fa-solid fa-eraser" aria-hidden="true"></i> 一鍵清除本機所有 API 金鑰
              </button>
              <span id="clear-keys-status" role="status" aria-live="polite" style="font-size:0.74rem; color:var(--accent-green);"></span>
            </div>
          </div>

          <!-- Milestone 9 / PRD「Usage Guardrail」：緊鄰金鑰欄位顯示今日用量與剩餘額度。
               目的不是省成本，而是讓用自費金鑰的同工心裡有數，
               不會在面談進行到一半才發現額度用完。 -->
          ${renderDailyUsagePanel()}
        </div>

        <div class="form-group">
          <label>大語言模型選擇 (Gemini Model)</label>
          <select id="set-model">
            ${Object.entries(GEMINI_MODELS).map(([id, label]) => `
              <option value="${escHtml(id)}" ${state.selectedModel === id ? 'selected' : ''}>${escHtml(label)}</option>
            `).join("")}
          </select>
        </div>

        <div class="form-group" style="background: rgba(var(--accent-rgb), 0.04); border: 1px solid rgba(var(--accent-rgb), 0.15); border-radius: 10px; padding: 14px; display:flex; flex-direction:column; gap:10px;">
          <label style="font-weight: 700; color: var(--accent-cyan); display:flex; align-items:center; gap:6px;">
            <i class="fa-solid fa-microphone-lines"></i> 廣東話語音朗讀引擎 (Cantonese TTS Engine)
          </label>
          <select id="set-tts-engine">
            <option value="system" ${state.ttsEngine === 'system' ? 'selected' : ''}>系統原生語音 (免費 / 免 API 金鑰)</option>
            <option value="minimax-global" ${state.ttsEngine === 'minimax-global' ? 'selected' : ''}>MiniMax 國際版 (api.minimax.io - 擬真粵語推薦 ⭐)</option>
            <option value="minimax-cn" ${state.ttsEngine === 'minimax-cn' ? 'selected' : ''}>MiniMax 國內版 (api.minimaxi.chat - 中國大陸節點)</option>
          </select>

          <div id="minimax-config-panel" style="${state.ttsEngine && state.ttsEngine.startsWith('minimax') ? 'display:flex;' : 'display:none;'} flex-direction:column; gap:10px; margin-top:4px;">
            <div>
              <label style="font-size:0.8rem; color:var(--text-muted);">MiniMax API 金鑰 (API Key)</label>
              <input type="password" id="set-minimax-api-key" value="${escHtml(state.minimaxApiKey || '')}" placeholder="輸入 MiniMax API Key (eyJ...)" style="margin-top:2px;" />
            </div>

            <div>
              <label style="font-size:0.8rem; color:var(--text-muted);">MiniMax Group ID (用戶群組 ID)</label>
              <input type="text" id="set-minimax-group-id" value="${escHtml(state.minimaxGroupId || '')}" placeholder="例如：181234567890..." style="margin-top:2px;" />
            </div>

            <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px;">
              <div>
                <label style="font-size:0.8rem; color:var(--text-muted);">👨 男案主粵語聲線 (Male Timbre)</label>
                <select id="set-minimax-male-timbre" style="margin-top:2px;">
                  <option value="male-qn-qingse" ${state.minimaxMaleTimbre === 'male-qn-qingse' || state.minimaxMaleTimbre === 'cantonese_male' ? 'selected' : ''}>青年男聲 (male-qn-qingse - 推薦 ⭐)</option>
                  <option value="male-qn-jingying" ${state.minimaxMaleTimbre === 'male-qn-jingying' ? 'selected' : ''}>精英男聲 (male-qn-jingying)</option>
                  <option value="male-qn-daxuesheng" ${state.minimaxMaleTimbre === 'male-qn-daxuesheng' ? 'selected' : ''}>陽光男聲 (male-qn-daxuesheng)</option>
                  <option value="presenter_male" ${state.minimaxMaleTimbre === 'presenter_male' ? 'selected' : ''}>成熟播音男聲 (presenter_male)</option>
                  <option value="male-qn-badao" ${state.minimaxMaleTimbre === 'male-qn-badao' ? 'selected' : ''}>磁性男聲 (male-qn-badao)</option>
                </select>
              </div>

              <div>
                <label style="font-size:0.8rem; color:var(--text-muted);">👩 女案主粵語聲線 (Female Timbre)</label>
                <select id="set-minimax-female-timbre" style="margin-top:2px;">
                  <option value="female-yujie" ${state.minimaxFemaleTimbre === 'female-yujie' || state.minimaxFemaleTimbre === 'cantonese_female' ? 'selected' : ''}>溫柔成熟女聲 (female-yujie - 推薦 ⭐)</option>
                  <option value="female-shaonv" ${state.minimaxFemaleTimbre === 'female-shaonv' ? 'selected' : ''}>活力少女 (female-shaonv)</option>
                  <option value="female-tianmei" ${state.minimaxFemaleTimbre === 'female-tianmei' ? 'selected' : ''}>甜美女聲 (female-tianmei)</option>
                  <option value="female-chengshu" ${state.minimaxFemaleTimbre === 'female-chengshu' ? 'selected' : ''}>幹練成熟女聲 (female-chengshu)</option>
                  <option value="presenter_female" ${state.minimaxFemaleTimbre === 'presenter_female' ? 'selected' : ''}>清晰播音女聲 (presenter_female)</option>
                </select>
              </div>
            </div>

            <div style="display:flex; align-items:center; justify-content:space-between; margin-top:4px;">
              <button type="button" id="btn-test-minimax-tts" class="btn" style="background:rgba(6, 182, 212, 0.15); border:1px solid var(--accent-cyan); color:var(--accent-cyan); font-size:0.75rem; padding:6px 12px;">
                <i class="fa-solid fa-volume-high"></i> 🔊 測試 MiniMax 廣東話發音
              </button>
              <span id="minimax-test-status" style="font-size:0.72rem; color:var(--text-muted);"></span>
            </div>

            <!-- MiniMax API 執行診斷日誌視窗 -->
            <div id="minimax-debug-container" style="display:flex; flex-direction:column; gap:6px; margin-top:10px; border-top:1px dashed var(--card-border); padding-top:10px;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="font-size:0.75rem; font-weight:700; color:var(--accent-cyan);">
                  <i class="fa-solid fa-terminal"></i> 🔍 MiniMax API 執行診斷日誌 (Diagnostic Log)
                </span>
                <div style="display:flex; gap:6px;">
                  <button type="button" id="btn-copy-minimax-log" class="btn" style="padding:3px 8px; font-size:0.7rem; background:var(--surface-subtle); border:1px solid var(--card-border); color:var(--text-bright); border-radius:4px; cursor:pointer;">
                    📋 複製完整日誌
                  </button>
                  <button type="button" id="btn-clear-minimax-log" class="btn" style="padding:3px 8px; font-size:0.7rem; background:var(--surface-subtle); border:1px solid var(--card-border); color:var(--text-muted); border-radius:4px; cursor:pointer;">
                    🧹 清空
                  </button>
                </div>
              </div>
              <pre id="minimax-debug-log" style="background:var(--surface-code); border:1px solid rgba(6,182,212,0.28); color:var(--accent-cyan); padding:10px; border-radius:6px; font-size:0.72rem; max-height:180px; overflow-y:auto; white-space:pre-wrap; word-break:break-all; font-family:monospace; line-height:1.4;">${(state.minimaxLogs && state.minimaxLogs.length > 0) ? escHtml(state.minimaxLogs.join("\n")) : "點擊上方「測試發音」按鈕後，此處將實時輸出連線握手、HTTP 狀態碼與 MiniMax 原始返回內容...（日誌只保留在本次會話，不寫入本機儲存）"}</pre>
            </div>
          </div>
        </div>

        <div class="form-group">
          <label>系統原生 TTS 語音朗讀聲音 (Web Speech Voice Fallback)</label>
          <select id="set-voice">
            <option value="">預設系統廣東話聲音 (Auto HK Voice)</option>
            ${state.voices.filter(v => v.lang === "zh-HK" || v.lang === "zh-Hant-HK" || v.name.toLowerCase().includes("hong kong")).map(v => `
              <option value="${escHtml(v.name)}" ${state.selectedVoiceName === v.name ? 'selected' : ''}>${escHtml(v.name)} (${escHtml(v.lang)})</option>
            `).join("")}
          </select>
          <p style="font-size:0.75rem; color:var(--text-muted); margin-top:2px;">
            📢 系統原生語音使用瀏覽器內建 TTS。若選擇 MiniMax 引擎，當網絡離線或未配置時會自動平滑降級為本原生語音。
          </p>
        </div>

        <div class="form-group">
          <label for="set-voice-input-mode">輔導員語音輸入模式 (Voice Input Mode · Phase 3)</label>
          <select id="set-voice-input-mode">
            <option value="${VOICE_INPUT_MODES.WEB_SPEECH}" ${state.voiceInputMode === VOICE_INPUT_MODES.WEB_SPEECH ? 'selected' : ''}>瀏覽器語音識別 (Web Speech STT — 免費／先轉文字再送出)</option>
            <option value="${VOICE_INPUT_MODES.GEMINI_AUDIO}" ${state.voiceInputMode === VOICE_INPUT_MODES.GEMINI_AUDIO ? 'selected' : ''}>Gemini 原生音訊多模態 (MediaRecorder 原音直傳 · 兼評語氣與同理溫度 ⭐)</option>
          </select>
          <p style="font-size:0.75rem; color:var(--text-muted); margin-top:2px;">
            🎙️ <b>Gemini 原生音訊模式</b>直接將廣東話原音送往 Gemini 進行「語音理解＋語氣／停頓／同理溫度評核＋案主與督導回應」（單次往返僅計 <b>1 次</b>每日呼叫，<b>不於後端或本地保存任何原始音檔</b>；若遇 Chrome STT 誤判為普通話特別推薦使用，需配置 Gemini API 金鑰）。
          </p>
        </div>

        <div class="form-group">
          <label>廣東話語音識別地區語言代碼 (Speech Recognition Locale)</label>
          <select id="set-rec-lang">
            <option value="yue-Hant-HK" ${state.recognitionLang === 'yue-Hant-HK' ? 'selected' : ''}>yue-Hant-HK (粵語專用代碼 - Chrome 強烈推薦 ⭐)</option>
            <option value="zh-HK" ${state.recognitionLang === 'zh-HK' ? 'selected' : ''}>zh-HK (通用香港中文 - 部分瀏覽器可能誤判為普通話)</option>
            <option value="zh-Hant-HK" ${state.recognitionLang === 'zh-Hant-HK' ? 'selected' : ''}>zh-Hant-HK (繁體中文香港 - Safari / Apple 裝置推薦 ⭐)</option>
            <option value="zh-CN" ${state.recognitionLang === 'zh-CN' ? 'selected' : ''}>zh-CN (普通話/簡體中文 - 僅供調試或特殊情況使用)</option>
          </select>
          <p style="font-size:0.75rem; color:var(--text-muted); margin-top:2px;">
            💡 <b style="color:var(--accent-amber);">Chrome 用戶必讀 — 廣東話被誤判為普通話的解決方案：</b><br><br>
            <b>問題根因</b>：Chrome 的語音識別使用 Google 雲端引擎。當你用 <code>zh-HK</code> 代碼時，Google 的引擎可能會根據你的 Google 賬號語言偏好（如設定為國語/普通話）強制覆寫語音模型，導致你講廣東話但辨識出普通話文字。Safari 不受此影響，因為它使用 Apple 本地設備引擎。<br><br>
            <b>解決方法（由高效到保底）</b>：<br>
            1. ⭐ <b>切換至 <code>yue-Hant-HK</code></b>：此代碼是 BCP-47 標準中「粵語（繁體字、香港）」的專用標記，能明確命令 Google 雲端引擎載入粵語聲學模型，不受賬號偏好干擾。<b>本平台已將 Chrome 的預設值自動設為此代碼。</b><br>
            2. 🔒 <b>使用無痕視窗 (Incognito Window)</b>：在無痕視窗中訪問本平台，可徹底隔離 Google 賬號偏好，還原準確的廣東話識別。<br>
            3. ⚙️ <b>修改 Google 賬號語言</b>：在 <code>myaccount.google.com</code> → 個人資料 → 語言偏好設定 中，將首選語言改為「中文（香港）」或「廣東話」。<br><br>
            <b>安全上下文限制 (HTTPS/Localhost)</b>：請確保你使用的是 <code>http://localhost:8000</code> 或 <code>http://127.0.0.1:8000</code> 進行調試；區域網路 IP（如 <code>http://192.168.x.x</code>）會被 Chrome 因「非安全上下文」停用語音識別。
          </p>
        </div>

        <div style="display:flex; justify-content:flex-end; gap:12px; margin-top:16px;">
          <button type="submit" class="btn btn-primary">儲存變更 Save</button>
        </div>
      </form>

      <div style="border-top: 1px solid var(--card-border); margin-top: 20px; padding-top: 20px;">
        <h4 style="font-size:0.88rem; font-weight:800; color:var(--accent-cyan); display:flex; align-items:center; gap:8px; margin-bottom:8px;">
          <i class="fa-solid fa-shield-halved"></i> 資料保險箱 (Local Vault)
        </h4>
        <div style="background:rgba(34,211,238,0.04); border:1px dashed rgba(34,211,238,0.25); border-radius:8px; padding:12px 16px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:16px; flex-wrap:wrap;">
            <div style="flex:1; min-width:220px;">
              <p style="font-size:0.78rem; color:var(--text-bright); font-weight:700; margin-bottom:2px;">
                目前儲存：${state.historySessions.length} 場面談紀錄 · ${getCustomCases().length} 個自定義個案 · ${(state.practiceAttempts || []).length} 筆練習紀錄
              </p>
              <p style="font-size:0.72rem; color:var(--text-muted); line-height:1.4;">
                儲存引擎：${state.vaultMode === "indexeddb"
                  ? '<span style="color:var(--accent-green); font-weight:700;">IndexedDB 大容量保險箱</span>（數百 MB，不受 5MB 配額限制）'
                  : `<span style="color:var(--accent-red); font-weight:700;">⚠️ localStorage 唯讀降級模式</span>（${vaultDegradedNotice().title}；新紀錄仍受 5MB 配額限制，且無法執行還原）`}
                ${state.vaultMode === "indexeddb" ? "" : `<br><span style="color:var(--accent-amber);">${vaultDegradedNotice().body}</span>`}
              </p>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button id="rp-vault-export-btn" type="button" style="background:rgba(34,211,238,0.12); border:1px solid rgba(34,211,238,0.4); color:var(--accent-cyan); font-weight:700; padding:6px 14px; border-radius:8px; cursor:pointer; font-size:0.75rem; white-space:nowrap; transition:all 0.25s ease;">
                <i class="fa-solid fa-download"></i> 匯出全量備份
              </button>
              <button id="rp-vault-export-encrypted-btn" type="button" style="background:rgba(124,58,237,0.14); border:1px solid rgba(124,58,237,0.45); color:var(--accent-purple); font-weight:700; padding:6px 14px; border-radius:8px; cursor:pointer; font-size:0.75rem; white-space:nowrap; transition:all 0.25s ease;">
                <i class="fa-solid fa-lock"></i> 密碼加密匯出
              </button>
              <button id="rp-vault-import-btn" type="button" style="background:rgba(148,163,184,0.12); border:1px solid rgba(148,163,184,0.4); color:var(--text-bright); font-weight:700; padding:6px 14px; border-radius:8px; cursor:pointer; font-size:0.75rem; white-space:nowrap; transition:all 0.25s ease;">
                <i class="fa-solid fa-upload"></i> 匯入備份還原
              </button>
              <input type="file" id="rp-vault-import-input" accept="application/json,.json,.enc.json" style="display:none;">
            </div>
          </div>
          <p style="font-size:0.7rem; color:var(--text-muted); line-height:1.5; margin-top:10px; padding-top:10px; border-top:1px dashed rgba(148,163,184,0.18);">
            <i class="fa-solid fa-lock" style="color:var(--accent-green);"></i>
            備份檔包含全部面談逐字紀錄、臨床評核報告、自定義個案、成就與理論進度，
            <b style="color:var(--text-bright);">但蓄意不含 Gemini / MiniMax API 金鑰</b>，可安全轉存或交予督導。
            「密碼加密匯出」於本機以瀏覽器原生 <code>AES-256-GCM + PBKDF2</code> 加密（<code>.enc.json</code>），匯入時自動識別明文或加密檔。
            還原為覆蓋式操作，會先清空現有保險箱。
          </p>
        </div>
      </div>

      <div style="border-top: 1px solid var(--card-border); margin-top: 20px; padding-top: 20px;">
        <h4 style="font-size:0.88rem; font-weight:800; color:var(--accent-purple); display:flex; align-items:center; gap:8px; margin-bottom:8px;">
          <i class="fa-solid fa-book-medical"></i> 培訓主管教材管理 (Editable Teaching Material JSON)
        </h4>
        <div style="background:rgba(124,58,237,0.05); border:1px dashed rgba(124,58,237,0.3); border-radius:8px; padding:12px 16px; display:flex; justify-content:space-between; align-items:center; gap:14px; flex-wrap:wrap;">
          <div style="flex:1; min-width:220px;">
            <p style="font-size:0.78rem; color:var(--text-bright); font-weight:700; margin-bottom:2px;">免改程式擴充個案庫（PRD「Teaching Material Is Data」）</p>
            <p style="font-size:0.72rem; color:var(--text-muted); line-height:1.45;">
              內建教材均已抽離至 <code>src/content/*.json</code>。培訓主管可匯出現有個案 JSON 範本編輯，或直接匯入自訂個案陣列 JSON 檔案至本機個案庫。
            </p>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button id="rp-content-export-btn" type="button" class="btn" style="font-size:0.75rem; padding:6px 12px; border-color:rgba(124,58,237,0.45); color:var(--accent-purple);">
              <i class="fa-solid fa-file-code"></i> 匯出個案 JSON 範本
            </button>
            <button id="rp-content-import-btn" type="button" class="btn" style="font-size:0.75rem; padding:6px 12px; border-color:rgba(124,58,237,0.45); color:var(--text-bright);">
              <i class="fa-solid fa-file-import"></i> 匯入個案包 JSON
            </button>
            <input type="file" id="rp-content-import-input" accept="application/json,.json" style="display:none;">
          </div>
        </div>
      </div>

      <div style="border-top: 1px solid var(--card-border); margin-top: 20px; padding-top: 20px;">
        <h4 style="font-size:0.88rem; font-weight:800; color:var(--accent-red); display:flex; align-items:center; gap:8px; margin-bottom:8px;">
          <i class="fa-solid fa-triangle-exclamation"></i> 危險區域 (Danger Zone)
        </h4>
        <div style="background:rgba(239,68,68,0.04); border:1px dashed rgba(239,68,68,0.25); border-radius:8px; padding:12px 16px; display:flex; justify-content:space-between; align-items:center; gap:16px;">
          <div style="flex:1;">
            <p style="font-size:0.78rem; color:var(--text-bright); font-weight:700; margin-bottom:2px;">重設學習進度與數據</p>
            <p style="font-size:0.72rem; color:var(--text-muted); line-height:1.4;">此操作將會清空你本地所有的對話歷史、臨床評核報告、自定義個案以及已解鎖的成就徽章。該操作不可撤銷，請謹慎操作。</p>
          </div>
          <button id="rp-reset-progress-btn" type="button" class="btn btn-reset" style="background:rgba(239,68,68,0.12); border:1px solid rgba(239,68,68,0.4); color:#ef4444; font-weight:700; padding:6px 14px; border-radius:8px; cursor:pointer; font-size:0.75rem; white-space:nowrap; transition:all 0.25s ease;">重設進度 Reset</button>
        </div>
      </div>
    </div>
  `;

  // Toggle MiniMax config panel on engine select change
  const engineSelect = document.getElementById("set-tts-engine");
  const minimaxPanel = document.getElementById("minimax-config-panel");
  if (engineSelect && minimaxPanel) {
    engineSelect.addEventListener("change", () => {
      const isMiniMax = engineSelect.value.startsWith("minimax");
      minimaxPanel.style.display = isMiniMax ? "flex" : "none";
    });
  }

  // Auto-detect & fill Group ID when API Key is pasted
  const apiKeyInput = document.getElementById("set-minimax-api-key");
  const groupIdInput = document.getElementById("set-minimax-group-id");
  if (apiKeyInput && groupIdInput) {
    apiKeyInput.addEventListener("input", () => {
      const token = apiKeyInput.value.trim();
      const extractedGid = extractGroupIdFromJwt(token);
      if (extractedGid && !groupIdInput.value.trim()) {
        groupIdInput.value = extractedGid;
      }
    });
  }

  // MiniMax Voice Test Button Listener
  const testTtsBtn = document.getElementById("btn-test-minimax-tts");
  const testStatus = document.getElementById("minimax-test-status");
  if (testTtsBtn) {
    testTtsBtn.addEventListener("click", async () => {
      const engine = engineSelect ? engineSelect.value : state.ttsEngine;
      const isCn = engine === "minimax-cn";
      const key = (document.getElementById("set-minimax-api-key")?.value || "").trim();
      const groupId = (document.getElementById("set-minimax-group-id")?.value || "").trim();
      const maleVoice = document.getElementById("set-minimax-male-timbre")?.value || "cantonese_male";
      
      if (!key) {
        alert("請先輸入 MiniMax API 金鑰再進行發音測試！");
        return;
      }

      testTtsBtn.disabled = true;
      testStatus.textContent = "⏳ 正在合成測試語音...";
      testStatus.style.color = "var(--accent-cyan)";

      try {
        const testText = "同工你好！我係 MiniMax 廣東話語音引擎，祝你輔導順利！";
        const audioUrl = await fetchMiniMaxTTSAudio(testText, maleVoice, key, groupId, isCn);
        const audio = new Audio(audioUrl);
        
        audio.onended = () => {
          testTtsBtn.disabled = false;
          testStatus.textContent = "✅ 語音播放完畢，連線正常！";
          testStatus.style.color = "var(--accent-green)";
          URL.revokeObjectURL(audioUrl);
        };
        
        audio.onerror = (e) => {
          testTtsBtn.disabled = false;
          testStatus.textContent = "❌ 音訊解碼失敗";
          testStatus.style.color = "var(--accent-rose)";
          URL.revokeObjectURL(audioUrl);
        };

        await audio.play();
      } catch (err) {
        testTtsBtn.disabled = false;
        testStatus.textContent = `❌ 連線失敗: ${err.message}`;
        testStatus.style.color = "var(--accent-rose)";
      }
    });
  }

  // Copy MiniMax Diagnostic Log
  // Milestone 9：每日上限輸入。setDailyCap() 會把值夾在合法範圍內並回傳實際採用值，
  // 因此輸入 0 或 99999 都不會產生無效設定 —— 直接回填實際值讓同工看見。
  const capInput = document.getElementById("set-daily-cap");
  if (capInput) {
    const applyCap = () => {
      const applied = setDailyCap(capInput.value);
      if (String(applied) !== capInput.value.trim()) {
        capInput.value = applied;
        alert(`每日上限需介於 ${MIN_DAILY_CAP} 至 ${MAX_DAILY_CAP} 之間，已調整為 ${applied}。`);
      }
      const panel = capInput.closest(".daily-usage-panel");
      if (panel) panel.outerHTML = renderDailyUsagePanel();
      const again = document.getElementById("set-daily-cap");
      if (again) bindDailyCapInput(again);
    };
    capInput.addEventListener("change", applyCap);
  }

  const copyLogBtn = document.getElementById("btn-copy-minimax-log");
  if (copyLogBtn) {
    copyLogBtn.addEventListener("click", async () => {
      const logBox = document.getElementById("minimax-debug-log");
      const textToCopy = logBox ? logBox.textContent : (state.minimaxLogs || []).join("\n");
      try {
        await navigator.clipboard.writeText(textToCopy);
        const origText = copyLogBtn.innerHTML;
        copyLogBtn.innerHTML = "✅ 已複製！";
        setTimeout(() => copyLogBtn.innerHTML = origText, 2000);
      } catch (err) {
        alert("複製失敗，請手動全選下方日誌文字進行複製。");
      }
    });
  }

  // Clear MiniMax Diagnostic Log
  const clearLogBtn = document.getElementById("btn-clear-minimax-log");
  if (clearLogBtn) {
    clearLogBtn.addEventListener("click", () => {
      state.minimaxLogs = [];
      localStorage.removeItem("rehab_minimax_debug_log"); // 清掉舊版可能殘留的痕跡
      const logBox = document.getElementById("minimax-debug-log");
      if (logBox) logBox.textContent = "日誌已清空。點擊上方「測試發音」即可生成全新診斷日誌。";
    });
  }

  // Shared-Device 1-Click API Key Wipe (Gemini + MiniMax from both sessionStorage and localStorage)
  const clearKeysBtn = document.getElementById("btn-clear-api-keys");
  if (clearKeysBtn) {
    clearKeysBtn.addEventListener("click", () => {
      AudioSynth.playClick();
      clearAllSecretStorage();
      state.apiKey = "";
      state.minimaxApiKey = "";
      state.minimaxGroupId = "";
      state.minimaxWorkingConfig = null;
      const apiInput = document.getElementById("set-api-key");
      const mmKeyInput = document.getElementById("set-minimax-api-key");
      const mmGidInput = document.getElementById("set-minimax-group-id");
      if (apiInput) apiInput.value = "";
      if (mmKeyInput) mmKeyInput.value = "";
      if (mmGidInput) mmGidInput.value = "";
      updateApiBadge();
      const statusEl = document.getElementById("clear-keys-status");
      if (statusEl) statusEl.textContent = "✅ 已徹底清除本機及目前分頁內的所有 API 金鑰。";
    });
  }

  // Attach Settings Submit
  const form = document.getElementById("settings-form");
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    
    const userName = sanitizeUserName(document.getElementById("set-user-name").value);
    const key = document.getElementById("set-api-key").value.trim();
    const keyStorageMode = normalizeKeyStorageMode(document.getElementById("set-key-storage-mode")?.value);
    const model = document.getElementById("set-model").value;
    const ttsEngine = document.getElementById("set-tts-engine").value;
    const minimaxKey = document.getElementById("set-minimax-api-key")?.value.trim() || "";
    const minimaxGroup = document.getElementById("set-minimax-group-id")?.value.trim() || "";
    const maleTimbre = document.getElementById("set-minimax-male-timbre")?.value || "cantonese_male";
    const femaleTimbre = document.getElementById("set-minimax-female-timbre")?.value || "cantonese_female";
    const voice = document.getElementById("set-voice").value;
    const recLang = document.getElementById("set-rec-lang").value;
    const voiceInputMode = normalizeVoiceInputMode(document.getElementById("set-voice-input-mode")?.value);

    state.userName = userName;
    state.apiKey = key;
    state.keyStorageMode = keyStorageMode;
    state.selectedModel = model;
    state.ttsEngine = ttsEngine;
    state.minimaxApiKey = minimaxKey;
    state.minimaxGroupId = minimaxGroup;
    state.minimaxMaleTimbre = maleTimbre;
    state.minimaxFemaleTimbre = femaleTimbre;
    state.minimaxWorkingConfig = null; // 變更設定後重置端點快取
    state.selectedVoiceName = voice;
    state.recognitionLang = recLang;
    state.voiceInputMode = voiceInputMode;

    safeWriteStorage("rehab_user_name", userName);
    safeWriteStorage("rehab_key_storage_mode", keyStorageMode);
    writeSecretStorage("rehab_gemini_api_key", key, keyStorageMode);
    safeWriteStorage("rehab_selected_model", model);
    safeWriteStorage("rehab_tts_engine", ttsEngine);
    writeSecretStorage("rehab_minimax_api_key", minimaxKey, keyStorageMode);
    writeSecretStorage("rehab_minimax_group_id", minimaxGroup, keyStorageMode);
    safeWriteStorage("rehab_minimax_male_timbre", maleTimbre);
    safeWriteStorage("rehab_minimax_female_timbre", femaleTimbre);
    safeWriteStorage("rehab_selected_voice", voice);
    safeWriteStorage("rehab_recognition_lang", recLang);
    safeWriteStorage("rehab_voice_input_mode", voiceInputMode);

    updateStaticUIStrings();
    updateApiBadge();
    alert("設定儲存成功！");
    
    // Redirect to Dashboard
    const dashLink = document.querySelector('.nav-item[data-target="dashboard"]');
    if (dashLink) dashLink.click();
  });

  // ADR-0005：資料保險箱 匯出 / 還原
  const vaultExportBtn = document.getElementById("rp-vault-export-btn");
  if (vaultExportBtn) {
    vaultExportBtn.addEventListener("click", async () => {
      AudioSynth.playClick();
      const originalHTML = vaultExportBtn.innerHTML;
      vaultExportBtn.disabled = true;
      vaultExportBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 匯出中...';
      const ok = await downloadVaultBackup();
      vaultExportBtn.innerHTML = ok
        ? '<i class="fa-solid fa-check"></i> 已匯出'
        : originalHTML;
      if (ok) AudioSynth.playSuccess();
      setTimeout(() => {
        vaultExportBtn.disabled = false;
        vaultExportBtn.innerHTML = originalHTML;
      }, 2000);
    });
  }

  const vaultExportEncryptedBtn = document.getElementById("rp-vault-export-encrypted-btn");
  if (vaultExportEncryptedBtn) {
    vaultExportEncryptedBtn.addEventListener("click", () => {
      AudioSynth.playClick();
      if (!isWebCryptoAvailable()) {
        alert("⚠️ 目前環境不支援 Web Crypto API（需使用 HTTPS 或現代瀏覽器），請改用一般明文匯出。");
        return;
      }
      openVaultPassphraseModal({
        mode: "encrypt",
        triggerEl: vaultExportEncryptedBtn,
        onSubmit: async (passphrase) => {
          await downloadVaultBackup({ encrypted: true, passphrase });
          AudioSynth.playSuccess();
          return { ok: true };
        }
      });
    });
  }

  const vaultImportBtn = document.getElementById("rp-vault-import-btn");
  const vaultImportInput = document.getElementById("rp-vault-import-input");
  if (vaultImportBtn && vaultImportInput) {
    vaultImportBtn.addEventListener("click", () => {
      AudioSynth.playClick();
      vaultImportInput.click();
    });
    vaultImportInput.addEventListener("change", async () => {
      const file = vaultImportInput.files && vaultImportInput.files[0];
      // 無論成敗都要清空 input.value，否則同工再選同一個檔案不會觸發 change。
      vaultImportInput.value = "";
      if (!file) return;

      let fileText = "";
      try {
        fileText = await file.text();
      } catch (e) {
        alert(`無法讀取備份檔案：${e.message}`);
        return;
      }

      const inspection = inspectBackupFileText(fileText);
      if (!inspection.encrypted) {
        const ok = await restoreVaultBackup(file, { preReadText: fileText });
        if (ok) switchView("settings"); // 重新渲染設定頁以更新保險箱用量顯示
        return;
      }

      openVaultPassphraseModal({
        mode: "decrypt",
        triggerEl: vaultImportBtn,
        onSubmit: async (passphrase) => {
          const res = await restoreVaultBackup(file, {
            preReadText: fileText,
            passphrase,
            returnDetails: true
          });
          if (res.ok) {
            setTimeout(() => switchView("settings"), 0);
            return { ok: true };
          }
          if (res.cancelled) return { ok: true };
          return { ok: false, message: res.message || "解密還原失敗。" };
        }
      });
    });
  }

  // M12 / D29：培訓主管教材 JSON 範本匯出／個案包匯入
  const contentExportBtn = document.getElementById("rp-content-export-btn");
  if (contentExportBtn) {
    contentExportBtn.addEventListener("click", () => {
      AudioSynth.playClick();
      const blob = new Blob([JSON.stringify(state.cases, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "rehab-cases-pack.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });
  }

  const contentImportBtn = document.getElementById("rp-content-import-btn");
  const contentImportInput = document.getElementById("rp-content-import-input");
  if (contentImportBtn && contentImportInput) {
    contentImportBtn.addEventListener("click", () => {
      AudioSynth.playClick();
      contentImportInput.click();
    });
    contentImportInput.addEventListener("change", async () => {
      const file = contentImportInput.files && contentImportInput.files[0];
      if (!file) { contentImportInput.value = ""; return; }
      try {
        const parsed = JSON.parse(await file.text());
        const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.cases) ? parsed.cases : null);
        if (!list) throw new Error("JSON 必須為個案陣列或包含 cases 陣列的物件。");
        let added = 0;
        for (const raw of list) {
          const clean = sanitizeImportedCase(raw);
          if (!clean || !clean.name || !clean.health_condition) continue;
          clean.id = `pack_${Date.now()}_${added}_${Math.random().toString(36).slice(2, 5)}`;
          state.cases.unshift(clean);
          added++;
        }
        if (added === 0) throw new Error("檔案中沒有包含必要欄位（name、health_condition）的有效個案。");
        await persistCustomCases();
        await persistPracticeAttempt({ kind: "case_created", itemId: `pack_${added}`, correct: true, score: added, maxScore: added });
        AudioSynth.playSuccess();
        alert(`✅ 成功匯入 ${added} 個教材個案至本機個案庫！`);
        switchView("settings");
      } catch (err) {
        AudioSynth.playError();
        alert(`匯入教材包失敗：${err.message}`);
      } finally {
        contentImportInput.value = "";
      }
    });
  }

  // Attach Settings Reset Progress Submit
  const resetBtn = document.getElementById("rp-reset-progress-btn");
  if (resetBtn) {
    resetBtn.addEventListener("click", async () => {
      // ADR-0005：破壞性操作前先引導匯出備份，避免無備份的不可逆資料遺失。
      const sessionCount = state.historySessions.length;
      const customCount = getCustomCases().length;
      if (sessionCount > 0 || customCount > 0) {
        if (confirm(`💾 保險箱內現有 ${sessionCount} 場面談紀錄、${customCount} 個自定義個案。\n\n建議先匯出備份再重設。\n\n按「確定」立即匯出備份檔；按「取消」則跳過備份直接繼續。`)) {
          await downloadVaultBackup();
        }
      }

      if (!confirm("⚠️ 同工，你確定要清除所有的學習進度嗎？\n此操作將會清除所有歷史對話報告、自定義個案與成就徽章，且不可還原！")) {
        return;
      }
      if (!confirm("🔒 最後安全鎖確認：確定要執行重設並將所有進度歸零嗎？")) {
        return;
      }

      // 1. Play warning sound
      AudioSynth.playWarning();

      // 2a. ADR-0005：清空 IndexedDB 保險箱。
      //     若少了這一步，重設後看似清空，但下次開機 hydrateVault() 會把舊資料整批撈回來。
      try {
        // Milestone 8 補完：此處此前無 try —— clearAll() 拋錯即成為未處理的
        // rejection，重設半途中止而畫面毫無提示，同工不知道有沒有成功。
        await RehabCounselorDB.clearAll();
      } catch (err) {
        console.error("[Vault] 清空保險箱失敗：", err);
        AudioSynth.playError();
        alert(`⚠️ 重設未能完成：${(err && err.message) || err}\n\n保險箱內的資料可能仍在。請重新整理後再試一次，或先到「系統設定 → 資料保險箱」匯出備份。`);
        return;
      }
      state.historySessions = [];
      state.practiceAttempts = [];

      // 2b. Clear LocalStorage learning progress (保留 Gemini / MiniMax API 金鑰，與介面說明一致)
      safeRemoveStorage("rehab_sessions_history");
      safeRemoveStorage("rehab_custom_cases");
      safeRemoveStorage("rehab_practice_attempts");
      safeRemoveStorage("rehab_unlocked_achievements");
      // 兩鍵已於 Milestone 7 停用（D7），此處仍移除以清掉舊安裝的殘留值。
      safeRemoveStorage("rehab_completed_cases_count");
      safeRemoveStorage("rehab_completed_case_ids");
      safeRemoveStorage("rehab_m7_achievement_reconcile");
      safeRemoveStorage("rehab_theory_progress");

      // 3. Reset learning progress state properties to defaults (保留金鑰與語音偏好)
      state.cases = [...MOCK_CASES];
      state.unlockedAchievements = [];
      state.achievementsReconciledCount = 0;
      state.activeCase = null;
      state.activeSession = null;
      state.miGameScore = 0;
      state.miGameIndex = 0;
      state.theoryProgress = {
        act: { info: false, flashcards: false, test: false },
        mi: { info: false, flashcards: false, test: false },
        icf: { info: false, flashcards: false, test: false }
      };

      // 4. Update UI immediately
      updateStaticUIStrings();

      // 5. Show success toast (re-uses existing styled toast element)
      const toast = document.createElement("div");
      toast.className = "achievement-toast show";
      toast.innerHTML = `
        <div class="toast-badge-icon" style="color: var(--accent-green); border-color: var(--accent-green);"><i class="fa-solid fa-circle-check"></i></div>
        <div class="toast-content">
          <div class="toast-title" style="color: var(--accent-green);">系統自癒成功</div>
          <div class="toast-name">學習進度已重置</div>
          <div class="toast-desc">所有的培訓數據、自定義個案與解鎖徽章已安全歸零。</div>
        </div>
      `;
      document.body.appendChild(toast);
      setTimeout(() => {
        toast.classList.remove("show");
        setTimeout(() => toast.remove(), 600);
      }, 4000);

      // 6. Update Badge UI
      updateApiBadge();

      // 7. Direct jump back to Dashboard
      const dashLink = document.querySelector('.nav-item[data-target="dashboard"]');
      if (dashLink) dashLink.click();
    });
  }
}

/* ==========================================================================
   Phase 3 Item 5: Accessible Passphrase Modal for Web Crypto Vault Export/Import
   ========================================================================== */
export function openVaultPassphraseModal({ mode = "encrypt", triggerEl = null, onSubmit }) {
  const existing = document.getElementById("vault-passphrase-overlay");
  if (existing) existing.remove();

  const isEncrypt = mode === "encrypt";
  const overlay = document.createElement("div");
  overlay.id = "vault-passphrase-overlay";
  overlay.className = "popup-overlay";
  overlay.setAttribute("aria-labelledby", "vault-pass-title");

  overlay.innerHTML = `
    <div class="popup-content vault-pass-modal">
      <div class="popup-header">
        <h3 class="popup-title" id="vault-pass-title">
          <i class="fa-solid fa-shield-halved" style="color:var(--accent-purple); margin-right:8px;" aria-hidden="true"></i>
          ${isEncrypt ? "設定本機備份加密密碼 (AES-256-GCM)" : "輸入備份解密密碼"}
        </h3>
        <button type="button" class="btn btn-circle" id="vault-pass-close-btn" style="border:none; background:transparent;" aria-label="關閉密碼視窗">
          <i class="fa-solid fa-xmark" style="font-size:1.15rem;" aria-hidden="true"></i>
        </button>
      </div>
      <form id="vault-pass-form" class="popup-body" style="display:flex; flex-direction:column; gap:12px;">
        <p style="font-size:0.82rem; color:var(--text-main); line-height:1.6; margin:0;">
          ${isEncrypt
            ? "資料將於本機使用 Web Crypto（<code>AES-256-GCM + PBKDF2</code>）加密後匯出為 <code>.enc.json</code>，即使透過電郵或通訊軟件交予督導亦無法在無密碼下拆閱。請妥善記下密碼——本平台不設密碼找回。"
            : "偵測到加密備份檔（<code>.enc.json</code>），請輸入匯出時設定的密碼以於本機解密並還原至保險箱。"}
        </p>

        <div class="form-group" style="margin-bottom:4px;">
          <label for="vault-pass-input">${isEncrypt ? "加密密碼（至少 6 個字元）" : "解密密碼"}</label>
          <input type="password" id="vault-pass-input" autocomplete="${isEncrypt ? "new-password" : "current-password"}" placeholder="輸入 6–128 字元密碼" required />
        </div>

        ${isEncrypt ? `
        <div class="form-group" style="margin-bottom:4px;">
          <label for="vault-pass-confirm">再次確認加密密碼</label>
          <input type="password" id="vault-pass-confirm" autocomplete="new-password" placeholder="請再次輸入相同密碼" required />
        </div>` : ""}

        <div id="vault-pass-error" class="vault-pass-error" role="alert" hidden></div>

        <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:6px;">
          <button type="button" class="btn" id="vault-pass-cancel-btn">取消</button>
          <button type="submit" class="btn btn-primary" id="vault-pass-submit-btn">
            <i class="fa-solid ${isEncrypt ? "fa-lock" : "fa-unlock"}" aria-hidden="true"></i>
            ${isEncrypt ? "加密並匯出 (.enc.json)" : "解密並還原"}
          </button>
        </div>
      </form>
    </div>
  `;

  document.body.appendChild(overlay);

  let cleanupDialog = null;
  const closeModal = () => {
    overlay.classList.remove("show");
    if (cleanupDialog) {
      cleanupDialog();
      cleanupDialog = null;
    }
    setTimeout(() => overlay.remove(), 200);
  };

  const passInput = overlay.querySelector("#vault-pass-input");
  const confirmInput = overlay.querySelector("#vault-pass-confirm");
  const errorBox = overlay.querySelector("#vault-pass-error");
  const submitBtn = overlay.querySelector("#vault-pass-submit-btn");
  const form = overlay.querySelector("#vault-pass-form");

  const showError = (msg) => {
    if (!errorBox) return;
    errorBox.textContent = msg;
    errorBox.hidden = false;
  };

  overlay.querySelector("#vault-pass-close-btn").addEventListener("click", () => {
    AudioSynth.playClick();
    closeModal();
  });
  overlay.querySelector("#vault-pass-cancel-btn").addEventListener("click", () => {
    AudioSynth.playClick();
    closeModal();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (errorBox) errorBox.hidden = true;

    const pw = passInput ? passInput.value : "";
    const check = validatePassphrase(pw);
    if (!check.ok) {
      showError(check.message);
      if (passInput) passInput.focus();
      return;
    }

    if (isEncrypt && confirmInput && pw !== confirmInput.value) {
      showError("兩次輸入的密碼不一致，請重新確認。");
      confirmInput.focus();
      return;
    }

    const origHTML = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> ${isEncrypt ? "加密中…" : "解密中…"}`;

    try {
      const res = typeof onSubmit === "function" ? await onSubmit(pw) : { ok: true };
      if (res && res.ok === false) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = origHTML;
        showError(res.message || "處理失敗，請重試。");
        if (passInput) {
          passInput.focus();
          passInput.select();
        }
        return;
      }
      closeModal();
    } catch (err) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = origHTML;
      showError(err?.message || "操作失敗，請重試。");
      if (passInput) passInput.focus();
    }
  });

  setTimeout(() => {
    overlay.classList.add("show");
    cleanupDialog = enhanceModalDialog(overlay, closeModal, triggerEl);
    if (passInput) passInput.focus();
  }, 10);
}
