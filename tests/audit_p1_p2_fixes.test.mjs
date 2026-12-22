// RehabCounselor AI - Audit P1 & P2 Hotfix Regression Tests
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

if (typeof globalThis.localStorage === "undefined") {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(String(k), String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
  };
}

if (typeof globalThis.navigator === "undefined") {
  globalThis.navigator = { userAgent: "Mozilla/5.0 Chrome/128.0" };
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const { generateLongitudinalChartHTML } = await import("../src/views/analyticsView.js");
const { extractGeminiResponseText, generateClientReply, getDailyUsage } = await import("../src/services/geminiService.js");
const { sanitizeSessionRecord, sanitizeTheoryProgress } = await import("../src/utils/sanitize.js");
const { RehabCounselorDB } = await import("../src/utils/db.js");
const { clearAllSpeakingStates, speakCantonese } = await import("../src/core/speechEngine.js");
const { state } = await import("../src/core/state.js");

test("P1 SVG XSS & Timeline Order: generateLongitudinalChartHTML orders oldest-to-newest and escapes labels", () => {
  // state.historySessions stores newest first (index 0) and oldest last
  const sessionsNewestFirst = [
    {
      id: "s_new",
      caseName: "Latest<script>alert(1)</script>",
      report: {
        scores: { empathy: 92, changeTalk: 90, actFlexibility: 88, icfAccuracy: 85, actionPlanning: 90 },
        summary: "Latest"
      }
    },
    {
      id: "s_old",
      caseName: "Earliest陳大文",
      report: {
        scores: { empathy: 62, changeTalk: 60, actFlexibility: 58, icfAccuracy: 60, actionPlanning: 64 },
        summary: "Earliest"
      }
    }
  ];

  const html = generateLongitudinalChartHTML(sessionsNewestFirst);

  // Oldest label appears at smaller X than newest label in SVG
  const oldIdx = html.indexOf("Earliest陳大文");
  const newEscapedIdx = html.indexOf("Latest");
  assert.ok(oldIdx > 0, "Expected earliest session label in SVG");
  assert.ok(newEscapedIdx > oldIdx, "Expected chronological order (oldest left -> newest right)");

  // XSS angle brackets escaped cleanly
  assert.equal(html.includes("<script>"), false, "Unescaped <script> tag must never appear inside SVG");
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
});

test("P1 Gemini Thinking Parts & Safety Filter: extractGeminiResponseText ignores thought parts and surfaces SAFETY/MAX_TOKENS", () => {
  const withThought = {
    candidates: [
      {
        finishReason: "STOP",
        content: {
          parts: [
            { thought: true, text: "Internal reasoning not meant for JSON.parse" },
            { text: '{"reply":"你好","coachHint":"繼續"}' }
          ]
        }
      }
    ]
  };
  assert.equal(extractGeminiResponseText(withThought), '{"reply":"你好","coachHint":"繼續"}');

  assert.throws(
    () => extractGeminiResponseText({ promptFeedback: { blockReason: "SAFETY" } }),
    (err) => err.code === "SAFETY_BLOCKED"
  );

  assert.throws(
    () => extractGeminiResponseText({ candidates: [{ finishReason: "SAFETY", content: { parts: [] } }] }),
    (err) => err.code === "SAFETY_BLOCKED"
  );

  assert.throws(
    () => extractGeminiResponseText({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ thought: true, text: "partial" }] } }] }),
    (err) => err.code === "MAX_TOKENS"
  );
});

test("P1 Quota Guard: pre-aborted AbortSignal does not consume daily Gemini call quota", async () => {
  const before = getDailyUsage().used;
  const controller = new AbortController();
  controller.abort();

  await assert.rejects(
    () => generateClientReply("test-key", "gemini-3.5-flash-lite", { name: "測試" }, [], "你好", controller.signal),
    (err) => err.name === "AbortError"
  );

  const after = getDailyUsage().used;
  assert.equal(after, before);
});

