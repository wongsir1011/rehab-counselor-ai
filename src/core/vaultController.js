// RehabCounselor AI - Vault Hydration, Persistence & Backup Controller (ADR-0005 / M8 / M9)
import { MOCK_CASES } from "../data/mockData.js";
import { normalizeGeminiModel } from "../services/geminiService.js";
import { RehabCounselorDB, classifyVaultError } from "../utils/db.js";
import { sanitizeUserName, sanitizePracticeAttempt, safeWriteStorage, normalizeKeyStorageMode } from "../utils/sanitize.js";
import { encryptBackupJSON, decryptBackupJSON, isEncryptedVaultEnvelope } from "../utils/vaultCrypto.js";
import { state, BUILTIN_CASE_IDS, normalizeTheoryProgress, updateStaticUIStrings, updateApiBadge } from "./state.js";
import { AudioSynth } from "./audioSynth.js";
import { normalizeVoiceInputMode } from "./multimodalAudio.js";

export function getCustomCases() {
  return state.cases.filter(c => c && !BUILTIN_CASE_IDS.has(c.id));
}

/** 把目前的自定義個案寫入保險箱。降級模式下退回 localStorage。 */
export async function persistCustomCases() {
  const customCases = getCustomCases();
  if (state.vaultMode === "localstorage-fallback") {
    try {
      localStorage.setItem("rehab_custom_cases", JSON.stringify(customCases));
    } catch (e) {
      console.error("[Vault] localStorage 降級寫入自定義個案失敗：", e);
    }
    return;
  }
  try {
    for (const c of customCases) {
      if (c && c.id) await RehabCounselorDB.saveCustomCase(c);
    }
  } catch (e) {
    console.error("[Vault] 自定義個案寫入 IndexedDB 失敗：", e);
  }
}

/**
 * Milestone 12 / D26：把逐題練習紀錄寫入保險箱（先寫入，成功才收進記憶體，遵守 ADR-0009）。
 */
