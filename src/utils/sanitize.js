// RehabCounselor AI - Shared Sanitization, Escaping & Safe Storage Primitives
// SSOT for untrusted-content defence (ADR-0010) across gene-code import,
// IndexedDB backup restore, AI responses, and DOM rendering.

/**
 * Pure-string HTML escape safe for both element content and quoted HTML attributes.
 */
export function escHtml(v) {
  return String(v == null ? "" : v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Restrict avatar values to short plain text / emoji, stripping any HTML/markup characters.
 */
export function sanitizeAvatar(avatar, gender = "", age = null) {
  const isFemale = gender === "女" || gender === "Female";
  const numericAge = typeof age === "number" ? age : parseInt(age, 10);
  const isSenior = Number.isFinite(numericAge) && numericAge >= 50;
  const fallback = isFemale ? (isSenior ? "👵" : "👩") : (isSenior ? "👴" : "👨");

  if (typeof avatar !== "string") return fallback;
  const cleaned = avatar.trim();
  if (
    !cleaned ||
    cleaned.length > 8 ||
    /[<>"'`\/\\]/.test(cleaned) ||
    /https?:|\.com|\.png|\.jpg|\.svg/i.test(cleaned)
  ) {
    return fallback;
  }
  return cleaned;
}

/**
 * Sanitize counselor display name persisted in localStorage / backup JSON.
 */
export function sanitizeUserName(raw) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 80);
}

/**
 * Clamp a score to a finite integer in [0, 100], or null if invalid.
 */
export function clampScore(val) {
  const num = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(num)) return null;
  return Math.min(100, Math.max(0, Math.round(num)));
}

/**
 * Validate and sanitize a clinical evaluation report object.
 * Returns null if absent or structurally invalid.
 */
export function sanitizeReport(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (!raw.scores || typeof raw.scores !== "object" || Array.isArray(raw.scores)) return null;

  const empathy = clampScore(raw.scores.empathy);
  const changeTalk = clampScore(raw.scores.changeTalk);
  const actFlexibility = clampScore(raw.scores.actFlexibility);
  const icfAccuracy = clampScore(raw.scores.icfAccuracy);
  const actionPlanning = clampScore(raw.scores.actionPlanning);

  if (
    empathy === null ||
    changeTalk === null ||
    actFlexibility === null ||
    icfAccuracy === null ||
    actionPlanning === null
  ) {
    return null;
  }

  return {
    scores: {
      empathy,
      changeTalk,
      actFlexibility,
      icfAccuracy,
      actionPlanning
    },
    summary: typeof raw.summary === "string" ? raw.summary : ""
  };
}

/**
 * Rebuild an imported/restored case from a strict field allow-list.
 * Drops unknown keys (including __proto__), constrains avatar, and validates
 * icf_factors and roleplay_flow entries.
 */
export function sanitizeImportedCase(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;

  const STRING_FIELDS = [
    "id", "name", "gender", "health_condition", "diagnostic",
    "previous_job", "previous_job_zh", "emotional_state", "family",
    "welfare", "category", "initial_dialogue"
  ];
  const out = Object.create(null);

  for (const f of STRING_FIELDS) {
    if (typeof raw[f] === "string") out[f] = raw[f];
  }
  if (typeof raw.age === "number" && Number.isFinite(raw.age)) out.age = raw.age;
  else if (typeof raw.age === "string" && raw.age.trim()) out.age = raw.age.trim();

  out.avatar = sanitizeAvatar(raw.avatar, out.gender, out.age);

  if (Array.isArray(raw.icf_factors)) {
    out.icf_factors = raw.icf_factors
      .filter(x => x && typeof x === "object")
      .map(x => ({
        text: typeof x.text === "string" ? x.text : "",
        type: typeof x.type === "string" ? x.type : ""
      }))
      .filter(x => x.text);
  }

  if (Array.isArray(raw.roleplay_flow)) {
    out.roleplay_flow = raw.roleplay_flow
      .filter(x => x && typeof x === "object"
                && typeof x.ai_reply === "string" && x.ai_reply.trim()
                && typeof x.coach_hint === "string" && x.coach_hint.trim())
      .map(x => ({
        user: typeof x.user === "string" ? x.user : "",
        ai_reply: x.ai_reply,
        coach_hint: x.coach_hint
      }));
  }

  // M11 / D25：保留白名單化的風險披露設定，讓培訓主管可透過 JSON／基因碼匯入危機演練個案
  if (raw.risk_profile && typeof raw.risk_profile === "object" && !Array.isArray(raw.risk_profile)) {
    const rp = raw.risk_profile;
    const cleanedContacts = Array.isArray(rp.referral_contacts)
      ? rp.referral_contacts
          .filter(c => c && typeof c === "object" && typeof c.name === "string" && typeof c.phone === "string")
          .map(c => ({ name: c.name.trim(), phone: c.phone.trim() }))
          .filter(c => c.name && c.phone)
      : undefined;
    out.risk_profile = {
      category: typeof rp.category === "string" ? rp.category : "clinical_risk",
      label: typeof rp.label === "string" ? rp.label : "高風險臨床披露演練",
      warning: typeof rp.warning === "string" ? rp.warning : "",
      escalation_steps: Array.isArray(rp.escalation_steps)
        ? rp.escalation_steps.filter(s => typeof s === "string" && s.trim())
        : undefined,
      referral_contacts: cleanedContacts && cleanedContacts.length > 0 ? cleanedContacts : undefined
    };
  }

  return Object.assign({}, out);
}

