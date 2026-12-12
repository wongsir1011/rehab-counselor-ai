// RehabCounselor AI - Live Cantonese Roleplay Room, Supervisor Panel & Session Report
import { generateClientReply, generateClientReplyFromAudio, generateSessionReport, generateSoapSuggestions, getScriptedFlow } from "../services/geminiService.js";
import { escHtml, formatSessionNotesForDisplay, safeWriteStorage } from "../utils/sanitize.js";
import { exportSessionReport, exportSessionReportHTML } from "../utils/exportReport.js";
import { state } from "../core/state.js";
import { AudioSynth } from "../core/audioSynth.js";
import { hasEvaluation, computeCounselorRecord, practiceSupportNoticeHTML } from "../core/record.js";
import { persistCompletedSession, writeSessionToVault } from "../core/vaultController.js";
import { checkAndUnlockAchievements } from "../core/achievements.js";
import { speakCantonese, stopRecording, initVoiceRecognition } from "../core/speechEngine.js";
import { switchView, discardActiveInterview } from "../core/router.js";
import { getCaseRiskProfile, detectRiskInText, renderRiskEscalationPanelHTML } from "../core/riskProtocol.js";
import { extractOfflineIcfClues, appendIcfClueToNotes, formatIcfClueLine, renderIcfClueChipsHTML } from "../core/icfClues.js";
import {
  VOICE_INPUT_MODES,
  formatAudioDuration,
  renderVocalFeedbackCardHTML,
  resolveEffectiveVoiceInputMode
} from "../core/multimodalAudio.js";
import {
  createBranchSeed,
  buildBranchComparison,
  sanitizeBranchMeta,
  renderTurnTimelineHTML,
  renderBranchReviewPanelHTML,
  renderBranchComparisonHTML
} from "../core/branchRetry.js";

export function renderOfflineScriptUnavailable(selectedCase) {
  state.activeView = "roleplay";
  window.scrollTo({ top: 0, left: 0, behavior: "auto" });

  const title = document.getElementById("view-title");
  const subtitle = document.getElementById("view-subtitle");
  if (title) title.textContent = `離線示範模式：${selectedCase.name}`;
  if (subtitle) subtitle.textContent = `此個案未附示範劇本，需要配置 AI 金鑰才能進行對話。`;

  const mount = document.getElementById("content-view-mount");
  mount.innerHTML = `
    <div class="glass-card" style="max-width:620px; margin:40px auto; padding:32px; display:flex; flex-direction:column; gap:18px; text-align:center; align-items:center;">
      <div style="font-size:2.6rem; line-height:1;">${escHtml(selectedCase.avatar || "👤")}</div>
      <div>
        <h3 style="font-size:1.1rem; font-weight:800; color:var(--text-bright); margin-bottom:6px;">${escHtml(selectedCase.name)} 未附示範劇本</h3>
        <p style="font-size:0.86rem; color:var(--text-muted); line-height:1.7;">
          你目前處於<b style="color:var(--accent-amber);">離線示範模式（未配置 API 金鑰）</b>。<br>
          離線模式只能播放個案自帶的預設劇本，而此個案沒有。<br>
          本平台不會以預先寫好的通用對白冒充案主回應，因此無法在此模式下與他對話。
        </p>
      </div>
      <div style="background:rgba(245,158,11,0.06); border:1px dashed rgba(245,158,11,0.3); border-radius:8px; padding:12px 16px; font-size:0.78rem; color:var(--text-main); line-height:1.6; text-align:left;">
        <i class="fa-solid fa-key" style="color:var(--accent-amber);"></i>
        於「系統設定」輸入 Google Gemini API 金鑰後，即可與<b>任何個案</b>（包括你自行合成的個案）進行真實 AI 廣東話對話。
      </div>
      <div style="display:flex; gap:10px; flex-wrap:wrap; justify-content:center;">
        <button class="btn btn-primary" id="offline-goto-settings-btn"><i class="fa-solid fa-gear"></i> 前往設定頁配置金鑰</button>
        <button class="btn" id="offline-back-to-arena-btn" style="background:var(--nested-bg-medium); border:1px solid var(--card-border); color:var(--text-bright);"><i class="fa-solid fa-arrow-left"></i> 返回個案大廳</button>
      </div>
    </div>
  `;

  const gotoSettings = document.getElementById("offline-goto-settings-btn");
  if (gotoSettings) {
    gotoSettings.addEventListener("click", () => {
      AudioSynth.playClick();
      const link = document.querySelector('.nav-item[data-target="settings"]');
      if (link) link.click();
    });
  }
  const backToArena = document.getElementById("offline-back-to-arena-btn");
  if (backToArena) {
    backToArena.addEventListener("click", () => {
      AudioSynth.playClick();
      // Milestone 8：此路徑未建立 activeSession，述詞本就為 false；
      // 顯式標註以免日後改動時誤加攔截。
      switchView("arena", { skipUnsavedGuard: true });
    });
  }
}

