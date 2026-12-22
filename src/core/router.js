// RehabCounselor AI - View Router, Boot Lifecycle & Unsaved Interview Guard (M8)
import { RehabCounselorDB } from "../utils/db.js";
import { normalizeGeminiModel } from "../services/geminiService.js";
import { safeWriteStorage } from "../utils/sanitize.js";
import { state, t, updateStaticUIStrings, updateApiBadge } from "./state.js";
import { AudioSynth } from "./audioSynth.js";
import { initA11yRuntime } from "./a11y.js";
import { hydrateVault, vaultDegradedNotice } from "./vaultController.js";
import { reconcileAchievementsOnce } from "./achievements.js";
import { initSpeechEngine, stopRecording } from "./speechEngine.js";

const registeredViews = {};
let activeNavSeq = 0;

export function registerViews(viewMap) {
  Object.assign(registeredViews, viewMap);
}

export function initLocaleAndSound() {
  // PRD v4 / D22：介面與臨床教材統一為繁體中文（香港），已移除 EN／简中切換器。
  state.locale = "zh-HK";

  const soundToggleBtn = document.getElementById("sound-toggle-btn");
  if (soundToggleBtn) {
    soundToggleBtn.classList.toggle("active", !!state.soundEnabled);
    soundToggleBtn.setAttribute("aria-pressed", state.soundEnabled ? "true" : "false");

    soundToggleBtn.addEventListener("click", () => {
      state.soundEnabled = !state.soundEnabled;
      safeWriteStorage("rehab_sound_enabled", state.soundEnabled);
      soundToggleBtn.setAttribute("aria-pressed", state.soundEnabled ? "true" : "false");
      if (state.soundEnabled) {
        soundToggleBtn.classList.add("active");
        AudioSynth.playClick();
      } else {
        soundToggleBtn.classList.remove("active");
      }
    });
  }
}


export function renderViewFailure(mount, viewName, err) {
  if (!mount) return;
  const message = (err && err.message) ? err.message : String(err);
  mount.innerHTML = `
    <div class="glass-card boot-failure-card" role="alert">
      <i class="fa-solid fa-circle-exclamation boot-failure-icon"></i>
      <h3 class="boot-failure-title">這一頁未能顯示</h3>
      <p class="boot-failure-body">
        渲染「${escapeHtmlText(viewName)}」時發生錯誤。其他頁面仍可正常使用 ——
        左側導覽沒有受影響，<strong>你的面談紀錄也不受此錯誤影響</strong>。
      </p>
      <pre class="boot-failure-detail">${escapeHtmlText(message)}</pre>
      <div class="boot-failure-actions">
        <button class="btn btn-primary" id="view-failure-reload-btn">
          <i class="fa-solid fa-rotate"></i> 重新載入平台
        </button>
      </div>
    </div>
  `;
  const btn = document.getElementById("view-failure-reload-btn");
  if (btn) btn.addEventListener("click", () => window.location.reload());
}

/**
 * 開機失敗畫面。刻意不讀 state、不依賴任何已載入資料，
 * 只做字串拼接與 innerHTML 賦值 —— 它必須在「什麼都壞了」時仍能顯示。
 */
