// RehabCounselor AI - Automated Security, Vault & AI Gateway Regression Suite
// Runs natively with `node --test tests/*.test.mjs` (zero external dependencies).

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  escHtml,
  sanitizeAvatar,
  sanitizeUserName,
  sanitizeImportedCase,
  sanitizeSessionRecord,
  formatSessionNotesForDisplay,
  safeReadStorageJSON,
  safeWriteStorage
} from "../src/utils/sanitize.js";

import {
  GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
  normalizeGeminiModel,
  generateClientReply,
  generateSessionReport,
  generateCustomCase,
  generateCustomQuiz,
  generateSoapSuggestions,
  getDailyUsage,
  setDailyCap
} from "../src/services/geminiService.js";

import { RehabCounselorDB } from "../src/utils/db.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(String(k), String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
  };
}

globalThis.localStorage = createMemoryStorage();

// ============================================================================
// 1. Sanitization & XSS Defence (ADR-0010 + P0 Hotfix)
// ============================================================================

test("escHtml escapes all HTML & attribute breakout characters", () => {
  const payload = `<img src="x" onerror='alert(1)'> & "quoted"`;
  assert.equal(
    escHtml(payload),
    "&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt; &amp; &quot;quoted&quot;"
  );
  assert.equal(escHtml(null), "");
  assert.equal(escHtml(undefined), "");
});

test("sanitizeAvatar rejects XSS HTML payloads while preserving emoji", () => {
  assert.equal(sanitizeAvatar("👨‍🏫", "男", 40), "👨‍🏫");
  assert.equal(sanitizeAvatar("👵", "女", 65), "👵");
  assert.equal(sanitizeAvatar('<img src=x onerror=alert(1)>', "男", 45), "👨");
  assert.equal(sanitizeAvatar('<svg/onload=alert(1)>', "女", 55), "👵");
  assert.equal(sanitizeAvatar("https://evil.com/a.png", "女", 30), "👩");
});

test("sanitizeImportedCase strips __proto__, unknown keys, XSS avatars, and preserves valid roleplay_flow", () => {
  const malicious = JSON.parse(`{
    "id": "case_evil",
    "name": "阿強<script>alert(1)</script>",
    "age": 48,
    "gender": "男",
    "avatar": "<img src=x onerror=window.__XSS=1>",
    "health_condition": "中風",
    "__proto__": { "polluted": true },
    "onclick": "alert(1)",
    "roleplay_flow": [
      { "user": "你好", "ai_reply": "我唔想講", "coach_hint": "使用反映式傾聽" },
      { "user": "壞回合", "ai_reply": "缺提示" }
    ]
  }`);

  const clean = sanitizeImportedCase(malicious);
  assert.equal(({}).polluted, undefined);
  assert.equal("onclick" in clean, false);
  assert.equal(clean.avatar, "👨");
  assert.equal(clean.roleplay_flow.length, 1);
  assert.equal(clean.roleplay_flow[0].ai_reply, "我唔想講");
  assert.equal(clean.roleplay_flow[0].coach_hint, "使用反映式傾聽");
});

test("sanitizeSessionRecord clamps/validates scores and strips malicious backup payloads", () => {
  const maliciousSession = {
    id: 'session_1" onclick="alert(1)',
    date: "2026-12-05",
    caseId: "case_01",
    caseName: "阿強",
    caseAvatar: "<img src=x onerror=alert(1)>",
    caseDiagnostic: "缺血性中風",
    history: [
      { role: "user", text: "你好" },
      { role: "model", text: "唔好煩我", scripted: true }
    ],
    notes: { soap: "S: 焦慮", icf: "身體功能受限" },
    report: {
      scores: {
        empathy: "95",
        changeTalk: 150,
        actFlexibility: -10,
        icfAccuracy: 70,
        actionPlanning: 80
      },
      summary: "良好同理心"
    }
  };

  const clean = sanitizeSessionRecord(maliciousSession);
  assert.equal(clean.caseAvatar, "👨");
  assert.deepEqual(clean.report.scores, {
    empathy: 95,
    changeTalk: 100,
    actFlexibility: 0,
    icfAccuracy: 70,
    actionPlanning: 80
  });

  const xssScoreSession = {
    ...maliciousSession,
    report: {
      scores: {
        empathy: "80<img src=x onerror=alert(1)>",
        changeTalk: 70,
        actFlexibility: 70,
        icfAccuracy: 70,
        actionPlanning: 70
      },
      summary: "ok"
    }
  };
  assert.equal(sanitizeSessionRecord(xssScoreSession).report, null);
});

test("sanitizeUserName removes control characters and caps length", () => {
  assert.equal(sanitizeUserName("  陳大文\x00\x1f  "), "陳大文");
  assert.equal(sanitizeUserName("a".repeat(120)).length, 80);
  assert.equal(sanitizeUserName(12345), "");
});