export function startRoleplaySession(selectedCase, opts = {}) {
  // M6：無金鑰的離線示範模式只能播放個案自帶的劇本。沒有劇本就不能對話，
  // 也不得以假對白充數（PRD v3: No Fabricated Clinical Content）。
  // 集中在此判斷，四個進入面談的入口自動受同一條規則保護。
  if (!state.apiKey && getScriptedFlow(selectedCase).length === 0) {
    renderOfflineScriptUnavailable(selectedCase);
    return;
  }

  const branchSeed = opts && opts.branchSeed ? opts.branchSeed : null;
  const priorHistory = branchSeed && Array.isArray(branchSeed.priorHistory)
    ? JSON.parse(JSON.stringify(branchSeed.priorHistory))
    : [];
  const branchMeta = branchSeed
    ? sanitizeBranchMeta({
        sourceSessionId: branchSeed.sourceSessionId,
        branchTurnNumber: branchSeed.branchTurnNumber,
        branchUserIndex: branchSeed.branchUserIndex,
        originalUserText: branchSeed.originalUserText,
        originalClientReply: branchSeed.originalClientReply,
        originalCoachHint: branchSeed.originalCoachHint
      })
    : null;

  state.activeCase = selectedCase;
  state.activeSession = {
    history: priorHistory,
    notes: { soap: "", icf: "" },
    report: null,
    promptModifiers: [],
    ...(branchMeta ? { branchMeta } : {})
  };
  
  state.activeView = "roleplay";
  window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  
  const title = document.getElementById("view-title");
  const subtitle = document.getElementById("view-subtitle");
  title.textContent = branchMeta
    ? `分支重試（第 ${branchMeta.branchTurnNumber} 回合）：對話 ${selectedCase.name}`
    : `模擬輔導室：對話 ${selectedCase.name}`;
  subtitle.textContent = branchMeta
    ? `刻意練習模式：保留前段脈絡，嘗試調整介入回應並觀察案主反應差異。`
    : `請扮演職業復康就業導師，使用 MI & ACT 技巧進行就業輔導與諮商。`;

  const mount = document.getElementById("content-view-mount");
  const hasMediaRecorder = typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
  const hasWebSpeech = typeof window !== "undefined" && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  const initialVoiceResolution = resolveEffectiveVoiceInputMode({
    preferredMode: state.voiceInputMode,
    hasApiKey: !!state.apiKey,
    hasMediaRecorder,
    hasWebSpeech
  });
  const isInitialGeminiAudio = initialVoiceResolution.effectiveMode === VOICE_INPUT_MODES.GEMINI_AUDIO;
  
  mount.innerHTML = `
    <div class="roleplay-room">
      <!-- Left: Dialogue panel -->
      <div class="dialogue-panel">
        
        <!-- Case Info Header & System Speech Helper Notice -->
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; background:var(--surface-subtle); padding:8px 16px; border-radius:10px; border:1px solid var(--card-border);">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-size:1.5rem;" id="rp-active-avatar" class="active-rp-avatar">${escHtml(selectedCase.avatar)}</span>
            <div>
              <h4 style="font-weight:800; color:var(--text-bright); font-size:0.95rem;">${escHtml(selectedCase.name)}</h4>
              <p style="font-size:0.75rem; color:var(--text-muted);">${escHtml(selectedCase.health_condition)} | ${escHtml(selectedCase.age)}歲</p>
            </div>
          </div>
          <button id="rp-speech-toggle-btn" class="speech-control-toggle ${state.isSpeechMuted ? 'muted' : ''}" title="${state.isSpeechMuted ? '點擊開啟案主自動語音朗讀' : '點擊靜音案主自動語音朗讀'}">
            <i class="fa-solid ${state.isSpeechMuted ? 'fa-volume-xmark' : 'fa-volume-high'}"></i>
            <span>${state.isSpeechMuted ? '語音輸出已靜音' : '語音輸出已開啟'}</span>
          </button>
        </div>

        <!-- Chrome Cantonese STT Diagnostic Banner -->
        ${(() => {
          const ua = navigator.userAgent.toLowerCase();
          const isChrome = ua.includes("chrome") && !ua.includes("edg");
          if (!isChrome) return '';
          const bannerDisplay = isInitialGeminiAudio ? "none" : "flex";
          const isOptimal = state.recognitionLang === 'yue-Hant-HK';
          if (isOptimal) return `
            <div id="rp-chrome-stt-banner" style="display:${bannerDisplay}; align-items:center; gap:8px; padding:8px 14px; margin-bottom:10px; border-radius:8px; background:rgba(6,182,212,0.08); border:1px solid rgba(6,182,212,0.25); font-size:0.78rem; color:var(--accent-cyan); transition:all 0.3s ease;">
              <i class="fa-solid fa-circle-check" style="flex-shrink:0;"></i>
              <span>Chrome 廣東話模式已啟用 (<code style="background:var(--nested-bg-medium); padding:1px 4px; border-radius:3px; font-size:0.72rem;">yue-Hant-HK</code>)。如仍被誤判為普通話，請嘗試<b>無痕視窗</b>或切換「Gemini 原生音訊」。</span>
            </div>
          `;
          return `
            <div id="rp-chrome-stt-banner" style="display:${bannerDisplay}; align-items:center; gap:8px; padding:8px 14px; margin-bottom:10px; border-radius:8px; background:rgba(251,191,36,0.08); border:1px solid rgba(251,191,36,0.3); font-size:0.78rem; color:var(--accent-amber); transition:all 0.3s ease;">
              <i class="fa-solid fa-triangle-exclamation" style="flex-shrink:0;"></i>
              <span>Chrome 目前使用 <code style="background:var(--nested-bg-medium); padding:1px 4px; border-radius:3px; font-size:0.72rem;">${state.recognitionLang}</code>，廣東話可能被誤判為普通話。</span>
              <button id="rp-chrome-fix-btn" class="btn" style="margin-left:auto; padding:3px 10px; font-size:0.72rem; font-weight:700; background:rgba(251,191,36,0.15); border:1px solid rgba(251,191,36,0.4); color:var(--accent-amber); border-radius:6px; cursor:pointer; white-space:nowrap; transition:all 0.2s ease;">一鍵切換 yue-Hant-HK</button>
            </div>
          `;
        })()}

        <!-- M11 / D25: 機構危機處置與轉介指引掛載點（風險個案進入即顯示，其餘個案偵測到風險披露時即時彈出） -->
        <div id="rp-risk-escalation-mount">${renderRiskEscalationPanelHTML(getCaseRiskProfile(selectedCase))}</div>

        <!-- Phase 3 Item 4: Branch & Retry Deliberate Practice Context / Comparison Mount -->
        <div id="rp-branch-panel">${branchMeta ? renderBranchReviewPanelHTML(branchMeta, { isOffline: !state.apiKey }) : ""}</div>

        <!-- Chat Container -->
        <div id="rp-interaction-viewport" style="flex:1 1 0%; min-height:0; display:flex; flex-direction:column; overflow:hidden;">
          <!-- Active chat feed -->
          <div class="dialogue-history" id="rp-chat-history" aria-live="polite" aria-label="模擬面談對話紀錄"></div>
        </div>

        <!-- Input Console (Phase 4 STT + Phase 3 Gemini Native Audio) -->
        <div style="margin-top:16px; display:flex; flex-direction:column; gap:8px;">
          <div class="voice-mode-bar">
            <div class="voice-mode-switcher" role="group" aria-label="語音輸入模式">
              <button type="button" id="rp-voice-mode-webspeech" class="voice-mode-btn ${!isInitialGeminiAudio ? 'active' : ''}" aria-pressed="${!isInitialGeminiAudio}">
                <i class="fa-solid fa-globe" aria-hidden="true"></i> 瀏覽器語音 STT
              </button>
              <button type="button" id="rp-voice-mode-gemini" class="voice-mode-btn ${isInitialGeminiAudio ? 'active' : ''} ${!(state.apiKey && hasMediaRecorder) ? 'locked' : ''}" aria-pressed="${isInitialGeminiAudio}" title="${!(state.apiKey && hasMediaRecorder) ? '需先於「系統設定」配置 Google Gemini API 金鑰方可使用原生音訊' : '切換至 Gemini 原生音訊（捕捉語氣與停頓）'}">
                <i class="fa-solid fa-microphone-lines" aria-hidden="true"></i> Gemini 原生音訊 · 語氣評核
              </button>
            </div>
          </div>

          <div class="voice-input-container">
            <button class="btn-voice-mic" id="rp-voice-mic-btn" title="🎙️ 點擊用語音對話 (廣東話)" aria-label="開始或停止廣東話語音輸入">
              <i class="fa-solid fa-microphone"></i>
            </button>
            <div class="voice-wave-hud" id="rp-voice-wave-hud">
              <canvas id="voice-fft-canvas" width="180" height="30" style="display:none; width:180px; height:30px; border-radius:6px;"></canvas>
              <div class="static-wave-bars" id="rp-static-wave-bars" style="display:flex; gap:3px;">
                <div class="wave-bar"></div>
                <div class="wave-bar"></div>
                <div class="wave-bar"></div>
                <div class="wave-bar"></div>
                <div class="wave-bar"></div>
              </div>
            </div>
            <span id="rp-voice-timer" class="voice-record-timer" hidden>00:00 / 01:00</span>
            <button type="button" id="rp-voice-cancel-btn" class="voice-cancel-btn" hidden aria-label="取消錄音"><i class="fa-solid fa-xmark" aria-hidden="true"></i> 取消</button>
            <span style="font-size:0.75rem; color:var(--text-muted);" id="rp-voice-status-text" role="status" aria-live="polite">點擊麥克風即可直接講話 (Cantonese STT)</span>
          </div>

          <!-- Phase 13: Empathy Sentiment Heuristics HUD -->
          <div id="rp-empathy-hud" style="display:flex; align-items:center; justify-content:space-between; padding:6px 12px; background:var(--nested-bg-dark); border:1px solid var(--card-border); border-radius:6px; font-size:0.75rem; color:var(--text-muted); transition:all 0.3s ease;">
            <div style="display:flex; align-items:center; gap:6px; min-width:0; flex:1;">
              <span id="empathy-hud-indicator-dot" style="width:6px; height:6px; border-radius:50%; background:var(--text-muted); display:inline-block; flex-shrink:0; transition:all 0.3s ease;"></span>
              <span id="empathy-hud-status-text" style="white-space:nowrap; text-overflow:ellipsis; overflow:hidden;">等待輸入共情反映詞（MI OARS / ACT）...</span>
            </div>
            <span style="font-size:0.62rem; color:rgba(255,255,255,0.25); text-transform:uppercase; letter-spacing:0.5px; white-space:nowrap; margin-left:10px;">臨床即時偵測 (Heuristics) - 最終以督導分析為準</span>
          </div>

          <div class="input-console" id="rp-input-console-bar">
            <input type="text" id="rp-text-input" aria-label="輸入輔導員廣東話回應" placeholder="輸入你想對案主說的話... 或點擊上方🎙️說話" />
            <button class="btn btn-primary" id="rp-send-btn" aria-label="送出輔導員回應"><i class="fa-solid fa-paper-plane"></i></button>
          </div>
        </div>

      </div>

      <!-- Right: AI Coach Supervisor & Case Notes -->
      <div class="coach-sidebar">
        
        <!-- Live AI Coach Feedback Box -->
        <div class="glass-card" style="flex:1 1 0%; min-height:0; display:flex; flex-direction:column; gap:10px; overflow-y:auto; padding:16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <div class="supervisor-badge">
                <i class="fa-solid fa-user-tie"></i> AI 臨床督導助教 (Coach)
              </div>
              ${!state.apiKey ? `<span id="rp-coach-demo-badge" style="font-size:0.66rem; font-weight:800; letter-spacing:0.3px; color:var(--accent-amber, #f59e0b); background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.4); padding:2px 7px; border-radius:5px; white-space:nowrap;"><i class="fa-solid fa-clapperboard"></i> 示範劇本</span>` : ""}
            </div>
            <button class="btn btn-primary" id="rp-show-coach-hint-btn" style="padding:4px 8px; font-size:0.7rem; display:flex; align-items:center; gap:4px; height:auto; background:var(--accent-purple);">
              <i class="fa-solid fa-eye-slash"></i> <span id="rp-show-coach-hint-btn-text">隱藏督導建議回應</span>
            </button>
          </div>
          <div id="rp-coach-feedback" role="status" aria-live="polite" style="font-size:0.82rem; color:var(--text-muted); line-height:1.5; background:var(--nested-bg-medium); padding:10px; border-radius:8px; border:1px dashed var(--card-border);">
            尚未有督導分析。開始與案主對話後，督導提示會即時出現在此處，無需點擊。
          </div>
          <section id="rp-vocal-feedback-section" class="vocal-feedback-card" aria-label="語音語氣與同理溫度評核" hidden>
            <div class="vocal-feedback-header">
              <span><i class="fa-solid fa-wave-square" aria-hidden="true"></i> 原音語氣與同理溫度評核（Gemini 原生音訊）</span>
            </div>
            <div id="rp-vocal-feedback-body" class="vocal-feedback-body"></div>
          </section>
          <section id="rp-icf-clues-section" class="icf-clues-tray" aria-label="本輪 ICF 臨床線索">
            <div class="icf-clues-header">
              <span><i class="fa-solid fa-layer-group" aria-hidden="true"></i> 本輪 ICF 線索（點擊一鍵收錄至 ICF 評估表）</span>
            </div>
            <div id="rp-icf-clues-list" class="icf-clues-list"></div>
            <div id="rp-icf-clues-status" role="status" aria-live="polite" class="icf-clues-status"></div>
          </section>
          ${practiceSupportNoticeHTML("margin:0;")}
        </div>

        <!-- Case Notes Workspace -->
        <div class="glass-card" style="flex:1 1 0%; min-height:0; display:flex; flex-direction:column; gap:10px; overflow:hidden; padding:16px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div class="notes-tab-group" role="tablist" aria-label="面談筆記分頁" style="padding:2px; border-radius:6px; position:relative; display:flex; flex-grow:1; max-width:220px;">
              <div class="notes-tab-highlighter" id="rp-notes-tab-highlighter"></div>
              <div class="notes-tab active" role="tab" tabindex="0" data-activate aria-selected="true" id="note-tab-soap" style="font-size:0.72rem; padding:4px 6px; flex:1; text-align:center; position:relative; z-index:2;">SOAP 輔導日誌</div>
              <div class="notes-tab" role="tab" tabindex="0" data-activate aria-selected="false" id="note-tab-icf" style="font-size:0.72rem; padding:4px 6px; flex:1; text-align:center; position:relative; z-index:2;">ICF 臨床評估表</div>
            </div>
            <!-- Milestone 8：草稿的真實狀態。
                 舊版此處是恆亮綠點寫「已安全備份」，並在輸入時播放
                 「同步中... → 已安全備份」的動畫 —— 而草稿只在
                 state.activeSession.notes，從未寫入任何持久層。
                 PRD 明文禁止：「the interface must never claim a draft is
                 saved or backed up when it is not」。
                 刻意**不**改為自動存草稿：PRD OUT OF SCOPE 排除「續接未完成的
                 面談」，本里程碑的職責是把話講真並攔下離開，不是加上該能力。 -->
            <div class="notes-draft-status" id="rp-notes-draft-status" title="面談結束並生成報告後，日誌才會連同逐字紀錄一併寫入本機保險箱。">
              <span class="notes-draft-dot"></span>
              <span class="notes-draft-text">草稿只存在於此分頁 · 面談結束後才寫入保險箱</span>
            </div>
          </div>
          <textarea class="notes-textarea" id="rp-notes-box" placeholder="SOAP 記錄格式：&#10;S (主觀感受)：案主主要申訴與情緒&#10;O (客觀觀察)：面談時的言語與身體反應&#10;A (臨床評估)：使用哪些MI/ACT工具，效果如何&#10;P (未來計劃)：承諾行動細節"></textarea>
        </div>

        <!-- Control Action bar -->
        <div style="display:grid; grid-template-columns: 1.2fr 1fr; gap:10px;">
          <button class="btn btn-cyan" id="rp-end-session-btn"><i class="fa-solid fa-flag-checkered"></i> 結束會話 & 報告</button>
          <button class="btn btn-danger" id="rp-abort-btn">放棄返回</button>
        </div>

      </div>

      <!-- Phase 6 & 13: Clinical SOAP Assistant & Prompt Intervention Drawer -->
      <div class="soap-assistant-drawer" id="rp-soap-drawer">
        <button class="soap-drawer-toggle" id="rp-soap-drawer-toggle" title="打開/收合 AI 臨床助理">
          <i class="fa-solid fa-brain"></i>
          <span>AI 督導</span>
        </button>
        <div class="soap-drawer-content" style="display:flex; flex-direction:column; overflow:hidden; height:100%;">
          
          <!-- Tab headers inside drawer -->
          <div class="notes-tab-group" role="tablist" aria-label="AI 督導抽屜分頁" style="padding:2px; border-radius:6px; display:flex; margin-bottom:14px; flex-shrink:0;">
            <div class="notes-tab active" role="tab" tabindex="0" data-activate aria-selected="true" id="rp-drawer-tab-soap" style="font-size:0.72rem; padding:6px; flex:1; text-align:center; cursor:pointer;">SOAP 助寫</div>
            <div class="notes-tab" role="tab" tabindex="0" data-activate aria-selected="false" id="rp-drawer-tab-interact" style="font-size:0.72rem; padding:6px; flex:1; text-align:center; cursor:pointer;">督導對弈</div>
          </div>

          <!-- Content Scroll Area -->
            <!-- Tab 1: SOAP Suggestions -->
            <div id="rp-drawer-content-soap" style="display:flex; flex-direction:column; gap:10px;">
              <h4 class="soap-drawer-title"><i class="fa-solid fa-robot"></i> AI SOAP 建議助手</h4>
              <p class="soap-drawer-desc">依據當前模擬會話的上下文，為您實時起草 S-O-A-P 四大範疇的臨床督導記錄建議。</p>
              
              <div class="soap-drawer-results">
                <div class="soap-result-box">
                  <h5>S (主觀感受)</h5>
                  <div class="soap-text-suggestion" id="soap-suggest-s">等待起草...</div>
                </div>
                <div class="soap-result-box">
                  <h5>O (客觀觀察)</h5>
                  <div class="soap-text-suggestion" id="soap-suggest-o">等待起草...</div>
                </div>
                <div class="soap-result-box">
                  <h5>A (臨床評估)</h5>
                  <div class="soap-text-suggestion" id="soap-suggest-a">等待起草...</div>
                </div>
                <div class="soap-result-box">
                  <h5>P (未來計劃)</h5>
                  <div class="soap-text-suggestion" id="soap-suggest-p">等待起草...</div>
                </div>
              </div>
              
              <div style="margin-top:14px; display:flex; flex-direction:column; gap:10px;">
                <button class="btn btn-purple" id="rp-soap-generate-btn" style="width:100%;">
                  <i class="fa-solid fa-wand-magic-sparkles"></i> AI 輔助分析面談
                </button>
                <button class="btn btn-cyan" id="rp-soap-adopt-btn" style="width:100%; display:none;">
                  <i class="fa-solid fa-file-import"></i> 一鍵採納至日誌
                </button>
              </div>
            </div>

            <!-- Tab 2: Prompt Intervention Panel -->
            <div id="rp-drawer-content-interact" style="display:none; flex-direction:column; gap:12px;">
              <h4 class="soap-drawer-title"><i class="fa-solid fa-gamepad"></i> 臨床督導對弈艙</h4>
              <p class="soap-drawer-desc">向模擬艙中注入「即時心理干預指令」，案主在下一句廣東話對白中將產生無縫且極具張力的臨床情緒轉折。</p>
              
              <div style="display:flex; flex-direction:column; gap:6px;">
                <label style="font-size:0.7rem; font-weight:800; color:var(--text-muted); text-transform:uppercase;">快捷干預情境 (Quick Presets)</label>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
                  <button class="btn btn-intervention" data-intervention="突發極度抗拒及焦慮，對輔導感到憤怒與強烈質疑" style="font-size:0.7rem; padding:6px 4px; justify-content:center; background:rgba(239,68,68,0.08); border:1px solid rgba(239,68,68,0.25); color:#ef4444; border-radius:6px; cursor:pointer; font-weight:700;">⚠️ 突發抗拒</button>
                  <button class="btn btn-intervention" data-intervention="痛心流淚，流露出對家人的深切愧疚與照顧家庭的價值熱望" style="font-size:0.7rem; padding:6px 4px; justify-content:center; background:rgba(6,182,212,0.08); border:1px solid rgba(6,182,212,0.25); color:var(--accent-cyan); border-radius:6px; cursor:pointer; font-weight:700;">🎯 價值澄清</button>
                  <button class="btn btn-intervention" data-intervention="陷入嚴重的『自我廢人化』與認知融合中，抗拒且極度消極" style="font-size:0.7rem; padding:6px 4px; justify-content:center; background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.25); color:var(--accent-amber); border-radius:6px; cursor:pointer; font-weight:700;">🔥 認知融合</button>
                  <button class="btn btn-intervention" data-intervention="被輔導員打動，防線稍微放鬆，流露出一絲妥協與微弱的改變希望" style="font-size:0.7rem; padding:6px 4px; justify-content:center; background:rgba(16,185,129,0.08); border:1px solid rgba(16,185,129,0.25); color:var(--accent-green); border-radius:6px; cursor:pointer; font-weight:700;">🤝 敞開心扉</button>
                </div>
              </div>
              
              <div style="display:flex; flex-direction:column; gap:6px; margin-top:4px;">
                <label style="font-size:0.7rem; font-weight:800; color:var(--text-muted); text-transform:uppercase;">自定義干預指令 (Custom Directing)</label>
                <textarea id="rp-intervention-input" style="background:var(--nested-bg-darkest); border:1px solid var(--card-border); color:var(--text-bright); border-radius:6px; padding:8px; font-size:0.75rem; height:65px; resize:none; font-family:inherit; outline:none; transition:border-color 0.2s;" placeholder="輸入你想命令案主表現出的具體情緒狀態或心理防衛反應..."></textarea>
                <button class="btn btn-primary" id="rp-intervention-send-btn" style="margin-top:4px; font-size:0.75rem; padding:6px 12px; justify-content:center; background:linear-gradient(135deg, var(--accent-purple) 0%, #5b21b6 100%); width:100%;">
                  <i class="fa-solid fa-bolt"></i> 注入臨床干預指令
                </button>
              </div>
              
              <div style="margin-top:6px; display:flex; flex-direction:column; gap:4px;">
                <label style="font-size:0.7rem; font-weight:800; color:var(--text-muted); text-transform:uppercase;">已注入干預記錄 (Active Logs)</label>
                <div id="rp-intervention-logs" style="background:var(--nested-bg-dark); border:1px solid var(--card-border); border-radius:6px; padding:8px; min-height:75px; max-height:100px; overflow-y:auto; font-size:0.7rem; font-family:'Courier New', monospace; color:var(--accent-cyan); display:flex; flex-direction:column; gap:4px;">
                  <span style="color:var(--text-muted);">[系統] 目前為預設模擬環境。</span>
                </div>
              </div>
            </div>

          </div>
          
        </div>
      </div>

    </div>
  `;

  // Mount Initial Chat Bubbles (or replay branch context without auto-TTS)
  const textInput = document.getElementById("rp-text-input");
  if (branchMeta) {
    renderChatBubble("ai", selectedCase.initial_dialogue, { scripted: !state.apiKey, contextOnly: true });
    priorHistory.forEach((entry) => {
      renderChatBubble(
        entry.role === "user" ? "user" : "ai",
        entry.text,
        {
          scripted: !!entry.scripted,
          contextOnly: true,
          audioDurationSec: entry.audioDurationSec
        }
      );
    });
    const chatFeed = document.getElementById("rp-chat-history");
    if (chatFeed) {
      const divider = document.createElement("div");
      divider.id = "rp-branch-divider";
      divider.className = "branch-point-divider";
      divider.innerHTML = `<span><i class="fa-solid fa-code-branch" aria-hidden="true"></i> 分支起點：以下從第 ${branchMeta.branchTurnNumber} 回合重新作答</span>`;
      chatFeed.appendChild(divider);
      chatFeed.scrollTop = chatFeed.scrollHeight;
    }

    const riskMount = document.getElementById("rp-risk-escalation-mount");
    if (riskMount && !riskMount.innerHTML.trim()) {
      for (const entry of priorHistory) {
        const detected = detectRiskInText(entry.text);
        if (detected) {
          riskMount.innerHTML = renderRiskEscalationPanelHTML(detected);
          break;
        }
      }
    }

    const lastModelContext = [...priorHistory].reverse().find((h) => h && h.role !== "user");
    const coachFeedback = document.getElementById("rp-coach-feedback");
    if (coachFeedback && lastModelContext && lastModelContext.coachHint) {
      coachFeedback.innerHTML = escHtml(lastModelContext.coachHint).replace(/\n/g, "<br>");
      coachFeedback.style.color = "var(--text-main)";
    }
    const clueSeedText = lastModelContext ? lastModelContext.text : selectedCase.initial_dialogue;
    renderLiveIcfClues(extractOfflineIcfClues(selectedCase, clueSeedText, priorHistory.filter((h) => h && h.role === "user").length));

    const prefillBtn = document.getElementById("rp-branch-prefill-btn");
    if (prefillBtn && textInput) {
      prefillBtn.addEventListener("click", () => {
        AudioSynth.playClick();
        textInput.value = branchMeta.originalUserText || "";
        textInput.focus();
      });
    }
  } else {
    // 離線模式下開場白同屬預設劇本內容，須一併標示；線上模式它是個案檔案本身
    // 的開場設定，其後回合才是即時生成，故不標示。
    const initBubble = renderChatBubble("ai", selectedCase.initial_dialogue, { scripted: !state.apiKey });
    speakCantonese(selectedCase.initial_dialogue, initBubble);
    renderLiveIcfClues(extractOfflineIcfClues(selectedCase, selectedCase.initial_dialogue, 0));
  }

  // Auto focus input console for rapid dictation or typing
  if (textInput) {
    setTimeout(() => textInput.focus(), 100);
  }

  // Attach SOAP/ICF notes toggling
  const noteSoap = document.getElementById("note-tab-soap");
  const noteIcf = document.getElementById("note-tab-icf");
  const notesBox = document.getElementById("rp-notes-box");

  noteSoap.addEventListener("click", () => {
    if (noteSoap.classList.contains("active")) return; // Prevent silent data corruption
    state.activeSession.notes.icf = notesBox.value; // save current
    noteSoap.classList.add("active");
    noteIcf.classList.remove("active");
    notesBox.value = state.activeSession.notes.soap;
    notesBox.placeholder = `SOAP 記錄格式：\nS (主觀感受)：案主主要申訴與情緒\nO (客觀觀察)：面談時的言語與身體反應\nA (臨床評估)：使用哪些MI/ACT工具，效果如何\nP (未來計劃)：承諾行動細節`;
    
    const highlighter = document.getElementById("rp-notes-tab-highlighter");
    if (highlighter) highlighter.style.transform = "translateX(0%)";
  });

  noteIcf.addEventListener("click", () => {
    if (noteIcf.classList.contains("active")) return; // Prevent silent data corruption
    state.activeSession.notes.soap = notesBox.value; // save current
    noteSoap.classList.remove("active");
    noteIcf.classList.add("active");
    notesBox.value = state.activeSession.notes.icf;
    notesBox.placeholder = `ICF 復康記錄：\n1. 身體功能受損：\n2. 活動局限限制：\n3. 社會參與障礙：\n4. 環境促進或阻礙：\n5. 個人因素引導：`;
    
    const highlighter = document.getElementById("rp-notes-tab-highlighter");
    if (highlighter) highlighter.style.transform = "translateX(100%)";
  });

  // Milestone 8：輸入仍然同步進 state.activeSession.notes（那是真的），
  // 但不再播放任何暗示「已儲存」的動畫或字樣 —— 整個假的儲存狀態機已刪除。
  // 狀態列是一句恆常為真的陳述，不隨輸入變化，因此這裡不需要任何 UI 更新。
  notesBox.addEventListener("input", () => {
    if (noteSoap.classList.contains("active")) {
      state.activeSession.notes.soap = notesBox.value;
    } else {
      state.activeSession.notes.icf = notesBox.value;
    }
  });

  // Send Actions (Text Mode)
  const sendBtn = document.getElementById("rp-send-btn");

  if (sendBtn && textInput) {
    sendBtn.addEventListener("click", () => handleTextSubmit(textInput));
    textInput.addEventListener("keydown", (e) => {
      // 避免中文輸入法（速成／倉頡／粵拼）選字按 Enter 時誤送半句話
      if (e.key === "Enter" && !e.isComposing) handleTextSubmit(textInput);
    });
  }

  // Attach Show Coach Hint Event
  const hintBtn = document.getElementById("rp-show-coach-hint-btn");
  if (hintBtn) {
    hintBtn.addEventListener("click", () => {
      AudioSynth.playClick();
      const fb = document.getElementById("rp-coach-feedback");
      if (!fb) return;
      setCoachPanelVisible(fb.style.display === "none");
    });
  }

  // Speech Output Toggle (Phase 7)
  const speechToggleBtn = document.getElementById("rp-speech-toggle-btn");
  if (speechToggleBtn) {
    speechToggleBtn.addEventListener("click", () => {
      state.isSpeechMuted = !state.isSpeechMuted;
      safeWriteStorage("rehab_speech_muted", state.isSpeechMuted);
      
      if (state.isSpeechMuted) {
        speechToggleBtn.classList.add("muted");
        speechToggleBtn.title = "點擊開啟案主自動語音朗讀";
        speechToggleBtn.innerHTML = `<i class="fa-solid fa-volume-xmark"></i> <span>語音輸出已靜音</span>`;
        window.speechSynthesis.cancel();
      } else {
        speechToggleBtn.classList.remove("muted");
        speechToggleBtn.title = "點擊靜音案主自動語音朗讀";
        speechToggleBtn.innerHTML = `<i class="fa-solid fa-volume-high"></i> <span>語音輸出已開啟</span>`;
      }
    });
  }

  // Initialize Speech Recognition STT & Gemini Native Audio (Phase 4 + Phase 3)
  initVoiceRecognition(textInput, {
    onAudioTurnReady: (audioPayload) => submitAudioMessageToAI(audioPayload)
  });

  // Chrome Cantonese STT one-click fix banner handler
  const chromeFixBtn = document.getElementById("rp-chrome-fix-btn");
  if (chromeFixBtn) {
    chromeFixBtn.addEventListener("click", () => {
      state.recognitionLang = "yue-Hant-HK";
      safeWriteStorage("rehab_recognition_lang", "yue-Hant-HK");
      // Refresh the recognition lang on the live instance
      if (state.recognition) {
        state.recognition.lang = "yue-Hant-HK";
      }
      // Update banner to success state
      const banner = document.getElementById("rp-chrome-stt-banner");
      if (banner) {
        banner.style.background = "rgba(6,182,212,0.08)";
        banner.style.borderColor = "rgba(6,182,212,0.25)";
        banner.style.color = "var(--accent-cyan)";
        banner.innerHTML = `
          <i class="fa-solid fa-circle-check" style="flex-shrink:0;"></i>
          <span>已切換至 <code style="background:var(--nested-bg-medium); padding:1px 4px; border-radius:3px; font-size:0.72rem;">yue-Hant-HK</code> 廣東話專用模式！下次錄音即生效。</span>
        `;
      }
      AudioSynth.playSuccess();
    });
  }

  // Initialize SOAP Drawer (Phase 6)
  initSoapAssistantDrawer();

  // End Session Action
  document.getElementById("rp-end-session-btn").addEventListener("click", () => endRoleplaySession());
  document.getElementById("rp-abort-btn").addEventListener("click", () => {
    if (confirm("確定放棄本次模擬對話嗎？逐字對話與 SOAP／ICF 草稿將不會保存，且無法復原。")) {
      // Milestone 8：已在此確認過，不得再被守衛問第二次；
      // 同時清掉記憶體副本，否則之後每次導覽都會再問一次同一場已放棄的面談。
      discardActiveInterview();
      switchView("arena", { skipUnsavedGuard: true });
    }
  });
}