export function renderBootFailure(err) {
  const mount = document.getElementById("content-view-mount");
  const title = document.getElementById("view-title");
  const subtitle = document.getElementById("view-subtitle");
  if (title) title.textContent = "平台未能完成啟動";
  if (subtitle) subtitle.textContent = "以下是實際發生的錯誤，你的紀錄應該仍在本機保險箱內。";
  if (!mount) return;

  const message = (err && err.message) ? err.message : String(err);
  mount.innerHTML = `
    <div class="glass-card boot-failure-card" role="alert">
      <i class="fa-solid fa-circle-exclamation boot-failure-icon"></i>
      <h3 class="boot-failure-title">平台未能完成啟動</h3>
      <p class="boot-failure-body">
        載入過程中發生錯誤，因此主畫面沒有顯示出來。
        <strong>這通常不代表你的面談紀錄有問題</strong> —— 它們存在本機保險箱，不受此錯誤影響。
      </p>
      <pre class="boot-failure-detail">${escapeHtmlText(message)}</pre>
      <div class="boot-failure-actions">
        <button class="btn btn-primary" id="boot-failure-reload-btn">
          <i class="fa-solid fa-rotate"></i> 重新載入
        </button>
        <button class="btn" id="boot-failure-settings-btn">
          <i class="fa-solid fa-sliders"></i> 前往系統設定（可匯出備份）
        </button>
      </div>
    </div>
  `;

  const reloadBtn = document.getElementById("boot-failure-reload-btn");
  if (reloadBtn) reloadBtn.addEventListener("click", () => window.location.reload());
  const settingsBtn = document.getElementById("boot-failure-settings-btn");
  if (settingsBtn) settingsBtn.addEventListener("click", () => {
    try {
      switchView("settings", { skipUnsavedGuard: true });
    } catch (e) {
      console.error("[RehabCounselor] 設定頁亦無法渲染：", e);
    }
  });
}

/** 把文字安全放進 HTML —— 錯誤訊息可能含 < >，不得當成標記解析。 */
export function escapeHtmlText(text) {
  const div = document.createElement("div");
  div.textContent = String(text == null ? "" : text);
  return div.innerHTML;
}

export async function initApp() {
  // 自動將廢棄／停用模型（含 gemini-2.5-flash-lite／2.5-flash／2.5-pro 等）升級並回寫至現役型號
  const storedModel = localStorage.getItem("rehab_selected_model");
  const normalizedModel = normalizeGeminiModel(storedModel || state.selectedModel);
  state.selectedModel = normalizedModel;
  if (storedModel && storedModel !== normalizedModel) {
    safeWriteStorage("rehab_selected_model", normalizedModel);
  }

  // M10 / D24：啟用全域鍵盤啟用委派（[data-activate]）與圖示 aria-hidden 觀察器
  initA11yRuntime();

  // 統一事件委派處理 3D 閃卡翻轉（移除行內 onclick，配合嚴格 CSP script-src 'self'）
  document.addEventListener("click", (e) => {
    const card = e.target && e.target.closest ? e.target.closest(".card-3d-wrapper") : null;
    if (card) {
      const flipped = card.classList.toggle("flipped");
      card.setAttribute("aria-expanded", flipped ? "true" : "false");
    }
  });

  // Phase 9: Chrome Cantonese STT 語言代碼自動遷移
  // 將舊版預設的 zh-HK（容易被 Google 賬號覆寫為普通話）自動升級至 yue-Hant-HK（粵語專用代碼）
  // 僅影響 Chrome 用戶；Safari 用戶使用 zh-Hant-HK 已經完美運作。
  {
    const ua = navigator.userAgent.toLowerCase();
    const isChrome = ua.includes("chrome") && !ua.includes("edg");
    if (isChrome && state.recognitionLang === "zh-HK") {
      state.recognitionLang = "yue-Hant-HK";
      safeWriteStorage("rehab_recognition_lang", "yue-Hant-HK");
      console.info("[RehabCounselor] Chrome STT 語言自動遷移: zh-HK → yue-Hant-HK (粵語專用聲學模型)");
    }
  }

  // Phase 5: Initialize Locale & Sound Controls
  initLocaleAndSound();
  updateStaticUIStrings();

  // 1. Initialize API Status Badge
  updateApiBadge();

  // 2. Initialize Event Listeners
  initNavigation();
  initThemeToggle();
  initSpeechEngine(() => {
    if (state.activeView === "settings") {
      const voiceSelect = document.getElementById("set-voice");
      if (voiceSelect) {
        const currentVal = voiceSelect.value || state.selectedVoiceName || "";
        const hkVoices = state.voices.filter(v => v.lang === "zh-HK" || v.lang === "zh-Hant-HK" || v.name.toLowerCase().includes("hong kong"));
        voiceSelect.innerHTML = `<option value="">預設系統廣東話聲音 (Auto HK Voice)</option>` + hkVoices.map(v =>
          `<option value="${escapeHtmlText(v.name)}">${escapeHtmlText(v.name)} (${escapeHtmlText(v.lang)})</option>`
        ).join("");
        if ([...voiceSelect.options].some(o => o.value === currentVal)) {
          voiceSelect.value = currentVal;
        }
      }
    }
  });

  // 3. ADR-0005：載入本地保險箱。必須在首次渲染之前完成，
  //    否則儀表板與分析頁會先讀到空的 state.historySessions。
  //    Milestone 8：先把載入狀態畫出來，內容區不再是一片空白。
  renderVaultLoadingState();
  await hydrateVault();
  clearVaultLoadingState();

  // 3b. Milestone 7 §3.7：一次性徽章對帳。必須在保險箱載入之後、首次渲染之前，
  //     否則徽章牆會先畫出尚未對帳的狀態。失敗不阻擋開機。
  //
  //     ⚠️ Milestone 8：保險箱「沒有回應」時**必須跳過對帳**。此時
  //     state.historySessions 是空的（或只有 localStorage 的舊副本），
  //     對帳會據此收回同工合法取得的徽章 —— 那是一次因讀取失敗造成的真實
  //     資料損失。讀不到紀錄等同無從查證，正是 M7 定義的 null 情境。
  //     旗標不寫入，下次正常開機再跑。
  if (state.vaultDegradedReason === "blocked" || state.vaultDegradedReason === "timeout" || state.vaultDegradedReason === "error") {
    console.warn("[Vault] 保險箱未能完整讀取，本次跳過徽章對帳以免誤收回。");
  } else {
    await reconcileAchievementsOnce();
  }

  // 3c. Milestone 8：未完成的面談不得無聲消失。
  initUnsavedInterviewGuard();

  // 3d. Milestone 9 / D8：清掉舊版寫入的診斷日誌。
  //     該鍵含金鑰特徵（前 5 ＋ 後 4 字元）與明文 Group ID，屬 PRD 禁止持久化之列。
  //     不主動清除的話，既有安裝的痕跡會永遠留在同工的瀏覽器裡。
  try { localStorage.removeItem("rehab_minimax_debug_log"); } catch (e) {}

  // 4. Load default view (Dashboard)
  switchView("dashboard");
}