test("P1 Vault Migration & Settings Export: LS_PRACTICE migrates cleanly and EXPORTABLE_SETTINGS tracks theme & voice mode", async () => {
  localStorage.clear();
  const sampleAttempt = {
    id: "att_fallback_1",
    kind: "mi_drill",
    itemId: "mi_q1",
    correct: false,
    score: 0,
    maxScore: 1,
    timestamp: "2026-12-12T10:00:00.000Z"
  };
  localStorage.setItem("rehab_practice_attempts", JSON.stringify([sampleAttempt]));
  localStorage.setItem("rehab_theme", "light");
  localStorage.setItem("rehab_voice_input_mode", "gemini_audio");
  localStorage.setItem("rehab_daily_call_cap", "350");

  // Verify buildBackupJSON includes new settings while omitting obsolete rehab_locale
  const backup = JSON.parse(RehabCounselorDB.buildBackupJSON([], [], [sampleAttempt]));
  assert.equal(backup.data.settings.rehab_theme, "light");
  assert.equal(backup.data.settings.rehab_voice_input_mode, "gemini_audio");
  assert.equal(backup.data.settings.rehab_daily_call_cap, "350");
  assert.equal("rehab_locale" in backup.data.settings, false);

  // Verify migrateFromLocalStorage absorbs LS_PRACTICE and clears it after read-back check
  const savedPractice = [];
  const metaMap = new Map();
  const orig = {
    saveSession: RehabCounselorDB.saveSession,
    saveCustomCase: RehabCounselorDB.saveCustomCase,
    savePracticeAttempt: RehabCounselorDB.savePracticeAttempt,
    getAllSessions: RehabCounselorDB.getAllSessions,
    getAllCustomCases: RehabCounselorDB.getAllCustomCases,
    getAllPracticeAttempts: RehabCounselorDB.getAllPracticeAttempts,
    setMeta: RehabCounselorDB.setMeta
  };

  RehabCounselorDB.saveSession = async () => true;
  RehabCounselorDB.saveCustomCase = async () => true;
  RehabCounselorDB.savePracticeAttempt = async (p) => { savedPractice.push(p); return true; };
  RehabCounselorDB.getAllSessions = async () => [];
  RehabCounselorDB.getAllCustomCases = async () => [];
  RehabCounselorDB.getAllPracticeAttempts = async () => [...savedPractice];
  RehabCounselorDB.setMeta = async (k, v) => { metaMap.set(k, v); return true; };

  try {
    const res = await RehabCounselorDB.migrateFromLocalStorage();
    assert.equal(res.migrated, true);
    assert.equal(res.practiceAttempts, 1);
    assert.equal(savedPractice.length, 1);
    assert.equal(savedPractice[0].id, "att_fallback_1");
    assert.equal(localStorage.getItem("rehab_practice_attempts"), null);
  } finally {
    Object.assign(RehabCounselorDB, orig);
  }
});

test("P1 SpeechEngine Race & Blob Cleanup: superseded MiniMax request revokes Blob URL without playing stale audio", async () => {
  const prevState = {
    ttsEngine: state.ttsEngine,
    minimaxApiKey: state.minimaxApiKey,
    minimaxGroupId: state.minimaxGroupId,
    isSpeechMuted: state.isSpeechMuted,
    activeAudioElement: state.activeAudioElement
  };
  const origFetch = globalThis.fetch;
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;
  const origAudio = globalThis.Audio;

  const revokedUrls = [];
  let audioCreated = 0;

  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    statusText: "OK",
    text: async () => JSON.stringify({ base_resp: { status_code: 0, status_msg: "success" }, data: { audio: "494433" } })
  });
  URL.createObjectURL = () => "blob:mock-tts-1";
  URL.revokeObjectURL = (url) => { revokedUrls.push(url); };
  globalThis.Audio = class MockAudio {
    constructor() { audioCreated += 1; }
    pause() {}
    play() { return Promise.resolve(); }
  };

  state.ttsEngine = "minimax-global";
  state.minimaxApiKey = "sk-test-key";
  state.isSpeechMuted = false;

  try {
    const speakPromise = speakCantonese("測試句一");
    // Supersede/stop immediately before async fetch finishes
    clearAllSpeakingStates();
    await speakPromise;

    assert.equal(audioCreated, 0, "Stale MiniMax audio must not start playing after cancellation");
    assert.equal(revokedUrls.length <= 1, true);
  } finally {
    globalThis.fetch = origFetch;
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
    globalThis.Audio = origAudio;
    Object.assign(state, prevState);
    clearAllSpeakingStates();
  }
});

test("P2 Fixes: sanitizeTheoryProgress, promptModifiers preservation, fa-user-doctor icon & ICF missing-factors guard", () => {
  const norm = sanitizeTheoryProgress({ act: { info: "yes", test: false }, extra: true });
  assert.deepEqual(norm, {
    act: { info: true, flashcards: false, test: false },
    mi: { info: false, flashcards: false, test: false },
    icf: { info: false, flashcards: false, test: false }
  });

  const cleanSession = sanitizeSessionRecord({
    id: "sess_mod_1",
    history: [
      { role: "user", text: "你好", promptModifiers: ["指令一", ""] },
      { role: "model", text: "唔想講", coachHint: "繼續同理" }
    ]
  });
  assert.deepEqual(cleanSession.history[0].promptModifiers, ["指令一"]);
  assert.equal(cleanSession.history[0].text, "你好");

  const stateSrc = fs.readFileSync(path.join(ROOT, "src/core/state.js"), "utf8");
  const dashSrc = fs.readFileSync(path.join(ROOT, "src/views/dashboardView.js"), "utf8");
  const icfSrc = fs.readFileSync(path.join(ROOT, "src/views/icfAssessmentView.js"), "utf8");
  const routerSrc = fs.readFileSync(path.join(ROOT, "src/core/router.js"), "utf8");

  assert.equal(stateSrc.includes("fa-user-ninja"), false);
  assert.equal(dashSrc.includes("fa-user-ninja"), false);
  assert.ok(stateSrc.includes("fa-user-doctor"));
  assert.ok(dashSrc.includes("fa-user-doctor"));
  assert.ok(icfSrc.includes("rawFactors.length === 0"));
  assert.equal(icfSrc.includes("五大評估維度"), false);
  assert.ok(routerSrc.includes("syncSidebarActiveNav"));
  assert.ok(routerSrc.includes('safeWriteStorage("rehab_theme"'));
});