export function renderChatBubble(sender, text, opts = {}) {
  const chatFeed = document.getElementById("rp-chat-history");
  if (!chatFeed) return null;

  const bubble = document.createElement("div");
  bubble.className = `chat-bubble bubble-${sender}${opts.scripted ? " bubble-scripted" : ""}${opts.contextOnly ? " bubble-branch-context" : ""}`;
  
  const meta = document.createElement("div");
  meta.className = "bubble-meta";
  meta.textContent = sender === "user" ? "輔導員 (You)" : `案主 ${state.activeCase.name}`;

  if (opts.contextOnly) {
    const ctxTag = document.createElement("span");
    ctxTag.className = "bubble-context-tag";
    ctxTag.textContent = "歷史脈絡";
    meta.appendChild(ctxTag);
  }

  // M6：離線示範的每一則對白都必須看得出是劇本，不可與真實 AI 回應混淆。
  if (opts.scripted) {
    const tag = document.createElement("span");
    tag.className = "bubble-scripted-tag";
    tag.innerHTML = `<i class="fa-solid fa-clapperboard"></i> 示範劇本`;
    meta.appendChild(tag);
  }

  if (sender === "user" && Number.isFinite(opts.audioDurationSec) && opts.audioDurationSec > 0) {
    const audioTag = document.createElement("span");
    audioTag.className = "bubble-audio-tag";
    audioTag.innerHTML = `<i class="fa-solid fa-microphone-lines" aria-hidden="true"></i> 原音 ${escHtml(formatAudioDuration(opts.audioDurationSec * 1000))}`;
    meta.appendChild(audioTag);
  }

  if (sender === "ai") {
    const replayBtn = document.createElement("button");
    replayBtn.className = "bubble-replay-btn";
    replayBtn.title = "重播廣東話語音";
    replayBtn.innerHTML = `<i class="fa-solid fa-volume-high"></i>`;
    replayBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      speakCantonese(text, bubble, true);
    });
    meta.appendChild(replayBtn);
  }

  const txt = document.createElement("div");
  txt.className = "bubble-text";
  txt.textContent = text;

  bubble.appendChild(meta);
  bubble.appendChild(txt);
  chatFeed.appendChild(bubble);

  // Scroll to bottom
  chatFeed.scrollTop = chatFeed.scrollHeight;
  return bubble;
}