test("formatSessionNotesForDisplay shows BOTH SOAP and ICF when both are written", () => {
  const both = formatSessionNotesForDisplay({ soap: "S: 擔憂", icf: "環境阻礙：樓梯" });
  assert.match(both, /S: 擔憂/);
  assert.match(both, /環境阻礙：樓梯/);

  assert.equal(formatSessionNotesForDisplay({ soap: "S: 擔憂", icf: "" }), "S: 擔憂");
  assert.match(formatSessionNotesForDisplay({ soap: "", icf: "環境阻礙" }), /環境阻礙/);
  assert.equal(formatSessionNotesForDisplay({ soap: "  ", icf: "" }, "空"), "空");
});

test("safeReadStorageJSON never throws on corrupted JSON", () => {
  localStorage.setItem("corrupt_key", "{not valid json");
  assert.deepEqual(safeReadStorageJSON("corrupt_key", []), []);
  assert.equal(safeWriteStorage("ok_key", "123"), true);
  assert.equal(localStorage.getItem("ok_key"), "123");
});

// ============================================================================
// 2. Gemini API Gateway Security, Models, Schema & Offline Behaviour
// ============================================================================

test("GEMINI_MODELS excludes retired 1.5/2.5 models and includes active Gemini 3.5/3.8/4 lineup", () => {
  assert.equal("gemini-1.5-pro" in GEMINI_MODELS, false);
  assert.equal("gemini-2.5-flash-lite" in GEMINI_MODELS, false);
  assert.equal("gemini-2.5-flash" in GEMINI_MODELS, false);
  assert.equal("gemini-3.1-flash-lite" in GEMINI_MODELS, false);
  assert.equal(DEFAULT_GEMINI_MODEL, "gemini-3.5-flash-lite");
  assert.equal("gemini-3.5-flash-lite" in GEMINI_MODELS, true);
  assert.equal("gemini-3.8-flash" in GEMINI_MODELS, true);
  assert.equal("gemini-4-neon" in GEMINI_MODELS, true);
  assert.equal(normalizeGeminiModel("gemini-2.5-flash-lite"), "gemini-3.5-flash-lite");
  assert.equal(normalizeGeminiModel("gemini-2.5-flash"), "gemini-3.5-flash-lite");
  assert.equal(normalizeGeminiModel("gemini-2.5-pro"), "gemini-4-neon");
  assert.equal(normalizeGeminiModel("unknown-model"), "gemini-3.5-flash-lite");
});

