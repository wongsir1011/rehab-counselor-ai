// RehabCounselor AI - Central Reactive Store & Static Chrome Helpers
import { MOCK_CASES, TRANSLATIONS } from "../data/mockData.js";
import { normalizeGeminiModel } from "../services/geminiService.js";
import { sanitizeUserName, safeReadStorageJSON, safeWriteStorage } from "../utils/sanitize.js";
import { normalizeVoiceInputMode } from "./multimodalAudio.js";

export const state = {
  activeView: "dashboard",
  theme: "dark",
  apiKey: localStorage.getItem("rehab_gemini_api_key") || "",
  selectedModel: normalizeGeminiModel(localStorage.getItem("rehab_selected_model")),
  userName: sanitizeUserName(localStorage.getItem("rehab_user_name") || ""),
  // ADR-0005：自定義個案改由 IndexedDB 保險箱提供，於 hydrateVault() 於開機時非同步注入。
  // 此處僅同步載入內建個案，讓 module 頂層初始化維持同步。
  cases: [...MOCK_CASES],
  // 面談歷史的記憶體權威副本。IndexedDB 是持久層，此陣列供所有同步渲染函式讀取，
  // 讓 6000+ 行既有渲染碼不必改成 async。
  historySessions: [],
  // Milestone 12 / D26：逐題作答紀錄的記憶體權威副本（持久化於 IndexedDB practice_attempts）
  practiceAttempts: [],
  vaultMode: "indexeddb", // "indexeddb" | "localstorage-fallback"
  // Milestone 8：目前模式的**成因**。null 代表正常。
  // "unavailable" = 真的用不了（無痕模式等）；"blocked" = 其他分頁佔用；
  // "timeout" = 沒有回應；"error" = 讀取出錯。
  // 分開記錄的理由：後三者的紀錄其實還在保險箱裡，若與 "unavailable" 共用一句
  // 「不可用」，同工會合理地以為資料沒了 —— 那是本平台最不該給的錯誤印象。
  vaultDegradedReason: null,
  vaultReady: false,
  activeCase: null,
  activeSession: null, // { history: [], notes: { soap: "", icf: "" }, report: null }
  miGameScore: 0,
  miGameIndex: 0,
  activeTheoryTab: "act",
  activeTheorySubTab: "info", // "info", "flashcards", "test"
  activeHexaNode: "acceptance",
  voices: [],
  selectedVoiceName: localStorage.getItem("rehab_selected_voice") || "",
  ttsEngine: localStorage.getItem("rehab_tts_engine") || "system", // "system", "minimax-global", "minimax-cn"
  minimaxApiKey: localStorage.getItem("rehab_minimax_api_key") || "",
  minimaxGroupId: localStorage.getItem("rehab_minimax_group_id") || "",
  minimaxMaleTimbre: localStorage.getItem("rehab_minimax_male_timbre") || "cantonese_male",
  minimaxFemaleTimbre: localStorage.getItem("rehab_minimax_female_timbre") || "cantonese_female",
  activeAudioElement: null,
  quoteIntervalId: null,     // 追蹤激勵金句定時器
  mysteryTimeoutId: null,    // 追蹤盲盒轉場定時器
  generatorIntervalId: null, // 追蹤個案合成進度定時器（切換視圖時清除）
  coHideAnswers: true,       // Phase 3 Item 6：小組研討室預設先隱藏參考方向，由帶領者一鍵揭曉
  coProjectorFocus: false,   // Phase 3 Item 6：投影大字聚焦模式
  coTimerIntervalId: null,   // Phase 3 Item 6：現場討論計時器（切換視圖時清除）
  isSubmitting: false,       // 防止面談連點並發送出競態
  activeTurnAbortController: null,
  minimaxWorkingConfig: null, // 快取已驗證有效的 MiniMax 端點組合
  // Phase 4: Local Storage and STT State
  unlockedAchievements: (() => {
    const parsed = safeReadStorageJSON("rehab_unlocked_achievements", []);
    return Array.isArray(parsed) ? parsed.filter(a => typeof a === "string") : [];
  })(),
  // Milestone 7 §3.7：對帳收回的徽章數；>0 時徽章牆顯示一次說明。非持久狀態。
  achievementsReconciledCount: 0,
  // Milestone 7 / D7：completedCasesCount 與 completedCaseIds 已移除。
  // 兩者是 sessions object store 的平行副本，違反 SSOT；前者零讀取點，後者
  // 唯一讀取點（實戰特工徽章）改用 computeCounselorRecord().distinctCaseIds。
  isRecording: false,
  recognition: null,
  voiceInputMode: normalizeVoiceInputMode(localStorage.getItem("rehab_voice_input_mode")),
  mediaRecorder: null,
  recordingTimerId: null,
  recordingStartedAt: 0,
  recordingAborted: false,
  fftOwnsStream: false,
  recognitionLang: localStorage.getItem("rehab_recognition_lang") || (() => {
    const ua = navigator.userAgent.toLowerCase();
    const isSafari = ua.includes("safari") && !ua.includes("chrome") && !ua.includes("chromium") && !ua.includes("android");
    // Safari 使用 Apple 本地語音引擎，zh-Hant-HK 即可完美識別廣東話。
    // Chrome 使用 Google 雲端語音引擎，zh-HK 容易被 Google 賬號偏好覆寫為普通話；
    // 改用 yue-Hant-HK 明確指定粵語聲學模型，大幅改善 Chrome 廣東話識別準確度。
    return isSafari ? "zh-Hant-HK" : "yue-Hant-HK";
  })(),
  locale: "zh-HK",
  isSpeechMuted: localStorage.getItem("rehab_speech_muted") === "true",
  soundEnabled: localStorage.getItem("rehab_sound_enabled") !== "false",
  speechUtteranceRefs: new Set(),
  theoryProgress: (() => {
    const local = localStorage.getItem("rehab_theory_progress");
    let parsed = null;
    if (local) {
      try { parsed = JSON.parse(local); } catch (e) { parsed = null; }
    }
    // 一律經過正規化 —— 舊版在此直接回傳解析結果，"{}" 就這樣進了 state。
    return normalizeTheoryProgress(parsed);
  })()
};