function beginTypingFeedback() {
  const chatFeed = document.getElementById("rp-chat-history");
  const activeAvatar = document.getElementById("rp-active-avatar");
  if (activeAvatar) activeAvatar.classList.add("avatar-pulsing-glow");
  let typingEl = null;
  if (chatFeed) {
    typingEl = document.createElement("div");
    typingEl.className = "chat-bubble bubble-ai";
    typingEl.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> 案主正低頭思考回應...`;
    chatFeed.appendChild(typingEl);
    chatFeed.scrollTop = chatFeed.scrollHeight;
  }
  return { chatFeed, activeAvatar, typingEl };
}

function endTypingFeedback(typingEl, activeAvatar) {
  if (typingEl) typingEl.remove();
  if (activeAvatar) activeAvatar.classList.remove("avatar-pulsing-glow");
}

function renderTurnSuccessOutputs({ reply, coachHint, icfClues, userText, vocalFeedback = null, scripted = false }) {
  const riskMount = document.getElementById("rp-risk-escalation-mount");
  if (riskMount && !riskMount.innerHTML.trim()) {
    const detected = detectRiskInText(reply) || detectRiskInText(userText);
    if (detected) {
      riskMount.innerHTML = renderRiskEscalationPanelHTML(detected);
    }
  }

  const coachFeedback = document.getElementById("rp-coach-feedback");
  if (coachFeedback) {
    coachFeedback.innerHTML = escHtml(coachHint).replace(/\n/g, "<br>");
    coachFeedback.style.color = "var(--text-main)";
    setCoachPanelVisible(true);
  }

  const vocalSection = document.getElementById("rp-vocal-feedback-section");
  const vocalBody = document.getElementById("rp-vocal-feedback-body");
  if (vocalSection && vocalBody) {
    const vocalMarkup = vocalFeedback ? renderVocalFeedbackCardHTML(vocalFeedback) : "";
    if (vocalMarkup) {
      vocalBody.innerHTML = vocalMarkup;
      vocalSection.hidden = false;
    } else {
      vocalBody.innerHTML = "";
      vocalSection.hidden = true;
    }
  }

  renderLiveIcfClues(icfClues);

  // Phase 3 Item 4: 若處於分支重試首輪，更新前／後雙欄對比卡並持久化結果
  const s = state.activeSession;
  if (s && s.branchMeta && !s.branchMeta.retriedUserText) {
    const cmp = buildBranchComparison(s.branchMeta, s.history);
    if (cmp && cmp.status === "ready" && cmp.retried) {
      s.branchMeta = sanitizeBranchMeta({
        ...s.branchMeta,
        retriedUserText: cmp.retried.userText,
        retriedClientReply: cmp.retried.clientReply
      }) || s.branchMeta;
      const panel = document.getElementById("rp-branch-panel");
      if (panel) panel.innerHTML = renderBranchComparisonHTML(cmp);
    }
  }
}

function setTurnSubmitDisabled(disabled) {
  const sendBtn = document.getElementById("rp-send-btn");
  const micBtn = document.getElementById("rp-voice-mic-btn");
  if (sendBtn) sendBtn.disabled = disabled;
  if (micBtn) micBtn.disabled = disabled;
}

export async function handleTextSubmit(inputEl) {
  if (state.isSubmitting) return;
  const text = inputEl.value.trim();
  if (!text) return;
  
  inputEl.value = "";
  await submitMessageToAI(text);
}

export async function submitMessageToAI(text) {
  if (state.isSubmitting || !state.activeSession) return;
  state.isSubmitting = true;
  const sessionRef = state.activeSession;
  setTurnSubmitDisabled(true);

  const turnController = new AbortController();
  state.activeTurnAbortController = turnController;

  // 1. Render user speech bubble
  renderChatBubble("user", text);

  // Add to session history
  sessionRef.history.push({ role: "user", text: text });

  // 注入已產生的即時干預指令 (Phase 13 督導對弈)
  // D15：先保留副本。清空發生在 API 呼叫之前，若該回合失敗而不還原，
  // 同工的干預指令會在重試時靜默消失（M5 引入的回歸）。
  const queuedModifiers = (sessionRef.promptModifiers || []).slice();
  let apiUserText = text;
  if (sessionRef.promptModifiers && sessionRef.promptModifiers.length > 0) {
    const modifiersText = sessionRef.promptModifiers.join("\n");
    apiUserText = `${text}\n\n${modifiersText}`;
    
    // 將干預指令安全寫入會話歷史，讓導出的報告能保留完整的督導干預審計軌跡，但 UI 仍只呈現乾淨的對話
    const lastHistoryItem = sessionRef.history[sessionRef.history.length - 1];
    if (lastHistoryItem) {
      lastHistoryItem.text = apiUserText;
    }
    
    sessionRef.promptModifiers = [];
  }

  // 2. Render typing indicator
  const { chatFeed, activeAvatar, typingEl } = beginTypingFeedback();

  try {
    // 3. Call Gemini / Mock reply
    // Prepare conversation history context for API (excluding the latest user turn)
    const historyContext = sessionRef.history.slice(0, -1);
    const { reply, coachHint, scripted, icfClues } = await generateClientReply(
      state.apiKey,
      state.selectedModel,
      state.activeCase,
      historyContext,
      apiUserText,
      turnController.signal
    );

    // 若同工在等待回應期間已放棄或離開面談，靜默中止，絕不污染狀態或於他頁播放語音
    if (state.activeSession !== sessionRef) return;

    endTypingFeedback(typingEl, activeAvatar);

    // 4. Add reply to history & render bubble
    const modelEntry = { role: "model", text: reply, coachHint: coachHint };
    if (scripted) modelEntry.scripted = true;
    sessionRef.history.push(modelEntry);
    const bubbleEl = renderChatBubble("ai", reply, { scripted: !!scripted });

    // 5. Trigger Cantonese TTS Synthesis
    speakCantonese(reply, bubbleEl);

    // 6. Risk escalation, supervisor feedback, hide stale vocal card & live ICF clues
    renderTurnSuccessOutputs({ reply, coachHint, icfClues, userText: text, vocalFeedback: null, scripted: !!scripted });

  } catch (error) {
    endTypingFeedback(typingEl, activeAvatar);

    // 使用者切換視圖主動中止請求時靜默結束，不彈出錯誤警告
    if ((error && error.name === "AbortError") || state.activeSession !== sessionRef) {
      return;
    }

    // 失敗回合乾淨回滾：移除這一筆未配對的 user 記錄與其氣泡，
    // 否則它會污染下一回合送出的對話歷史，並使離線模式的 step 計算錯位。
    // 原文回填輸入框讓同工可直接重試，不必重打。
    const lastEntry = sessionRef.history[sessionRef.history.length - 1];
    if (lastEntry && lastEntry.role === "user") {
      sessionRef.history.pop();
    }
    const lastBubble = chatFeed ? chatFeed.lastElementChild : null;
    if (lastBubble && lastBubble.classList.contains("bubble-user")) {
      lastBubble.remove();
    }
    const inputEl = document.getElementById("rp-text-input");
    if (inputEl && !inputEl.value.trim()) {
      inputEl.value = text;
    }

    // D15：把干預指令放回佇列，讓重試仍然帶著同工原本注入的臨床指令。
    if (queuedModifiers.length > 0) {
      sessionRef.promptModifiers = queuedModifiers.concat(sessionRef.promptModifiers || []);
    }

    const isDemoBoundary = error.code === "OFFLINE_NO_SCRIPT" || error.code === "OFFLINE_SCRIPT_EXHAUSTED";

    const coachFeedback = document.getElementById("rp-coach-feedback");
    if (coachFeedback) {
      if (isDemoBoundary) {
        coachFeedback.textContent = "示範劇本到此為止，本回合沒有督導分析。於「系統設定」配置 API 金鑰後即可繼續真實 AI 對話。";
      } else {
        coachFeedback.textContent = "本回合未取得督導分析（請求失敗）。你的發言已放回輸入框，可直接重試。";
      }
      coachFeedback.style.color = "var(--text-muted)";
      setCoachPanelVisible(true);
    }

    alert(isDemoBoundary ? error.message : `對話生成失敗：${error.message}`);
  } finally {
    if (state.activeTurnAbortController === turnController) {
      state.activeTurnAbortController = null;
    }
    state.isSubmitting = false;
    setTurnSubmitDisabled(false);
  }
}

/**
 * Phase 3: 以 MediaRecorder 錄製之廣東話原音直接送交 Gemini 單次往返，
 * 同時取得逐字稿、聲學語氣評核、案主回應、督導提示與 ICF 線索。
 * 原始音訊僅存在記憶體中供該次請求使用，絕不存入 IndexedDB 或 localStorage。
 */
export async function submitAudioMessageToAI({ base64, mimeType, durationMs }) {
  if (state.isSubmitting || !state.activeSession) return;
  state.isSubmitting = true;
  const sessionRef = state.activeSession;
  setTurnSubmitDisabled(true);

  const turnController = new AbortController();
  state.activeTurnAbortController = turnController;

  const durationSec = Math.max(1, Math.round((durationMs || 0) / 1000));
  const placeholderBubble = renderChatBubble(
    "user",
    `🎙️ 廣東話原音（${formatAudioDuration(durationMs)}）· 正在進行原生音訊理解與語氣評核…`,
    { audioDurationSec: durationSec }
  );

  const queuedModifiers = (sessionRef.promptModifiers || []).slice();
  const modifiersText = queuedModifiers.length > 0 ? queuedModifiers.join("\n") : "";
  if (queuedModifiers.length > 0) {
    sessionRef.promptModifiers = [];
  }

  const historyContext = sessionRef.history.slice();
  const { activeAvatar, typingEl } = beginTypingFeedback();

  try {
    const { transcript, vocalFeedback, reply, coachHint, icfClues } = await generateClientReplyFromAudio(
      state.apiKey,
      state.selectedModel,
      state.activeCase,
      historyContext,
      { base64, mimeType, modifiersText },
      turnController.signal
    );

    if (state.activeSession !== sessionRef) return;

    endTypingFeedback(typingEl, activeAvatar);

    // 補回轉錄逐字稿到原音氣泡
    if (placeholderBubble) {
      const txtEl = placeholderBubble.querySelector(".bubble-text");
      if (txtEl) txtEl.textContent = transcript;
    }

    // 寫入持久結構（只存轉錄與評核結構，絕不存 base64 原始音訊）
    const persistedUserText = modifiersText ? `${transcript}\n\n${modifiersText}` : transcript;
    sessionRef.history.push({
      role: "user",
      text: persistedUserText,
      inputMode: "audio",
      audioDurationSec: durationSec
    });

    const modelEntry = { role: "model", text: reply, coachHint };
    if (vocalFeedback) modelEntry.vocalFeedback = vocalFeedback;
    sessionRef.history.push(modelEntry);

    const aiBubbleEl = renderChatBubble("ai", reply);
    speakCantonese(reply, aiBubbleEl);

    renderTurnSuccessOutputs({ reply, coachHint, icfClues, userText: transcript, vocalFeedback });
  } catch (error) {
    endTypingFeedback(typingEl, activeAvatar);

    if ((error && error.name === "AbortError") || state.activeSession !== sessionRef) {
      return;
    }

    if (placeholderBubble && placeholderBubble.parentElement) {
      placeholderBubble.remove();
    }

    if (queuedModifiers.length > 0) {
      sessionRef.promptModifiers = queuedModifiers.concat(sessionRef.promptModifiers || []);
    }

    const coachFeedback = document.getElementById("rp-coach-feedback");
    if (coachFeedback) {
      coachFeedback.textContent = "本回合原生音訊理解未完成，系統未寫入任何逐字稿或評核紀錄。你可以重新錄音或改以文字輸入。";
      coachFeedback.style.color = "var(--text-muted)";
      setCoachPanelVisible(true);
    }

    alert(`原音多模態分析失敗：${error.message}`);
  } finally {
    if (state.activeTurnAbortController === turnController) {
      state.activeTurnAbortController = null;
    }
    state.isSubmitting = false;
    setTurnSubmitDisabled(false);
  }
}

/**
 * 督導提示面板顯示狀態的單一控制點：面板與切換按鈕的圖示／文字永遠一致。
 */
export function setCoachPanelVisible(visible) {
  const fb = document.getElementById("rp-coach-feedback");
  const btn = document.getElementById("rp-show-coach-hint-btn");
  if (fb) fb.style.display = visible ? "block" : "none";
  if (!btn) return;
  const icon = btn.querySelector("i");
  const text = document.getElementById("rp-show-coach-hint-btn-text");
  if (icon) icon.className = visible ? "fa-solid fa-eye-slash" : "fa-solid fa-eye";
  if (text) {
    text.textContent = visible
      ? ("隱藏督導建議回應")
      : ("顯示督導建議回應");
  }
}

/* ==========================================================================
   Voice Engine (SpeechSynthesis in Cantonese)
   ========================================================================== */

let evaluatingOverlayPrevPosition = null;

export function showEvaluatingOverlay(mount) {
  hideEvaluatingOverlay();
  if (!mount) return;
  // 覆蓋層以 absolute 定位在 mount 之內，故 mount 需為定位參考點。
  // D36：記住進入前的 inline 值，離開時原樣還原（此前永久留下 position:relative）。
  if (getComputedStyle(mount).position === "static") {
    evaluatingOverlayPrevPosition = mount.style.position;
    mount.style.position = "relative";
  }
  const overlay = document.createElement("div");
  overlay.id = "rp-evaluating-overlay";
  overlay.className = "evaluating-overlay";
  overlay.innerHTML = `
    <div class="evaluating-overlay-card">
      <i class="fa-solid fa-spinner fa-spin evaluating-overlay-spinner"></i>
      <h3 class="evaluating-overlay-title">正在評估你的輔導技巧…</h3>
      <p class="evaluating-overlay-body">
        AI 臨床督導正在分析你的會話歷史紀錄，評估同理心反映、OARS 技巧、ACT 價值澄清引導，
        並為你生成一份能力評估雷達圖，這大概需要 5-8 秒…
      </p>
      <p class="evaluating-overlay-note">
        <i class="fa-solid fa-shield-halved"></i>
        面談內容仍在畫面上。即使評估失敗，逐字紀錄與日誌都不會遺失。
      </p>
    </div>
  `;
  mount.appendChild(overlay);
}

export function hideEvaluatingOverlay() {
  const overlay = document.getElementById("rp-evaluating-overlay");
  if (!overlay) return;
  const mount = overlay.parentElement;
  overlay.remove();
  if (mount && evaluatingOverlayPrevPosition !== null) {
    mount.style.position = evaluatingOverlayPrevPosition;
    evaluatingOverlayPrevPosition = null;
  }
}

export async function endRoleplaySession() {
  const baseTurnCount = (state.activeSession.branchMeta && Number.isFinite(state.activeSession.branchMeta.branchUserIndex))
    ? state.activeSession.branchMeta.branchUserIndex
    : 0;
  if (state.activeSession.history.length <= baseTurnCount) {
    alert(baseTurnCount > 0 ? "尚未於分支起點送出任何新回應，無法結束會話。" : "尚未開始對話，無法結束會話。");
    return;
  }

  if (!confirm("確定要結束本次模擬輔導，並生成督導評估報告嗎？")) {
    return;
  }

  stopRecording();

  const mount = document.getElementById("content-view-mount");

  // ⚠️ Milestone 8：這裡**不可以**覆寫 mount。舊版以 mount.innerHTML 換掉整個
  //    面談房間，於是評估一旦失敗就無路可退 —— 房間 DOM 沒了，而重新呼叫
  //    startRoleplaySession() 會重建 state.activeSession，把整場面談抹掉。
  //    當時的程式因此只能 switchView("arena")，等於由程式自己丟棄同工的面談。
  //    改為疊一層覆蓋層：失敗時移除覆蓋層，房間與逐字紀錄原封不動。
  showEvaluatingOverlay(mount);

  // 離線示範模式沒有 AI，因此沒有臨床評估 —— 但逐字紀錄與 SOAP／ICF 日誌是同工
  // 的真實工作產物，不能因為缺少評分就整場丟棄。故此處只在「有金鑰卻失敗」時中止。
  let report = null;
  try {
    report = await generateSessionReport(state.apiKey, state.selectedModel, state.activeCase, state.activeSession.history);
  } catch (error) {
    if (error.code !== "OFFLINE_NO_EVALUATION") {
      hideEvaluatingOverlay();
      AudioSynth.playError();
      // 留在房間裡。同工可以再按一次「結束會話」重試，或按「放棄返回」
      // （該鈕會確認）。逐字對話、SOAP、ICF、干預佇列全部保持原狀。
      alert(`評估報告生成失敗：${error.message}\n\n本次面談仍保留在畫面上，未有任何內容遺失。你可以再試一次「結束會話」，或先匯出逐字紀錄。`);
      return;
    }
    // 離線：report 維持 null，往下照常保存面談本身。
  }

  try {
    state.activeSession.report = report;
    
    // D7：完成場次與已完成個案 id 不再另存一份 —— sessions object store 是唯一
    // 權威來源，統計一律由 computeCounselorRecord() 從它推導。

    // Save completed session to local history portfolio (Phase 5)
    const cleanBranchMeta = state.activeSession.branchMeta ? sanitizeBranchMeta(state.activeSession.branchMeta) : null;
    const completedSession = {
      id: "session_" + Date.now(),
      date: new Date().toLocaleString("zh-HK"),
      caseId: state.activeCase.id,
      caseName: state.activeCase.name,
      caseAvatar: state.activeCase.avatar || "👤",
      caseDiagnostic: state.activeCase.health_condition || state.activeCase.diagnostic || "",
      history: JSON.parse(JSON.stringify(state.activeSession.history)),
      notes: JSON.parse(JSON.stringify(state.activeSession.notes)),
      report: report,
      ...(cleanBranchMeta ? { branchMeta: cleanBranchMeta } : {})
    };
    
    // ADR-0005：寫入 IndexedDB 保險箱並同步更新記憶體副本。
    const persisted = await persistCompletedSession(completedSession);
    // 寫入失敗時記住這一筆，好讓警示卡的「重試寫入」不必重跑 AI 評估
    // （那會再消耗一次金鑰額度，而評估其實已經成功了）。
    pendingVaultWrite = persisted.ok ? null : completedSession;

    // 入庫**成功之後**才標記。這是 hasUnsavedInterview() 的關鍵條件 ——
    // 在此之前離開就是真的失去，之後離開則已有持久副本。
    // 只存在於記憶體，不進入 completedSession，因此不寫入任何 object store。
    //
    // ⚠️ 寫入失敗時刻意**不設** vaultedAt：那場面談確實還沒有持久副本，
    //    守衛必須繼續保護它，讓同工有機會匯出或重試。
    if (persisted.ok) {
      state.activeSession.vaultedAt = new Date().toISOString();
    }
    hideEvaluatingOverlay();

    if (persisted.ok) {
      AudioSynth.playSuccess();
    } else {
      AudioSynth.playError();
    }

    // Trigger Achievements Check（條件由 evaluateAchievement() 依保險箱紀錄判定）
    const recordAfterSession = computeCounselorRecord(state.historySessions);
    checkAndUnlockAchievements("first_session");
    checkAndUnlockAchievements("empathy_master");
    if (recordAfterSession.distinctCaseIds.size >= 3) {
      checkAndUnlockAchievements("combat_specialist");
    }

    renderSessionReport(mount, report, persisted);
  } catch (error) {
    hideEvaluatingOverlay();
    AudioSynth.playError();
    alert(`評估報告生成失敗：${error.message}`);
    // Milestone 8：不豁免守衛 —— 若面談尚未入庫，離開前必須先問過同工。
    switchView("arena");
  }
}

/**
 * 寫入保險箱失敗時的警示卡。
 *
 * PRD：「the interface must never claim a draft is saved or backed up when it is not」。
 * 此前兩個完成畫面都寫死「已存入保險箱」，寫入失敗時那是不實陳述。
 * 匯出在此刻是同工唯一能保住這場面談的方法，故把它講明。
 */
let pendingVaultWrite = null;

export function renderVaultWriteFailureCard(persisted) {
  if (!persisted || persisted.ok) return "";
  return `
    <div class="vault-write-failure-card">
      <h4 class="vault-write-failure-title">
        <i class="fa-solid fa-triangle-exclamation"></i> 這場面談<strong>未能存入保險箱</strong>
      </h4>
      <p class="vault-write-failure-body">
        原因：${escHtml(persisted.reason || "未知錯誤")}<br>
        評估已經完成，下方內容都是真實的，但它<strong>還沒有持久副本</strong> ——
        關閉分頁就會失去。
      </p>
      <p class="vault-write-failure-body">
        <strong>請先按下方的「匯出」把這場面談存成檔案</strong>，那是此刻最穩妥的作法。
        評估不必重跑 —— 按「重試寫入保險箱」會直接把同一份紀錄再送一次。
      </p>
      <div class="vault-write-failure-actions">
        <button class="btn btn-primary" id="vault-retry-write-btn">
          <i class="fa-solid fa-rotate"></i> 重試寫入保險箱
        </button>
      </div>
      <p class="vault-write-failure-status" id="vault-retry-write-status" hidden></p>
    </div>
  `;
}

/**
 * 把「重試寫入保險箱」接上事件。渲染完警示卡的畫面都要呼叫一次。
 * 成功後就地更新畫面：設 vaultedAt（守衛因此放行）、換掉警示卡、修正標題。
 */
export function bindVaultRetryWrite() {
  const btn = document.getElementById("vault-retry-write-btn");
  if (!btn) return;
  btn.addEventListener("click", async () => {
    if (!pendingVaultWrite) return;
    AudioSynth.playClick();
    btn.disabled = true;
    const originalHtml = btn.innerHTML;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> 寫入中…`;
    const status = document.getElementById("vault-retry-write-status");

    const result = await writeSessionToVault(pendingVaultWrite);

    if (result.ok) {
      // C1：第一次寫入失敗時沒有進記憶體，因此這裡是該筆唯一一次加入，不會重複。
      state.historySessions.unshift(pendingVaultWrite);
      pendingVaultWrite = null;
      if (state.activeSession) state.activeSession.vaultedAt = new Date().toISOString();
      // B5：重試寫入成功後補跑徽章判定，避免漏發本次應得徽章。
      const recordAfterRetry = computeCounselorRecord(state.historySessions);
      checkAndUnlockAchievements("first_session");
      checkAndUnlockAchievements("empathy_master");
      if (recordAfterRetry.distinctCaseIds.size >= 3) {
        checkAndUnlockAchievements("combat_specialist");
      }
      AudioSynth.playSuccess();
      const card = document.querySelector(".vault-write-failure-card");
      if (card) {
        card.classList.add("vault-write-recovered");
        card.innerHTML = `
          <h4 class="vault-write-failure-title vault-write-recovered-title">
            <i class="fa-solid fa-circle-check"></i> 已成功存入保險箱
          </h4>
          <p class="vault-write-failure-body">
            這場面談現在有持久副本了，可在「學習分析」查閱。
          </p>
        `;
      }
      const title = document.getElementById("view-title");
      if (title) title.textContent = title.textContent.replace("（未存入保險箱）", "");
    } else {
      AudioSynth.playError();
      btn.disabled = false;
      btn.innerHTML = originalHtml;
      if (status) {
        status.hidden = false;
        status.textContent = `仍然無法寫入：${result.reason || "未知錯誤"}　請先匯出保存。`;
      }
    }
  });
}