/* ==========================================================================
   Milestone 8: 開機載入狀態與保險箱降級橫幅
   ========================================================================== */

let vaultLoadingSlowTimer = null;

/**
 * 開機時立刻把載入狀態畫進內容區。
 * 舊版此處是**完全空白**的 #content-view-mount 加頂欄兩行靜態字
 * （「加載中... / 請稍候...」），沒有 spinner、沒有錯誤、沒有出路 ——
 * 與 PRD「never sit on an indefinite loading state with no explanation
 * and no way forward」逐字相反。
 */
export function renderVaultLoadingState() {
  const mount = document.getElementById("content-view-mount");
  if (!mount) return;

  mount.innerHTML = `
    <div class="glass-card vault-loading-card" id="vault-loading-card" role="status" aria-live="polite">
      <i class="fa-solid fa-spinner fa-spin vault-loading-spinner"></i>
      <h3 class="vault-loading-title">正在開啟本機保險箱…</h3>
      <p class="vault-loading-body">載入你的面談紀錄與自定義個案。</p>
      <p class="vault-loading-slow" id="vault-loading-slow" hidden>
        本機儲存回應較慢，仍在等待…（最多再等數秒，之後平台會照常開啟並說明狀況）
      </p>
    </div>
  `;

  // 2.5 秒仍未完成就先給進度說明，不讓同工對著一個不動的 spinner 猜。
  if (vaultLoadingSlowTimer) clearTimeout(vaultLoadingSlowTimer);
  vaultLoadingSlowTimer = setTimeout(() => {
    const slow = document.getElementById("vault-loading-slow");
    if (slow) slow.hidden = false;
  }, 2500);
}