test("generateClientReply sends API key in x-goog-api-key header, NEVER in URL query", async () => {
  localStorage.clear();
  setDailyCap(50);

  let capturedUrl = "";
  let capturedHeaders = null;
  let capturedBody = null;

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    capturedUrl = String(url);
    capturedHeaders = opts.headers;
    capturedBody = JSON.parse(opts.body);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{
          content: {
            parts: [{ text: JSON.stringify({ reply: "我真係好驚出醜。", coachHint: "案主出現焦慮，建議反映情緒。" }) }]
          }
        }]
      })
    };
  };

  try {
    const res = await generateClientReply(
      "AIza-SUPER-SECRET-KEY",
      "gemini-2.5-flash-lite",
      { name: "阿強", age: 48, gender: "男", health_condition: "中風", previous_job: "司機", family: "已婚", welfare: "傷殘津貼", emotional_state: "抗拒" },
      [],
      "阿強，你好嗎？"
    );

    assert.equal(res.reply, "我真係好驚出醜。");
    assert.equal(res.coachHint, "案主出現焦慮，建議反映情緒。");
    assert.equal(capturedUrl.includes("models/gemini-3.5-flash-lite:generateContent"), true, "Retired 2.5 model must auto-route to gemini-3.5-flash-lite");
    assert.equal(capturedUrl.includes("AIza-SUPER-SECRET-KEY"), false, "API key leaked into URL!");
    assert.equal(capturedUrl.includes("?key="), false, "URL must not use ?key= query param!");
    assert.equal(capturedHeaders["x-goog-api-key"], "AIza-SUPER-SECRET-KEY");
    assert.equal(capturedBody.generationConfig.responseMimeType, "application/json");
    assert.ok(capturedBody.generationConfig.responseSchema, "responseSchema must be set");
    assert.equal(getDailyUsage().used, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("generateClientReply offline mode counts user turns robustly even with odd history length", async () => {
  const mockCase = {
    name: "阿強",
    roleplay_flow: [
      { user: "u1", ai_reply: "回合一回應", coach_hint: "回合一提示" },
      { user: "u2", ai_reply: "回合二回應", coach_hint: "回合二提示" }
    ]
  };
  const oddHistory = [{ role: "user", text: "第一句" }];
  const res = await generateClientReply("", "gemini-3.5-flash-lite", mockCase, oddHistory, "第二句");
  assert.equal(res.reply, "回合二回應");
  assert.equal(res.scripted, true);
});

test("All 4 other Gemini endpoints enforce responseSchema and validate returned structure", async () => {
  localStorage.clear();
  setDailyCap(50);

  const origFetch = globalThis.fetch;
  const schemasSeen = [];
  const payloads = [
    JSON.stringify({
      scores: { empathy: 85, changeTalk: 80, actFlexibility: 75, icfAccuracy: 90, actionPlanning: 70 },
      summary: "同理心表現良好"
    }),
    JSON.stringify({
      id: "gen_1", name: "美玲", avatar: "<img src=x>", age: 35, gender: "女",
      health_condition: "視障", previous_job: "文員", family: "獨居", welfare: "無",
      emotional_state: "焦慮", icf_factors: [{ text: "視力受損", type: "body_functions" }],
      initial_dialogue: "我睇唔到點做嘢呀？"
    }),
    JSON.stringify({
      questions: [{ question: "問題一", options: ["A", "B", "C", "D"], correct: 0, explanation: "解釋" }]
    }),
    JSON.stringify({ S: "s", O: "o", A: "a", P: "p" })
  ];
  let idx = 0;

  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    schemasSeen.push(!!body.generationConfig.responseSchema);
    const text = payloads[idx++];
    return {
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] })
    };
  };

  try {
    const report = await generateSessionReport("KEY", "gemini-3.5-flash-lite", { name: "阿強", health_condition: "中風" }, [{ role: "user", text: "hi" }]);
    assert.equal(report.scores.empathy, 85);

    const customCase = await generateCustomCase("KEY", "gemini-3.5-flash-lite", { disabilityType: "視障", ageGroup: "30-40", motivationLevel: "低", motivationStage: "前思期" });
    assert.equal(customCase.avatar, "👩", "XSS avatar from LLM must be sanitized");

    const quiz = await generateCustomQuiz("KEY", "gemini-3.5-flash-lite", "一段對話");
    assert.equal(quiz.questions.length, 1);

    const soap = await generateSoapSuggestions("KEY", "gemini-3.5-flash-lite", [{ role: "user", text: "hi" }]);
    assert.deepEqual(soap, { S: "s", O: "o", A: "a", P: "p" });

    assert.deepEqual(schemasSeen, [true, true, true, true]);
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ============================================================================
// 3. Vault Backup Privacy & Modular Security Guards
// ============================================================================

test("buildBackupJSON strictly excludes all API keys and Group ID", () => {
  localStorage.clear();
  localStorage.setItem("rehab_gemini_api_key", "AIza-SECRET-GEMINI");
  localStorage.setItem("rehab_minimax_api_key", "sk-SECRET-MINIMAX");
  localStorage.setItem("rehab_minimax_group_id", "181234567890");
  localStorage.setItem("rehab_user_name", "陳同工");

  const json = RehabCounselorDB.buildBackupJSON([], []);
  assert.equal(json.includes("AIza-SECRET-GEMINI"), false);
  assert.equal(json.includes("sk-SECRET-MINIMAX"), false);
  assert.equal(json.includes("181234567890"), false);
  assert.equal(json.includes("陳同工"), true);
});

test("Modular src/ has zero inline onclick handlers and no regressions on P0 security findings", () => {
  function walk(dir) {
    let out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out = out.concat(walk(full));
      else if (entry.name.endsWith(".js")) out.push(full);
    }
    return out;
  }

  const allSrcFiles = walk(path.join(ROOT, "src"));
  assert.ok(allSrcFiles.length >= 15, "Expected modular src/ layout");
  assert.equal(fs.existsSync(path.join(ROOT, "app.js")), false, "Legacy root monolith app.js must be removed");

  for (const file of allSrcFiles) {
    const code = fs.readFileSync(file, "utf8");
    assert.equal(/onclick\s*=\s*["']/.test(code), false, `Inline onclick found in ${file}`);
    assert.equal(code.includes("mysteryVisual.innerHTML = randomCase.avatar"), false, `Avatar XSS in ${file}`);
    assert.equal(code.includes("發送請求至: ${targetUrl}"), false, `D8 GroupId leak in ${file}`);
    assert.equal(code.includes('caseDiagnostic: state.activeCase.diagnostic || ""'), false, `B1 diagnostic bug in ${file}`);
  }

  const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  assert.equal(vercelCfg.framework, "vite");
  assert.equal(vercelCfg.outputDirectory, "dist");
  const globalHeaders = vercelCfg.headers.find(h => h.source === "/(.*)")?.headers || [];
  const csp = globalHeaders.find(h => h.key === "Content-Security-Policy")?.value || "";
  assert.match(csp, /script-src 'self'/);
  assert.equal(csp.includes("script-src 'self' 'unsafe-inline'"), false);
});