function bindReportBranchRetry(container, snapshotSession, caseDetails) {
  if (!container) return;
  container.querySelectorAll(".btn-branch-retry[data-branch-user-index]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = parseInt(btn.getAttribute("data-branch-user-index"), 10);
      if (!Number.isFinite(idx) || idx < 0) return;
      const seed = createBranchSeed(snapshotSession, idx, caseDetails);
      if (!seed) return;
      AudioSynth.playClick();
      startRoleplaySession(caseDetails, { branchSeed: seed });
    });
  });
}

function renderReportBranchTimelineSectionHTML(history) {
  return `
    <section id="rp-report-branch-section" class="glass-card branch-timeline-card" aria-label="關鍵回合時間軸與分支重試">
      <h4 style="font-size:0.95rem; font-weight:800; color:var(--accent-cyan); display:flex; align-items:center; gap:8px; margin-bottom:4px;">
        <i class="fa-solid fa-code-branch" aria-hidden="true"></i> 刻意練習：關鍵回合時間軸與分支重試 (Branch &amp; Retry)
      </h4>
      <p style="font-size:0.78rem; color:var(--text-muted); margin-bottom:10px;">
        點選任一輔導員回應回合，即可保留該點前的所有對話脈絡並建立獨立練習分支，重新嘗試不同技巧或語氣後直接對比案主反應（原場次紀錄完整保留不覆寫）。
      </p>
      ${renderTurnTimelineHTML(history, { offlineNotice: !state.apiKey })}
    </section>
  `;
}