/**
 * Internal allow-list cleaner for vocalFeedback inside session history (keeps sanitize.js zero-dependency).
 */
function sanitizeSessionVocalFeedback(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const clean = (v, maxLen) => (typeof v === "string"
    ? v.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen)
    : "");
  const tone = clean(raw.tone, 40);
  const pace = clean(raw.pace, 40);
  const empathyWarmth = clean(raw.empathyWarmth, 40);
  const observation = clean(raw.observation, 260);
  if (!tone && !pace && !empathyWarmth && !observation) return null;
  return { tone, pace, empathyWarmth, observation };
}

/**
 * Internal allow-list cleaner for branchMeta inside session records (keeps sanitize.js zero-dependency).
 */
function sanitizeSessionBranchMeta(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const branchTurnNumber = typeof raw.branchTurnNumber === "number" && Number.isFinite(raw.branchTurnNumber)
    ? Math.max(1, Math.round(raw.branchTurnNumber))
    : null;
  const branchUserIndex = typeof raw.branchUserIndex === "number" && Number.isFinite(raw.branchUserIndex)
    ? Math.max(0, Math.round(raw.branchUserIndex))
    : null;
  if (branchTurnNumber === null || branchUserIndex === null) return null;

  const clean = (v, maxLen) => (typeof v === "string"
    ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ").trim().slice(0, maxLen)
    : "");
  const originalUserText = clean(raw.originalUserText, 2000);
  const originalClientReply = clean(raw.originalClientReply, 2000);
  if (!originalUserText && !originalClientReply) return null;

  const out = {
    sourceSessionId: clean(raw.sourceSessionId, 120),
    branchTurnNumber,
    branchUserIndex,
    originalUserText,
    originalClientReply,
    originalCoachHint: clean(raw.originalCoachHint, 2000)
  };
  const retriedUserText = clean(raw.retriedUserText, 2000);
  const retriedClientReply = clean(raw.retriedClientReply, 2000);
  if (retriedUserText) out.retriedUserText = retriedUserText;
  if (retriedClientReply) out.retriedClientReply = retriedClientReply;
  return out;
}

/**
 * Rebuild a session record from a strict allow-list (used during backup restore).
 * Returns null if the record lacks a valid string id.
 */
export function sanitizeSessionRecord(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (typeof raw.id !== "string" || !raw.id.trim()) return null;

  const history = Array.isArray(raw.history)
    ? raw.history
        .filter(h => h && typeof h === "object" && typeof h.text === "string")
        .map(h => {
          const isUser = h.role === "user";
          const entry = {
            role: isUser ? "user" : "model",
            text: h.text
          };
          if (isUser) {
            if (h.inputMode === "audio") entry.inputMode = "audio";
            if (typeof h.audioDurationSec === "number" && Number.isFinite(h.audioDurationSec) && h.audioDurationSec > 0) {
              entry.audioDurationSec = Math.min(300, Math.max(1, Math.round(h.audioDurationSec)));
            }
            if (Array.isArray(h.promptModifiers)) {
              const mods = h.promptModifiers
                .filter(m => typeof m === "string" && m.trim())
                .slice(0, 10)
                .map(m => m.trim().slice(0, 300));
              if (mods.length > 0) entry.promptModifiers = mods;
            }
          } else {
            if (h.scripted === true) entry.scripted = true;
            if (typeof h.coachHint === "string" && h.coachHint.trim()) {
              entry.coachHint = h.coachHint;
            }
            const vf = sanitizeSessionVocalFeedback(h.vocalFeedback);
            if (vf) entry.vocalFeedback = vf;
          }
          return entry;
        })
    : [];

  const rawNotes = (raw.notes && typeof raw.notes === "object" && !Array.isArray(raw.notes))
    ? raw.notes
    : {};
  const branchMeta = sanitizeSessionBranchMeta(raw.branchMeta);

  const sanitizedSession = {
    id: raw.id.trim(),
    date: typeof raw.date === "string" ? raw.date : "",
    caseId: typeof raw.caseId === "string" ? raw.caseId : "",
    caseName: typeof raw.caseName === "string" ? raw.caseName : "未知個案",
    caseAvatar: sanitizeAvatar(raw.caseAvatar),
    caseDiagnostic: typeof raw.caseDiagnostic === "string" ? raw.caseDiagnostic : "",
    history,
    notes: {
      soap: typeof rawNotes.soap === "string" ? rawNotes.soap : "",
      icf: typeof rawNotes.icf === "string" ? rawNotes.icf : ""
    },
    report: sanitizeReport(raw.report)
  };
  if (branchMeta) sanitizedSession.branchMeta = branchMeta;
  return sanitizedSession;
}