/**
 * theoryProgress 的形狀正規化。
 *
 * 此前 state 初始化與 refreshStateFromLocalStorage() 各自帶一份完整預設，
 * 但兩者都只在**鍵不存在**時才套用 —— 存著 "{}" 或殘缺物件時原樣回傳，
 * 於是 state.theoryProgress.act 成為 undefined，儀表板與分析頁存取
 * .act.info 立刻拋錯、整頁空白（ARCHITECTURE §7 D33）。
 *
 * ⚠️ 這是**補齊，不是重置**：既有的 true 一律保留，只補上缺失的鍵。
 *
 * 註：escHtml() 與 sanitizeImportedCase() 已抽離至 src/utils/sanitize.js，
 * 由基因碼匯入、保險箱備份還原與渲染層共用同一套安全防線（SSOT / ADR-0010）。
 */
export function normalizeTheoryProgress(raw) {
  // ⚠️ 模組與步驟清單刻意放在函式**內部**：state 物件的初始化會呼叫本函式，
  //    而 state 在檔案中的位置早於此處。函式宣告會 hoist，`const` 不會 ——
  //    放在外層會踩到 TDZ，整個模組載入即失敗（建置時實際發生過）。
  const modules = ["act", "mi", "icf"];
  const steps = ["info", "flashcards", "test"];
  const src = (raw && typeof raw === "object" && !Array.isArray(raw)) ? raw : {};
  const out = {};
  for (const m of modules) {
    const mod = (src[m] && typeof src[m] === "object") ? src[m] : {};
    out[m] = {};
    for (const step of steps) out[m][step] = !!mod[step];
  }
  return out;
}

// Web Audio API Synth Sound System

export function t(key) {
  if (TRANSLATIONS && TRANSLATIONS[state.locale] && TRANSLATIONS[state.locale][key]) {
    return TRANSLATIONS[state.locale][key];
  }
  if (TRANSLATIONS && TRANSLATIONS["zh-HK"] && TRANSLATIONS["zh-HK"][key]) {
    return TRANSLATIONS["zh-HK"][key];
  }
  return key;
}

export function saveTheoryProgress() {
  // 寫出前正規化：讓 localStorage 內的殘缺值逐次自我修復，
  // 而不是把殘缺形狀一直傳下去。
  state.theoryProgress = normalizeTheoryProgress(state.theoryProgress);
  safeWriteStorage("rehab_theory_progress", JSON.stringify(state.theoryProgress));
}

export function updateStaticUIStrings() {
  const sidebarItems = document.querySelectorAll(".nav-links .nav-item[data-target]");
  sidebarItems.forEach(item => {
    const target = item.getAttribute("data-target");
    let iconClass = "";
    if (target === "dashboard") iconClass = "fa-gauge-high";
    else if (target === "theory") iconClass = "fa-book-open";
    else if (target === "arena") iconClass = "fa-user-ninja";
    else if (target === "co-learning") iconClass = "fa-people-group";
    else if (target === "analytics") iconClass = "fa-chart-line";
    item.innerHTML = `<i class="fa-solid ${iconClass}"></i> ${t(target)}`;
  });
  
  const settingsItem = document.querySelector(".nav-footer .nav-item[data-target='settings']");
  if (settingsItem) {
    settingsItem.innerHTML = `<i class="fa-solid fa-sliders"></i> ${t("settings")}`;
  }

  const logoTextPara = document.querySelector(".logo-text p");
  if (logoTextPara) {
    logoTextPara.textContent = "復康培訓平台";
  }

  const namePara = document.querySelector(".user-info .name");
  const rolePara = document.querySelector(".user-info .role");
  if (namePara) {
    const baseName = "職業復康同工";
    if (state.userName) {
      namePara.textContent = `${baseName} (${state.userName})`;
    } else {
      namePara.textContent = baseName;
    }
  }
  if (rolePara) rolePara.textContent = "香港復康會中心";

  updateApiBadge();
}


// 內建個案 id。自定義個案 = state.cases 扣除這些。
// 註：舊版此處硬編碼為 ["case_01".."case_04"]，遺漏了後來新增的三個內建個案，
// 導致它們被誤當自定義個案存入保險箱，開機後與 MOCK_CASES 重複出現兩次。
export const BUILTIN_CASE_IDS = new Set(MOCK_CASES.map(c => c.id));

export function updateApiBadge() {
  const badge = document.getElementById("api-status-badge");
  if (!badge) return;
  if (state.apiKey) {
    badge.textContent = "AI 在線模式";
    badge.className = "tag tag-green";
  } else {
    badge.textContent = "離線體驗模式 (免金鑰)";
    badge.className = "tag tag-purple";
  }
}