/**
 * 離線示範模式完成面談後的畫面。
 * 只呈現真實存在的內容：逐字回顧與同工自己撰寫的日誌。
 * 不畫雷達、不給等第、不編臨床總結 —— 沒有 AI 就沒有 AI 評估。
 */
export function renderSessionCompletedWithoutEvaluation(container, persisted) {
  const vaulted = !persisted || persisted.ok;
  const title = document.getElementById("view-title");
  if (title) title.textContent = `面談已完成：${state.activeCase.name}`;

  const historyText = state.activeSession.history
    .map(h => `${h.role === "user" ? "輔導員" : "案主"}${h.scripted ? "［示範劇本］" : ""}：${h.text}`)
    .join("\n");
  const notes = state.activeSession.notes || {};
  const branchComparison = state.activeSession.branchMeta
    ? buildBranchComparison(state.activeSession.branchMeta, state.activeSession.history)
    : null;
  const branchSnapshot = {
    id: `completed_${Date.now()}`,
    caseId: state.activeCase.id,
    caseName: state.activeCase.name,
    history: JSON.parse(JSON.stringify(state.activeSession.history))
  };
  const currentCaseRef = state.activeCase;

  container.innerHTML = `
    <div class="glass-card" style="max-width:820px; margin:0 auto; padding:28px; display:flex; flex-direction:column; gap:20px;">
      <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
        <h3 style="font-size:1.15rem; font-weight:800; color:var(--text-bright);">${vaulted ? "面談已完成並存入保險箱" : "面談已完成，但未能存入保險箱"}</h3>
        <span style="font-size:0.66rem; font-weight:800; letter-spacing:0.3px; color:var(--accent-amber); background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.4); padding:2px 7px; border-radius:5px; white-space:nowrap;"><i class="fa-solid fa-clapperboard"></i> 離線示範</span>
      </div>

      <div style="background:rgba(245,158,11,0.06); border:1px dashed rgba(245,158,11,0.3); border-radius:8px; padding:14px 16px; font-size:0.82rem; color:var(--text-main); line-height:1.7;">
        <b style="color:var(--accent-amber);">本次沒有臨床評估。</b>
        離線示範模式沒有 AI 參與，因此沒有雷達評分，也沒有督導總結 ——
        本平台不會用預先寫好的分數與評語冒充 AI 評估。<br>
        ${vaulted
          ? `你剛才的逐字對話與面談日誌<b>已完整保存</b>，可在「學習分析」查閱或匯出。`
          : `你剛才的逐字對話與面談日誌就在下方，但<b>尚未寫入保險箱</b> —— 詳見下方警示。`}
        於「系統設定」配置 Gemini API 金鑰後，往後的面談即可獲得真實的五維評分與督導總結。
      </div>

      ${renderVaultWriteFailureCard(persisted)}
      ${renderBranchComparisonHTML(branchComparison)}

      <div style="display:flex; flex-direction:column; gap:8px;">
        <h4 style="font-size:0.88rem; font-weight:800; color:var(--text-bright);"><i class="fa-solid fa-comments"></i> 逐字對話回顧</h4>
        <pre style="font-family:inherit; font-size:0.8rem; color:var(--text-main); white-space:pre-wrap; line-height:1.7; background:var(--nested-bg-medium); padding:14px; border-radius:8px; max-height:280px; overflow-y:auto;">${escHtml(historyText)}</pre>
      </div>

      <div style="display:flex; flex-direction:column; gap:8px;">
        <h4 style="font-size:0.88rem; font-weight:800; color:var(--text-bright);"><i class="fa-solid fa-pen-nib"></i> 面談日誌記錄</h4>
        <pre style="font-family:inherit; font-size:0.8rem; color:var(--text-main); white-space:pre-wrap; line-height:1.7; background:var(--nested-bg-medium); padding:14px; border-radius:8px; max-height:220px; overflow-y:auto;">${escHtml(formatSessionNotesForDisplay(notes, "（本次面談未撰寫日誌記錄）"))}</pre>
      </div>

      ${renderReportBranchTimelineSectionHTML(state.activeSession.history)}

      <div style="display:flex; gap:10px; flex-wrap:wrap;">
        <button class="btn btn-cyan" id="rp-noeval-export-btn"><i class="fa-solid fa-download"></i> 匯出面談日誌</button>
        <button class="btn" id="rp-noeval-export-html-btn" style="background:var(--surface-subtle); border:1px solid var(--border-default); color:var(--text-bright);"><i class="fa-solid fa-print"></i> 列印友善報告 (HTML/PDF)</button>
        <button class="btn" id="rp-noeval-settings-btn" style="background:var(--nested-bg-medium); border:1px solid var(--card-border); color:var(--text-bright);"><i class="fa-solid fa-gear"></i> 前往設定頁配置金鑰</button>
        <button class="btn" id="rp-noeval-back-btn" style="background:var(--nested-bg-medium); border:1px solid var(--card-border); color:var(--text-bright);">返回個案實戰</button>
      </div>
    </div>
  `;

  bindVaultRetryWrite();
  bindReportBranchRetry(container, branchSnapshot, currentCaseRef);

  const exportBtn = document.getElementById("rp-noeval-export-btn");
  if (exportBtn) exportBtn.addEventListener("click", () => { AudioSynth.playClick(); exportSessionReport(null); });
  const exportHtmlBtn = document.getElementById("rp-noeval-export-html-btn");
  if (exportHtmlBtn) exportHtmlBtn.addEventListener("click", () => { AudioSynth.playClick(); exportSessionReportHTML(null); });
  const settingsBtn = document.getElementById("rp-noeval-settings-btn");
  if (settingsBtn) settingsBtn.addEventListener("click", () => {
    AudioSynth.playClick();
    const link = document.querySelector('.nav-item[data-target="settings"]');
    if (link) link.click();
  });
  const backBtn = document.getElementById("rp-noeval-back-btn");
  if (backBtn) backBtn.addEventListener("click", () => { AudioSynth.playClick(); switchView("arena"); });
}