export function clearVaultLoadingState() {
  if (vaultLoadingSlowTimer) {
    clearTimeout(vaultLoadingSlowTimer);
    vaultLoadingSlowTimer = null;
  }
  const card = document.getElementById("vault-loading-card");
  if (card) card.remove();
}

/**
 * 降級狀態的常駐橫幅。由 switchView() 在每次渲染後插到內容區最上方，
 * 讓同工在任何一頁都看得到狀況，而不是只在設定頁才知道。
 */
export function renderVaultDegradedBanner() {
  const mount = document.getElementById("content-view-mount");
  // D37：先移除既有橫幅再插入。switchView() 對 roleplay／icf_board 沒有
  // 對應 case，那些 view 不會重繪 mount，於是每次語系切換都會再疊一個。
  const existing = document.getElementById("vault-degraded-banner");
  if (existing) existing.remove();
  if (!mount || state.vaultMode === "indexeddb") return;

  const notice = vaultDegradedNotice();
  const banner = document.createElement("div");
  banner.className = "vault-degraded-banner";
  banner.id = "vault-degraded-banner";
  banner.setAttribute("role", "status");
  banner.setAttribute("aria-live", "polite");
  banner.innerHTML = `
    <i class="fa-solid fa-triangle-exclamation vault-degraded-icon"></i>
    <div class="vault-degraded-text">
      <p class="vault-degraded-title">${notice.title}</p>
      <p class="vault-degraded-body">${notice.body}</p>
    </div>
    <button type="button" class="btn vault-degraded-retry" id="vault-retry-btn">
      <i class="fa-solid fa-rotate"></i> 重試連線
    </button>
  `;
  mount.insertBefore(banner, mount.firstChild);

  const retryBtn = document.getElementById("vault-retry-btn");
  if (retryBtn) {
    retryBtn.addEventListener("click", async () => {
      AudioSynth.playClick();
      retryBtn.disabled = true;
      retryBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> 重試中…`;
      // 丟掉可能已死的連線快取，強制重新開啟。
      RehabCounselorDB.db = null;
      await hydrateVault();
      switchView(state.activeView, { skipUnsavedGuard: true });
    });
  }
}

/* ==========================================================================
   Utility: API & Theme Management
   ========================================================================== */

export function initThemeToggle() {
  const btn = document.getElementById("theme-toggle-btn");
  const applyThemeUI = (theme) => {
    const cleanTheme = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", cleanTheme);
    if (btn) {
      btn.innerHTML = cleanTheme === "dark"
        ? '<i class="fa-solid fa-moon" aria-hidden="true"></i>'
        : '<i class="fa-solid fa-sun" aria-hidden="true"></i>';
      btn.setAttribute("aria-pressed", cleanTheme === "light" ? "true" : "false");
    }
  };

  applyThemeUI(state.theme);
  if (!btn) return;
  btn.addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    safeWriteStorage("rehab_theme", state.theme);
    applyThemeUI(state.theme);
  });
}

export function syncSidebarActiveNav(viewName) {
  const navTarget = (viewName === "roleplay" || viewName === "icf_board") ? "arena" : viewName;
  const items = document.querySelectorAll(".nav-item[data-target]");
  items.forEach(nav => {
    const isMatch = nav.getAttribute("data-target") === navTarget;
    nav.classList.toggle("active", isMatch);
    if (isMatch) nav.setAttribute("aria-current", "page");
    else nav.removeAttribute("aria-current");
  });
}

export function initNavigation() {
  const items = document.querySelectorAll(".nav-item[data-target]");
  items.forEach(item => {
    item.addEventListener("click", (e) => {
      e.preventDefault();
      const target = item.getAttribute("data-target");
      switchView(target);
    });
  });
}

/* ==========================================================================
   Milestone 8: 未完成面談的保護
   ========================================================================== */

/**
 * 這場面談是否**進行中且尚未入庫**（也就是離開就會永久失去）。
 *
 * 三個條件各自有其必要：
 *  1. activeSession 存在 —— 但它**不會**自己歸零（只在危險區重設時才回 null），
 *     所以單靠它會在做完一場面談後永遠為真，之後每次導覽都被誤攔。
 *  2. 尚未入庫 —— 入庫成功後寫入 vaultedAt。不改成把 activeSession 設為 null，
 *     因為報告頁與匯出仍要讀它，設 null 會弄壞既有流程。
 *  3. 有東西可失去 —— 剛進房間、一句話沒講、一個字沒寫時攔截，
 *     只會訓練同工無視警告。
 *
 * PRD OUT OF SCOPE 明訂「the counselor is warned but not rescued」：
 * 本函式的職責是**警告**，不是把草稿存起來。
 */
export function hasUnsavedInterview() {
  const s = state.activeSession;
  if (!s || s.vaultedAt) return false;
  const baseTurnCount = (s.branchMeta && Number.isFinite(s.branchMeta.branchUserIndex))
    ? s.branchMeta.branchUserIndex
    : 0;
  const hasTurns = Array.isArray(s.history) && s.history.length > baseTurnCount;
  const notes = s.notes || {};
  const hasNotes = !!((notes.soap || "").trim() || (notes.icf || "").trim());
  return hasTurns || hasNotes;
}

export const UNSAVED_INTERVIEW_WARNING =
  "本次面談尚未完成，離開會失去逐字對話與 SOAP／ICF 草稿，且無法復原。\n\n確定離開嗎？";

/**
 * 關閉分頁／重新整理／離開網站時的攔截。
 * 瀏覽器一律顯示自己的標準措辭，不接受自訂文字，因此不嘗試傳字串。
 * 述詞不成立時完全不介入，一般瀏覽不受任何影響。
 */
/**
 * 放棄一場未入庫的面談。同工已經確認過，內容確實失去 ——
 * 清掉記憶體副本，讓述詞回到 false，不再對一場已結束的面談重複發問。
 * 只清未入庫的：已入庫者報告頁與匯出仍要讀 activeSession。
 */
export function discardActiveInterview() {
  if (state.activeSession && !state.activeSession.vaultedAt) {
    state.activeSession = null;
  }
}

export function initUnsavedInterviewGuard() {
  window.addEventListener("beforeunload", (e) => {
    if (!hasUnsavedInterview()) return;
    e.preventDefault();
    e.returnValue = "";
  });
}

/**
 * @param {string} viewName
 * @param {{ skipUnsavedGuard?: boolean }} [opts]
 * @returns {boolean} false = 被未完成面談的守衛攔下，畫面未變更
 */
export function switchView(viewName, opts = {}) {
  // Milestone 8：應用內離開的攔截。放在 switchView 內部這一個位置，
  // 十一個呼叫點自動全部受保護；只有三處顯式豁免（語系重繪、放棄返回、
  // 離線無劇本面板），理由見 plan/08 §3.3。
  // viewName !== state.activeView：已在房間中又點同一項不算離開。
  if (!opts.skipUnsavedGuard && viewName !== state.activeView && hasUnsavedInterview()) {
    if (!confirm(UNSAVED_INTERVIEW_WARNING)) return false;
    // 同工已確認放棄 —— 這場面談就此結束，內容確實失去。
    // 必須在此清掉，否則 activeSession 會帶著已放棄的草稿留在記憶體裡，
    // 讓之後**每一次**導覽與關分頁都再問一次同一個問題。
    discardActiveInterview();
  }

  state.activeView = viewName;
  syncSidebarActiveNav(viewName);
  const mount = document.getElementById("content-view-mount");
  const title = document.getElementById("view-title");
  const subtitle = document.getElementById("view-subtitle");
  
  if (!mount || !title || !subtitle) return false;
  
  // Stop ongoing voice recording, TTS playback, and pending async tasks if switching views
  stopRecording();
  if (typeof window !== "undefined" && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
  if (state.activeAudioElement) {
    try {
      state.activeAudioElement.pause();
      state.activeAudioElement.currentTime = 0;
    } catch (e) {}
    state.activeAudioElement = null;
  }
  if (state.activeTurnAbortController) {
    try { state.activeTurnAbortController.abort(); } catch (e) {}
    state.activeTurnAbortController = null;
  }
  state.isSubmitting = false;

  // 核心安全修復：切換視圖時清除盲盒轉場與個案合成計時器，防止背景異步任務洩漏或劫持視圖
  if (state.mysteryTimeoutId) {
    clearTimeout(state.mysteryTimeoutId);
    state.mysteryTimeoutId = null;
  }
  if (state.generatorIntervalId) {
    clearInterval(state.generatorIntervalId);
    state.generatorIntervalId = null;
  }
  if (state.coTimerIntervalId) {
    clearInterval(state.coTimerIntervalId);
    state.coTimerIntervalId = null;
  }

  // Play audio synth click
  AudioSynth.playClick();
  window.scrollTo({ top: 0, left: 0, behavior: "auto" });

  const VIEW_HEADERS = {
    dashboard: () => [t("dashboard_welcome"), t("dashboard_subtitle")],
    theory: () => [
      "理論自學中心 (Theory Hub)",
      "深入掌握 ACT、MI 及 ICF 核心框架，結合香港職業復康實務範例。"
    ],
    arena: () => [
      "本地化模擬個案實戰 Arena",
      "選擇經典個案，或以 AI 生成專屬的香港職業復康模擬情境。"
    ],
    "co-learning": () => [
      "小組協同研討室 (Co-Learning Studio)",
      "與同工一同剖析個案，就關鍵對話轉折進行討論與抉擇。"
    ],
    analytics: () => [
      "學習分析與歷程 (Analytics)",
      "追蹤你的自學進度，以及在模擬輔導中所展現的能力雷達圖。"
    ],
    settings: () => [
      "系統與語音設定 (Settings)",
      "配置 Gemini API 金鑰、微調廣東話語音輸出，實現最佳體驗。"
    ]
  };

  if (VIEW_HEADERS[viewName]) {
    const [hTitle, hSub] = VIEW_HEADERS[viewName]();
    title.textContent = hTitle;
    subtitle.textContent = hSub;
  }

  const navSeq = ++activeNavSeq;
  const viewEntry = registeredViews[viewName];

  const runRenderSync = (renderFn) => {
    // Milestone 8 補完：任一 render 函式拋錯時，此前 innerHTML 從未被賦值，
    // 於是**標題換了、內容還是上一頁** —— 實測出現過「標題：學習分析與歷程」
    // 配設定頁畫面，比空白更容易讓同工誤判（ARCHITECTURE §7 D33）。
    try {
      renderFn(mount);
    } catch (err) {
      console.error(`[RehabCounselor] 「${viewName}」渲染失敗：`, err);
      renderViewFailure(mount, viewName, err);
    }
    // Milestone 8：降級狀態的常駐橫幅置於內容區最上方。
    renderVaultDegradedBanner();
  };

  if (typeof viewEntry === "function") {
    runRenderSync(viewEntry);
  } else if (viewEntry && typeof viewEntry.load === "function") {
    viewEntry.load()
      .then((renderFn) => {
        if (typeof renderFn !== "function") {
          throw new Error(`模組「${viewName}」未匯出有效渲染函式。`);
        }
        registeredViews[viewName] = renderFn;
        if (navSeq !== activeNavSeq || state.activeView !== viewName) return;
        runRenderSync(renderFn);
      })
      .catch((err) => {
        if (navSeq !== activeNavSeq || state.activeView !== viewName) return;
        console.error(`[RehabCounselor] 「${viewName}」模組載入失敗：`, err);
        renderViewFailure(mount, viewName, err);
        renderVaultDegradedBanner();
      });
  } else {
    renderVaultDegradedBanner();
  }

  return true;
}

/* ==========================================================================
   View 1: Dashboard
   ========================================================================== */