/**
 * Format both SOAP and ICF notes for display so neither is hidden when both exist.
 */
export function formatSessionNotesForDisplay(notes, emptyFallback = "（本次面談未撰寫日誌記錄）") {
  const safeNotes = (notes && typeof notes === "object") ? notes : {};
  const soap = typeof safeNotes.soap === "string" ? safeNotes.soap.trim() : "";
  const icf = typeof safeNotes.icf === "string" ? safeNotes.icf.trim() : "";

  if (!soap && !icf) return emptyFallback;
  if (soap && !icf) return soap;
  if (!soap && icf) return `【ICF 復康評估】\n${icf}`;
  return `【SOAP 面談日誌】\n${soap}\n\n────────────────────────\n【ICF 復康評估】\n${icf}`;
}

/**
 * Fault-tolerant localStorage helpers so corrupted JSON or QuotaExceeded/SecurityError
 * can never crash module boot or interactive flows.
 */
export function safeReadStorageJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = JSON.parse(raw);
    return parsed == null ? fallback : parsed;
  } catch (e) {
    return fallback;
  }
}

export function safeWriteStorage(key, value) {
  try {
    localStorage.setItem(key, String(value));
    return true;
  } catch (e) {
    console.warn(`[Storage] 寫入 ${key} 失敗：`, e);
    return false;
  }
}

export function safeRemoveStorage(key) {
  try {
    localStorage.removeItem(key);
    return true;
  } catch (e) {
    console.warn(`[Storage] 移除 ${key} 失敗：`, e);
    return false;
  }
}

export const KEY_STORAGE_MODES = Object.freeze({
  LOCAL: "local",
  SESSION: "session"
});

export const SECRET_STORAGE_KEYS = Object.freeze([
  "rehab_gemini_api_key",
  "rehab_minimax_api_key",
  "rehab_minimax_group_id"
]);

export function normalizeKeyStorageMode(raw) {
  return raw === KEY_STORAGE_MODES.SESSION ? KEY_STORAGE_MODES.SESSION : KEY_STORAGE_MODES.LOCAL;
}

/**
 * Read sensitive API credentials (checks sessionStorage first, then localStorage).
 */
export function readSecretStorage(key) {
  try {
    if (typeof sessionStorage !== "undefined") {
      const sessVal = sessionStorage.getItem(key);
      if (typeof sessVal === "string" && sessVal.length > 0) return sessVal;
    }
  } catch (e) {}
  try {
    if (typeof localStorage !== "undefined") {
      const localVal = localStorage.getItem(key);
      if (typeof localVal === "string" && localVal.length > 0) return localVal;
    }
  } catch (e) {}
  return "";
}

/**
 * Write sensitive API credentials exclusively to the selected storage tier,
 * actively purging the other tier so switching to shared-device mode never leaves stale keys in localStorage.
 */
export function writeSecretStorage(key, value, mode = KEY_STORAGE_MODES.LOCAL) {
  const cleanMode = normalizeKeyStorageMode(mode);
  const str = String(value == null ? "" : value);
  if (cleanMode === KEY_STORAGE_MODES.SESSION) {
    safeRemoveStorage(key);
    try {
      if (typeof sessionStorage !== "undefined") {
        if (str) sessionStorage.setItem(key, str);
        else sessionStorage.removeItem(key);
        return true;
      }
    } catch (e) {
      console.warn(`[Storage] sessionStorage 寫入 ${key} 失敗：`, e);
      return false;
    }
    return false;
  }

  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(key);
    }
  } catch (e) {}
  return str ? safeWriteStorage(key, str) : safeRemoveStorage(key);
}

/**
 * Immediately purge all API keys & account IDs from both sessionStorage and localStorage.
 */
export function clearAllSecretStorage() {
  for (const key of SECRET_STORAGE_KEYS) {
    safeRemoveStorage(key);
    try {
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.removeItem(key);
      }
    } catch (e) {}
  }
}

/**
 * Normalize/sanitize theory progress flags from storage or backup payloads.
 */
export function sanitizeTheoryProgress(raw) {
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

const PRACTICE_KINDS = new Set(["mi_drill", "act_test", "icf_sandbox", "case_created"]);

/**
 * Validate and rebuild an item-level practice attempt record (M12 / D26).
 */
export function sanitizePracticeAttempt(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (typeof raw.id !== "string" || !raw.id.trim()) return null;
  if (typeof raw.kind !== "string" || !PRACTICE_KINDS.has(raw.kind)) return null;
  if (typeof raw.itemId !== "string" || !raw.itemId.trim()) return null;

  const score = Number.isFinite(Number(raw.score)) ? Number(raw.score) : 0;
  const maxScore = Number.isFinite(Number(raw.maxScore)) ? Number(raw.maxScore) : 0;

  return {
    id: raw.id.trim(),
    kind: raw.kind,
    itemId: raw.itemId.trim(),
    correct: !!raw.correct,
    score: Math.max(0, score),
    maxScore: Math.max(0, maxScore),
    timestamp: typeof raw.timestamp === "string" && raw.timestamp.trim()
      ? raw.timestamp.trim()
      : new Date().toISOString()
  };
}