export function renderSessionReport(container, report, persisted) {
  const title = document.getElementById("view-title");

  // 離線示範模式沒有 AI，因此沒有臨床評估。此處不畫雷達、不給等第、不編總結，
  // 只呈現真實存在的東西：逐字紀錄與同工自己寫的日誌。
  if (!hasEvaluation({ report })) {
    renderSessionCompletedWithoutEvaluation(container, persisted);
    return;
  }

  const vaulted = !persisted || persisted.ok;
  title.textContent = vaulted
    ? `輔導能力評審報告：${state.activeCase.name}`
    : `輔導能力評審報告（未存入保險箱）：${state.activeCase.name}`;

  const { empathy, changeTalk, actFlexibility, icfAccuracy, actionPlanning } = report.scores;
  const branchComparison = state.activeSession.branchMeta
    ? buildBranchComparison(state.activeSession.branchMeta, state.activeSession.history)
    : null;
  const branchSnapshot = {
    id: `completed_${Date.now()}`,
    caseId: state.activeCase.id,
    caseName: state.activeCase.name,
    history: JSON.parse(JSON.stringify(state.activeSession.history))
  };
  const currentCaseRef = state.activeCase;

  container.innerHTML = `
    ${renderVaultWriteFailureCard(persisted)}
    ${branchComparison ? `<div style="margin-bottom: 18px;">${renderBranchComparisonHTML(branchComparison)}</div>` : ""}
    <div class="grid-2col" style="margin-bottom: 24px;">
      
      <!-- Left: Skills radar simulation & numerical scores -->
      <div class="glass-card" style="display:flex; flex-direction:column; gap:16px; align-items:center;">
        <h3 style="font-size:1.15rem; font-weight:800; color:var(--text-bright); align-self:flex-start;">輔導技巧雷達評分 (Skills Radar)</h3>
        
        <!-- Native SVG Radar Chart -->
        <svg width="240" height="240" viewBox="0 0 200 200" style="margin:12px 0;">
          <!-- Grid circles -->
          <circle cx="100" cy="100" r="80" fill="none" stroke="var(--illustration-line-faint)" stroke-width="1"/>
          <circle cx="100" cy="100" r="60" fill="none" stroke="var(--illustration-line-faint)" stroke-width="1"/>
          <circle cx="100" cy="100" r="40" fill="none" stroke="var(--illustration-line-faint)" stroke-width="1"/>
          <circle cx="100" cy="100" r="20" fill="none" stroke="var(--illustration-line-faint)" stroke-width="1"/>
          
          <!-- Axis lines -->
          <!-- 1. Empathy (0 deg - Top) -->
          <line x1="100" y1="100" x2="100" y2="20" stroke="var(--illustration-line)" stroke-width="1"/>
          <!-- 2. ChangeTalk (72 deg) -->
          <line x1="100" y1="100" x2="176" y2="76" stroke="var(--illustration-line)" stroke-width="1"/>
          <!-- 3. ACT (144 deg) -->
          <line x1="100" y1="100" x2="147" y2="165" stroke="var(--illustration-line)" stroke-width="1"/>
          <!-- 4. ICF (216 deg) -->
          <line x1="100" y1="100" x2="53" y2="165" stroke="var(--illustration-line)" stroke-width="1"/>
          <!-- 5. Action (288 deg) -->
          <line x1="100" y1="100" x2="24" y2="76" stroke="var(--illustration-line)" stroke-width="1"/>
          
          <!-- Axis Labels -->
          <text x="100" y="15" fill="var(--text-muted)" font-size="8" text-anchor="middle">同理心 (MI)</text>
          <text x="182" y="76" fill="var(--text-muted)" font-size="8" text-anchor="start">改變談話 (MI)</text>
          <text x="152" y="175" fill="var(--text-muted)" font-size="8" text-anchor="start">心理彈性 (ACT)</text>
          <text x="48" y="175" fill="var(--text-muted)" font-size="8" text-anchor="end">全人評估 (ICF)</text>
          <text x="18" y="76" fill="var(--text-muted)" font-size="8" text-anchor="end">承諾行動</text>

          <!-- Computed Radar Polygon -->
          <!-- Coordinates: 
               Cx + r * cos(a), Cy + r * sin(a)
               (a: -90, -18, 54, 126, 198 in degrees) -->
          ${(() => {
            const r_emp = empathy * 0.8;
            const r_chg = changeTalk * 0.8;
            const r_act = actFlexibility * 0.8;
            const r_icf = icfAccuracy * 0.8;
            const r_actPln = actionPlanning * 0.8;
            
            const p1 = `100,${100 - r_emp}`;
            const p2 = `${100 + r_chg * Math.cos(-18 * Math.PI / 180)},${100 + r_chg * Math.sin(-18 * Math.PI / 180)}`;
            const p3 = `${100 + r_act * Math.cos(54 * Math.PI / 180)},${100 + r_act * Math.sin(54 * Math.PI / 180)}`;
            const p4 = `${100 + r_icf * Math.cos(126 * Math.PI / 180)},${100 + r_icf * Math.sin(126 * Math.PI / 180)}`;
            const p5 = `${100 + r_actPln * Math.cos(198 * Math.PI / 180)},${100 + r_actPln * Math.sin(198 * Math.PI / 180)}`;
            
            return `<polygon points="${p1} ${p2} ${p3} ${p4} ${p5}" fill="rgba(124, 58, 237, 0.25)" stroke="var(--accent-purple)" stroke-width="2"/>`;
          })()}
        </svg>

        <!-- Numeric Scores -->
        <div style="width:100%; display:flex; flex-direction:column; gap:8px; font-size:0.85rem;">
          <div style="display:flex; justify-content:space-between; border-bottom:1px dashed var(--card-border); padding-bottom:4px;">
            <span style="color:var(--text-muted);"><i class="fa-solid fa-heart" style="color:var(--accent-rose);"></i> 同理心與反映性傾聽 (MI OARS)</span>
            <span style="font-weight:700; color:var(--text-bright);">${empathy} 分</span>
          </div>
          <div style="display:flex; justify-content:space-between; border-bottom:1px dashed var(--card-border); padding-bottom:4px;">
            <span style="color:var(--text-muted);"><i class="fa-solid fa-fire" style="color:var(--accent-amber);"></i> 激發改變性談話 (MI Change Talk)</span>
            <span style="font-weight:700; color:var(--text-bright);">${changeTalk} 分</span>
          </div>
          <div style="display:flex; justify-content:space-between; border-bottom:1px dashed var(--card-border); padding-bottom:4px;">
            <span style="color:var(--text-muted);"><i class="fa-solid fa-leaf" style="color:var(--accent-green);"></i> 心理彈性引導 (ACT Hexaflex)</span>
            <span style="font-weight:700; color:var(--text-bright);">${actFlexibility} 分</span>
          </div>
          <div style="display:flex; justify-content:space-between; border-bottom:1px dashed var(--card-border); padding-bottom:4px;">
            <span style="color:var(--text-muted);"><i class="fa-solid fa-stethoscope" style="color:var(--accent-cyan);"></i> 全人障礙與環境評估 (ICF Matrix)</span>
            <span style="font-weight:700; color:var(--text-bright);">${icfAccuracy} 分</span>
          </div>
          <div style="display:flex; justify-content:space-between; border-bottom:1px dashed var(--card-border); padding-bottom:4px;">
            <span style="color:var(--text-muted);"><i class="fa-solid fa-running" style="color:#6366f1;"></i> 承諾行動計劃可行性</span>
            <span style="font-weight:700; color:var(--text-bright);">${actionPlanning} 分</span>
          </div>
        </div>

      </div>

      <!-- Right: Detailed Supervisor Feedback Summary -->
      <div class="glass-card" style="display:flex; flex-direction:column; gap:16px;">
        <h3 style="font-size:1.15rem; font-weight:800; color:var(--text-bright);"><i class="fa-solid fa-user-tie" style="color:var(--accent-cyan);"></i> 臨床總結督導報告 (Clinical Summary)</h3>
        ${practiceSupportNoticeHTML("margin:0;")}
        <p style="font-size:0.95rem; color:var(--text-main); line-height:1.6; background:var(--surface-subtle); padding:16px; border-radius:10px; border-left:4px solid var(--accent-cyan);">
          ${escHtml(report.summary).replace(/\n/g, "<br>")}
        </p>

        <!-- Dynamic Notes Displayed -->
        <div style="background:var(--surface-subtle); border:1px solid var(--card-border); border-radius:8px; padding:12px;">
          <h4 style="font-size:0.85rem; font-weight:700; color:var(--text-bright); margin-bottom:6px;"><i class="fa-solid fa-pen-nib"></i> 面談日誌記錄備份：</h4>
          <pre style="font-family:inherit; font-size:0.75rem; color:var(--text-muted); white-space:pre-wrap; max-height:100px; overflow-y:auto;">${escHtml(formatSessionNotesForDisplay(state.activeSession.notes, "（同工本次面談未有撰寫日誌記錄）"))}</pre>
        </div>

        <div style="display:flex; justify-content:flex-end; gap:12px; margin-top:auto; flex-wrap:wrap;">
          <button class="btn btn-cyan" id="rp-report-export-btn"><i class="fa-solid fa-download"></i> 匯出面談日誌</button>
          <button class="btn" id="rp-report-export-html-btn"><i class="fa-solid fa-print"></i> 列印友善報告 (HTML/PDF)</button>
          <button class="btn" id="rp-report-back-btn">返回個案實戰</button>
        </div>
      </div>

    </div>
    ${renderReportBranchTimelineSectionHTML(state.activeSession.history)}
  `;

  bindVaultRetryWrite();
  bindReportBranchRetry(container, branchSnapshot, currentCaseRef);

  document.getElementById("rp-report-export-btn").addEventListener("click", () => exportSessionReport(report));
  document.getElementById("rp-report-export-html-btn").addEventListener("click", () => {
    AudioSynth.playClick();
    exportSessionReportHTML(report);
  });

  document.getElementById("rp-report-back-btn").addEventListener("click", () => {
    switchView("arena");
  });
}