export async function persistPracticeAttempt(rawAttempt) {
  const attempt = sanitizePracticeAttempt({
    id: `attempt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    ...rawAttempt
  });
  if (!attempt) return { ok: false, reason: "練習紀錄格式無效" };

  if (state.vaultMode === "localstorage-fallback") {
    const candidate = [...state.practiceAttempts, attempt];
    const ok = safeWriteStorage("rehab_practice_attempts", JSON.stringify(candidate));
    if (ok) state.practiceAttempts = candidate;
    return { ok, reason: ok ? null : "本機降級儲存寫入失敗" };
  }

  try {
    const ok = await RehabCounselorDB.savePracticeAttempt(attempt);
    if (ok) state.practiceAttempts.push(attempt);
    return { ok, reason: ok ? null : "保險箱拒絕寫入練習紀錄" };
  } catch (err) {
    console.warn("[Vault] 寫入練習紀錄失敗：", err);
    return { ok: false, reason: (err && err.message) || String(err) };
  }
}

/** 把一場完成的面談寫入保險箱，並同步更新記憶體副本。 */
/**
 * 把一場完成的面談寫入保險箱。
 *
 * @returns {Promise<{ ok: boolean, reason: string|null }>}
 *   ok=false 時呼叫端**必須**據實告知同工，且不得聲稱已存入 ——
 *   PRD：「the interface must never claim a draft is saved or backed up when it is not」。
 *   此前本函式回傳 undefined，成敗只以 alert 表達，畫面照樣寫「已存入保險箱」。
 */
export async function persistCompletedSession(session) {
  // Milestone 9 / C1：**先持久化，成功才收進記憶體**。
  //
  // 舊版第一行就 unshift，寫入失敗也不回滾，於是 state.historySessions 含有
  // 保險箱裡不存在的紀錄。連帶後果不只是儀表板數字虛高 —— 徽章判定也讀這個
  // 陣列，因此寫入失敗仍會發出「初試啼聲」，而徽章存在 localStorage 是持久的：
  // 重載後保險箱 0 筆、歷史 0 張，徽章卻仍「已解鎖」，且對帳旗標已寫入不會再跑。
  //
  // 這同時是 PRD Data Ownership 那條原則套用到寫入路徑：
  // 「must verify records landed before removing the old copy」——
  // 先確認落地，才讓介面把它當成既有紀錄。
  const result = await writeSessionToVault(session);
  if (result.ok) state.historySessions.unshift(session);
  return result;
}

/**
 * 純寫入 —— 不動記憶體副本。
 * 與 persistCompletedSession 分開，是為了讓「重試寫入」不會把同一場面談
 * 再 unshift 進 state.historySessions 一次（那會在儀表板上變成兩場）。
 * 保險箱仍是唯一權威歸屬；這裡只是把同一筆再送一次。
 */
export async function writeSessionToVault(session) {
  if (state.vaultMode === "localstorage-fallback") {
    try {
      // ⚠️ 不可寫 state.historySessions —— 呼叫端現在**在成功之後**才把 session
      //    放進去，此刻它還不在陣列裡。先組出候選內容再寫，寫成功才由呼叫端更新記憶體。
      const candidate = [session, ...state.historySessions];
      localStorage.setItem("rehab_sessions_history", JSON.stringify(candidate));
      return { ok: true, reason: null };
    } catch (e) {
      console.error("[Vault] localStorage 降級寫入面談紀錄失敗（可能已超出配額）：", e);
      return { ok: false, reason: "本機儲存空間已滿（降級模式受 5MB 配額限制）。" };
    }
  }


  try {
    const ok = await RehabCounselorDB.saveSession(session);
    if (ok) return { ok: true, reason: null };
    console.error("[Vault] 面談紀錄寫入 IndexedDB 失敗：", session.id);
    return { ok: false, reason: "保險箱拒絕了這次寫入（可能是儲存空間不足或資料庫異常）。" };
  } catch (err) {
    // 逾時／阻擋／中止會走到這裡（isVaultSignal 為真時 db.js 會上拋）。
    console.error("[Vault] 面談紀錄寫入保險箱時發生錯誤：", err);
    return { ok: false, reason: (err && err.message) || String(err) };
  }
}

/** localStorage 唯讀降級：IndexedDB 完全不可用時（如 Safari 無痕模式）沿用舊資料。 */
export function hydrateFromLocalStorageFallback(reason) {
  state.vaultMode = "localstorage-fallback";
  state.vaultDegradedReason = reason || "unavailable";
  try {
    const s = JSON.parse(localStorage.getItem("rehab_sessions_history") || "[]");
    state.historySessions = Array.isArray(s) ? s : [];
  } catch (e) {
    state.historySessions = [];
  }
  try {
    const c = JSON.parse(localStorage.getItem("rehab_custom_cases") || "[]");
    if (Array.isArray(c) && c.length > 0) {
      state.cases = [...c.filter(x => x && !BUILTIN_CASE_IDS.has(x.id)), ...MOCK_CASES];
    }
  } catch (e) {
    // 忽略異常自定義個案資料，沿用內建個案庫
  }
  try {
    const p = JSON.parse(localStorage.getItem("rehab_practice_attempts") || "[]");
    state.practiceAttempts = Array.isArray(p) ? p.map(sanitizePracticeAttempt).filter(Boolean) : [];
  } catch (e) {
    state.practiceAttempts = [];
  }
}

/**
 * 開機時把保險箱內容讀入記憶體。必須在首次 switchView() 之前 await 完成。
 * IndexedDB 不可用時大聲降級並在 UI 明示，絕不靜默顯示空白歷史令同工誤以為資料遺失。
 */
export async function hydrateVault() {
  // Milestone 8：本函式的每一條路徑都必須結束。db.js 已把所有等待包上界限，
  // 這裡負責把失敗翻譯成「同工看得懂的降級原因」並讓開機繼續。
  // 開機一旦卡在這裡不返回，switchView("dashboard") 就永遠不會執行 ——
  // 那正是 PRD「Degradation Honesty」禁止的「indefinite loading state」。
  const probe = await RehabCounselorDB.probe();
  if (!probe.available) {
    console.warn(`[Vault] 無法開啟 IndexedDB（${probe.reason}）：${probe.message}`);
    hydrateFromLocalStorageFallback(probe.reason);
    state.vaultReady = true;
    return;
  }

  try {
    const result = await RehabCounselorDB.migrateFromLocalStorage();
    if (result && result.migrated) {
      console.info(`[Vault] 已遷移 ${result.sessions} 場面談、${result.customCases} 個自定義個案至 IndexedDB，並釋放 localStorage 配額。`);
    }
  } catch (e) {
    // 遷移失敗時 localStorage 原始資料仍完整保留（db.js 先驗證後刪除），
    // 因此直接降級唯讀，資料不會遺失。
    console.error("[Vault] localStorage → IndexedDB 遷移失敗，降級至 localStorage 唯讀模式：", e);
    hydrateFromLocalStorageFallback(vaultReasonFromError(e));
    state.vaultReady = true;
    return;
  }

  try {
    const [sessions, customCases, practiceAttempts] = await Promise.all([
      RehabCounselorDB.getAllSessions(),
      RehabCounselorDB.getAllCustomCases(),
      RehabCounselorDB.getAllPracticeAttempts()
    ]);
    state.historySessions = sessions;
    state.cases = [...customCases.filter(c => c && !BUILTIN_CASE_IDS.has(c.id)), ...MOCK_CASES];
    state.practiceAttempts = Array.isArray(practiceAttempts) ? practiceAttempts : [];
    state.vaultMode = "indexeddb";
    state.vaultDegradedReason = null;
  } catch (e) {
    console.error("[Vault] 讀取 IndexedDB 失敗，降級至 localStorage 唯讀模式：", e);
    hydrateFromLocalStorageFallback(vaultReasonFromError(e));
  }
  state.vaultReady = true;
}

/**
 * 把 db.js 拋出的錯誤翻成 state.vaultDegradedReason 的取值。
 * 委派給 db.js 的 classifyVaultError() —— 分類邏輯只有一份，
 * 避免 probe() 與這裡各自演化後對同工說出矛盾的話。
 */
export function vaultReasonFromError(err) {
  return classifyVaultError(err);
}

/**
 * Milestone 8：降級狀態下要對同工說的話。
 * 關鍵區別 —— blocked／timeout 時**紀錄沒有遺失**，只是暫時讀不到；
 * unavailable 才是真的存不進去。說錯一句，同工就會以為自己的面談紀錄沒了。
 */
export function vaultDegradedNotice() {
  switch (state.vaultDegradedReason) {
    case "blocked":
      return {
        title: "另一個分頁正佔用本機儲存",
        body: "請關閉本平台的其他分頁，然後按「重試連線」。<strong>你的面談紀錄沒有遺失</strong>，只是目前讀不到。"
      };
    case "timeout":
      return {
        title: "本機儲存沒有回應",
        body: "<strong>你的面談紀錄沒有遺失</strong>，只是暫時讀不到。你可以先繼續使用其他功能，或按「重試連線」。"
      };
    case "error":
      return {
        title: "讀取本機儲存時發生錯誤",
        body: "<strong>你的面談紀錄應該仍在保險箱內</strong>，但這次讀取失敗。可以按「重試連線」，或到「系統設定 → 資料保險箱」匯出備份。"
      };
    case "version":
      return {
        title: "你開啟的是舊版程式",
        body: "保險箱的格式比目前程式新，通常是瀏覽器快取了舊版本。<strong>你的面談紀錄沒有遺失。</strong>請強制重新整理（Mac 按 Cmd+Shift+R，Windows 按 Ctrl+F5）載入最新版本。"
      };
    case "unavailable":
    default:
      return {
        title: "本機儲存不可用",
        body: "可能是無痕瀏覽視窗。新紀錄只能暫存於小容量儲存（5MB 上限），而且無法執行備份還原。改用一般瀏覽視窗開啟即可恢復。"
      };
  }
}

/**
 * 還原備份後，把已寫回 localStorage 的小型進度/設定重新讀入 state。
 * state 各欄位是在 module 載入時一次性初始化的，不重讀就會停留在還原前的舊值。
 */
export function refreshStateFromLocalStorage() {
  const readJSON = (key, fallback) => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  };

  state.userName = sanitizeUserName(localStorage.getItem("rehab_user_name") || "");
  const restoredAch = readJSON("rehab_unlocked_achievements", []);
  state.unlockedAchievements = Array.isArray(restoredAch) ? restoredAch.filter(a => typeof a === "string") : [];
  // 還原備份後可能寫回殘缺形狀（舊備份含 theoryProgress: {}），故同樣正規化。
  state.theoryProgress = normalizeTheoryProgress(readJSON("rehab_theory_progress", null));

  // Milestone 12 / D22：單一語言（香港繁體中文 zh-HK），還原舊備份時不切回未翻譯語系
  state.locale = "zh-HK";
  state.theme = localStorage.getItem("rehab_theme") === "light" ? "light" : "dark";
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.setAttribute("data-theme", state.theme);
    const themeBtn = document.getElementById("theme-toggle-btn");
    if (themeBtn) {
      themeBtn.innerHTML = state.theme === "dark"
        ? '<i class="fa-solid fa-moon" aria-hidden="true"></i>'
        : '<i class="fa-solid fa-sun" aria-hidden="true"></i>';
    }
  }
  state.selectedModel = normalizeGeminiModel(localStorage.getItem("rehab_selected_model"));
  state.keyStorageMode = normalizeKeyStorageMode(localStorage.getItem("rehab_key_storage_mode"));
  state.ttsEngine = localStorage.getItem("rehab_tts_engine") || "system";
  state.selectedVoiceName = localStorage.getItem("rehab_selected_voice") || "";
  state.recognitionLang = localStorage.getItem("rehab_recognition_lang") || state.recognitionLang;
  state.voiceInputMode = normalizeVoiceInputMode(localStorage.getItem("rehab_voice_input_mode"));
  state.isSpeechMuted = localStorage.getItem("rehab_speech_muted") === "true";
  state.soundEnabled = localStorage.getItem("rehab_sound_enabled") !== "false";
  state.minimaxMaleTimbre = localStorage.getItem("rehab_minimax_male_timbre") || "cantonese_male";
  state.minimaxFemaleTimbre = localStorage.getItem("rehab_minimax_female_timbre") || "cantonese_female";
  // 註：API 金鑰蓄意不在備份範圍內，因此不重讀，維持目前工作階段設定。
}

/**
 * 匯出全量保險箱備份為 JSON（或 Web Crypto AES-256-GCM 加密 `.enc.json`）。
 * 所有匯出格式均蓄意排除 API 金鑰（見 db.js EXPORTABLE_SETTINGS）。
 */
export async function downloadVaultBackup({ encrypted = false, passphrase = "" } = {}) {
  try {
    const json = state.vaultMode === "indexeddb"
      ? await RehabCounselorDB.exportFullBackupJSON()
      : RehabCounselorDB.buildBackupJSON(state.historySessions, getCustomCases(), state.practiceAttempts);

    const outputPayload = encrypted
      ? await encryptBackupJSON(json, passphrase)
      : json;

    const blob = new Blob([outputPayload], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const d = new Date();
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    a.download = encrypted
      ? `RehabCounselor_Vault_Encrypted_${stamp}.enc.json`
      : `RehabCounselor_Vault_${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
  } catch (e) {
    console.error("[Vault] 匯出備份失敗：", e);
    if (!encrypted) {
      alert(`匯出備份失敗：${e.message}`);
      return false;
    }
    throw e;
  }
}

export function inspectBackupFileText(text) {
  return { encrypted: isEncryptedVaultEnvelope(text) };
}

/** 由使用者選定的 JSON 或加密 `.enc.json` 檔覆蓋式還原保險箱。 */
export async function restoreVaultBackup(file, { preReadText = null, passphrase = null, returnDetails = false } = {}) {
  const fail = (code, message) => {
    if (returnDetails) return { ok: false, code, message };
    alert(message);
    return false;
  };

  if (state.vaultMode !== "indexeddb") {
    return fail(
      "VAULT_UNAVAILABLE",
      "⚠️ 目前 IndexedDB 不可用（可能為無痕瀏覽模式），無法執行還原。\n請改用一般瀏覽視窗開啟本平台後再試。"
    );
  }

  let text = "";
  try {
    text = typeof preReadText === "string" ? preReadText : await file.text();
  } catch (e) {
    return fail("READ_ERROR", `無法讀取備份檔案：${e.message}`);
  }

  let plaintext = text;
  if (isEncryptedVaultEnvelope(text)) {
    if (!passphrase) {
      return fail("NEEDS_PASSPHRASE", "此為加密備份檔，請先輸入解密密碼。");
    }
    try {
      plaintext = await decryptBackupJSON(text, passphrase);
    } catch (e) {
      return fail(e?.code || "DECRYPT_FAILED", e?.message || "解密失敗，請檢查密碼是否正確。");
    }
  }

  if (!confirm("⚠️ 覆蓋式還原\n\n此操作會先清空目前保險箱內的所有面談紀錄與自定義個案，再寫入備份檔內容。\n\n目前尚未備份的資料將會遺失。確定繼續嗎？")) {
    return returnDetails ? { ok: false, cancelled: true } : false;
  }

  try {
    const result = await RehabCounselorDB.importFullBackupJSON(plaintext);
    // 還原後重新載入記憶體副本，並把小型設定重新讀入 state。
    await hydrateVault();
    refreshStateFromLocalStorage();
    updateStaticUIStrings();
    updateApiBadge();
    AudioSynth.playSuccess();
    alert(`✅ 還原成功：${result.sessions} 場面談紀錄、${result.customCases} 個自定義個案、${result.practiceAttempts || 0} 筆練習紀錄已寫回保險箱。`);
    return returnDetails ? { ok: true, result } : true;
  } catch (e) {
    console.error("[Vault] 還原失敗：", e);
    AudioSynth.playError();
    return fail("IMPORT_ERROR", `還原失敗：${e.message}`);
  }
}