/* ==========================================================================
   View 5: ICF Case Analysis Board (Drag & Drop Matrix)
   ========================================================================== */

export function initSoapAssistantDrawer() {
  const drawer = document.getElementById("rp-soap-drawer");
  const toggleBtn = document.getElementById("rp-soap-drawer-toggle");
  const generateSoapBtn = document.getElementById("rp-soap-generate-btn");
  const adoptSoapBtn = document.getElementById("rp-soap-adopt-btn");
  const notesBox = document.getElementById("rp-notes-box");

  if (!drawer || !toggleBtn) return;

  // Slide toggle drawer open/close
  toggleBtn.addEventListener("click", () => {
    AudioSynth.playClick();
    drawer.classList.toggle("open");
  });

  // Phase 13: Tab Switching inside Drawer
  const tabSoap = document.getElementById("rp-drawer-tab-soap");
  const tabInteract = document.getElementById("rp-drawer-tab-interact");
  const contentSoap = document.getElementById("rp-drawer-content-soap");
  const contentInteract = document.getElementById("rp-drawer-content-interact");

  if (tabSoap && tabInteract && contentSoap && contentInteract) {
    tabSoap.addEventListener("click", () => {
      AudioSynth.playClick();
      tabSoap.classList.add("active");
      tabInteract.classList.remove("active");
      contentSoap.style.display = "flex";
      contentInteract.style.display = "none";
    });

    tabInteract.addEventListener("click", () => {
      AudioSynth.playClick();
      tabInteract.classList.add("active");
      tabSoap.classList.remove("active");
      contentSoap.style.display = "none";
      contentInteract.style.display = "flex";
    });
  }

  // Phase 13: Prompt Intervention Panel Controls
  const interventionPresets = document.querySelectorAll(".btn-intervention");
  const interventionInput = document.getElementById("rp-intervention-input");
  const interventionSendBtn = document.getElementById("rp-intervention-send-btn");
  const interventionLogs = document.getElementById("rp-intervention-logs");

  if (interventionSendBtn && interventionInput && interventionLogs) {
    const injectIntervention = (directive) => {
      if (!directive.trim()) return;

      // 1. Play clear physical unlock sound
      AudioSynth.playUnlock();

      // 2. Push to active session promptModifiers (SSOT Compliant, activeCase is safe and read-only)
      state.activeSession.promptModifiers.push(`【臨床督導即時注入指令：案主在此刻對答中，情緒狀態與心理表現轉變為：${directive}】`);

      // 3. Render log entry
      const timeStr = new Date().toLocaleTimeString();
      const logSpan = document.createElement("span");
      logSpan.style.color = "var(--accent-cyan)";
      const preview = directive.substring(0, 16) + (directive.length > 16 ? "..." : "");
      logSpan.innerHTML = `<b style="color:var(--text-muted);">[${escHtml(timeStr)}]</b> 注入成功：${escHtml(preview)}`;
      
      if (interventionLogs.textContent.includes("目前為預設模擬環境")) {
        interventionLogs.innerHTML = "";
      }
      interventionLogs.appendChild(logSpan);
      interventionLogs.scrollTop = interventionLogs.scrollHeight;

      // 4. Trigger alert toast
      const toast = document.createElement("div");
      toast.className = "achievement-toast show";
      toast.innerHTML = `
        <div class="toast-badge-icon" style="color: var(--accent-purple); border-color: var(--accent-purple);"><i class="fa-solid fa-bolt"></i></div>
        <div class="toast-content">
          <div class="toast-title" style="color: var(--accent-purple);">臨床干預已注入</div>
          <div class="toast-name">督導對弈已就緒</div>
          <div class="toast-desc">案主將在下一句回應中產生情感轉折！</div>
        </div>
      `;
      document.body.appendChild(toast);
      setTimeout(() => {
        toast.classList.remove("show");
        setTimeout(() => toast.remove(), 600);
      }, 3500);

      // Clear input
      interventionInput.value = "";
    };

    interventionSendBtn.addEventListener("click", () => {
      injectIntervention(interventionInput.value);
    });

    interventionPresets.forEach(btn => {
      btn.addEventListener("click", () => {
        const presetText = btn.getAttribute("data-intervention");
        injectIntervention(presetText);
      });
    });
  }

  // Phase 13: Empathy Sentiment Heuristics HUD Input Listener
  const textInput = document.getElementById("rp-text-input");
  const empathyDot = document.getElementById("empathy-hud-indicator-dot");
  const empathyStatus = document.getElementById("empathy-hud-status-text");

  if (textInput && empathyDot && empathyStatus) {
    textInput.addEventListener("input", () => {
      const val = textInput.value.trim();
      if (!val) {
        empathyDot.style.backgroundColor = "var(--text-muted)";
        empathyDot.style.boxShadow = "none";
        empathyStatus.textContent = "等待輸入共情反映詞（MI OARS / ACT）...";
        empathyStatus.style.color = "var(--text-muted)";
        return;
      }

      // MI OARS & ACT Empathy/Acceptance Indicators
      const isEmpathy = val.includes("聽") || val.includes("覺得") || val.includes("明白") || 
                        val.includes("感受") || val.includes("留意") || val.includes("諗法") || 
                        val.includes("想法") || val.includes("重要") || val.includes("價值") || 
                        val.includes("體會") || val.includes("支持") || val.includes("陪你");
                        
      // MI Prescriptive / Correcting Reflex Warnings
      const isWarning = val.includes("應該") || val.includes("唔好") || val.includes("必須") || 
                        val.includes("一定要") || val.includes("不如聽我") || val.includes("教訓") ||
                        val.includes("錯") || val.includes("說教") || val.includes("強迫") || val.includes("唔可以");

      if (isWarning) {
        empathyDot.style.backgroundColor = "var(--accent-rose)";
        empathyDot.style.boxShadow = "0 0 8px var(--accent-rose)";
        empathyStatus.textContent = "⚠️ 偵測到「糾正反射」傾向，請多加反映情感，避免強行說教。";
        empathyStatus.style.color = "var(--accent-rose)";
      } else if (isEmpathy) {
        empathyDot.style.backgroundColor = "var(--accent-green)";
        empathyDot.style.boxShadow = "0 0 8px var(--accent-green)";
        empathyStatus.textContent = "✅ 已融入共情/反映性傾聽！這有助於降低案主抗拒。";
        empathyStatus.style.color = "var(--accent-green)";
      } else {
        empathyDot.style.backgroundColor = "var(--accent-amber)";
        empathyDot.style.boxShadow = "0 0 8px var(--accent-amber)";
        empathyStatus.textContent = "⚡ 正在打字中... 建議多使用動機式訪談（MI）的反映式傾聽。";
        empathyStatus.style.color = "var(--accent-amber)";
      }
    });
  }

  // SOAP Auto-generation control
  let activeSoapData = null;

  generateSoapBtn.addEventListener("click", async () => {
    AudioSynth.playClick();
    if (state.activeSession.history.length === 0) {
      alert("請先與案主進行對話！");
      return;
    }

    generateSoapBtn.disabled = true;
    const originalText = generateSoapBtn.innerHTML;
    generateSoapBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> 分析並起草中...`;

    try {
      const soapSuggestions = await generateSoapSuggestions(state.apiKey, state.selectedModel, state.activeSession.history);
      AudioSynth.playSuccess();
      activeSoapData = soapSuggestions;

      // Render Suggestions to drawer panels
      document.getElementById("soap-suggest-s").textContent = soapSuggestions.S;
      document.getElementById("soap-suggest-o").textContent = soapSuggestions.O;
      document.getElementById("soap-suggest-a").textContent = soapSuggestions.A;
      document.getElementById("soap-suggest-p").textContent = soapSuggestions.P;

      adoptSoapBtn.style.display = "inline-flex";
    } catch (e) {
      AudioSynth.playError();
      alert(`分析起草失敗：${e.message}`);
    } finally {
      generateSoapBtn.disabled = false;
      generateSoapBtn.innerHTML = originalText;
    }
  });

  adoptSoapBtn.addEventListener("click", () => {
    AudioSynth.playClick();
    if (!activeSoapData) return;

    const noteSoap = document.getElementById("note-tab-soap");
    if (noteSoap && !noteSoap.classList.contains("active")) {
      noteSoap.click();
    }

    const formattedSoap = `S (主觀感受)：\n${activeSoapData.S}\n\nO (客觀觀察)：\n${activeSoapData.O}\n\nA (臨床評估)：\n${activeSoapData.A}\n\nP (未來計劃)：\n${activeSoapData.P}`;
    notesBox.value = formattedSoap;
    state.activeSession.notes.soap = formattedSoap;

    AudioSynth.playSuccess();

    const originalAdoptText = adoptSoapBtn.innerHTML;
    adoptSoapBtn.innerHTML = `<i class="fa-solid fa-check-double"></i> 已成功採納！`;
    setTimeout(() => {
      adoptSoapBtn.innerHTML = originalAdoptText;
    }, 2000);
  });
}

/**
 * Part B (Closes D12): Render turn-level ICF clue chips inside the interview room
 * so counselors can capture revealed biopsychosocial clues into ICF notes with 1 click.
 */
export function renderLiveIcfClues(clues) {
  const listEl = document.getElementById("rp-icf-clues-list");
  if (!listEl || !state.activeSession) return;

  const notesBox = document.getElementById("rp-notes-box");
  const noteIcf = document.getElementById("note-tab-icf");
  if (notesBox && noteIcf && noteIcf.classList.contains("active")) {
    state.activeSession.notes.icf = notesBox.value;
  }

  listEl.innerHTML = renderIcfClueChipsHTML(clues, state.activeSession.notes.icf);
  const statusEl = document.getElementById("rp-icf-clues-status");

  listEl.querySelectorAll(".icf-clue-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      if (!state.activeSession) return;
      if (notesBox && noteIcf && noteIcf.classList.contains("active")) {
        state.activeSession.notes.icf = notesBox.value;
      }
      const clue = {
        domain: chip.getAttribute("data-domain"),
        text: chip.getAttribute("data-clue-text")
      };
      const res = appendIcfClueToNotes(state.activeSession.notes.icf, clue);
      if (res.added) {
        state.activeSession.notes.icf = res.text;
        if (notesBox && noteIcf && noteIcf.classList.contains("active")) {
          notesBox.value = res.text;
        }
        AudioSynth.playClick();
      }

      chip.classList.add("captured");
      chip.setAttribute("aria-pressed", "true");
      chip.disabled = true;
      const icon = chip.querySelector("i");
      if (icon) icon.className = "fa-solid fa-check";
      if (statusEl) {
        statusEl.textContent = `已收錄至 ICF 臨床評估表：${formatIcfClueLine(clue)}`;
      }
    });
  });
}
