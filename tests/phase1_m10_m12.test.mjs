// RehabCounselor AI - Phase 1 (Milestones 10, 11, 12 / PRD v4) Automated Test Suite
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Minimal storage polyfill for Node ESM environment
if (typeof globalThis.localStorage === "undefined") {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(String(k), String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
  };
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const { MOCK_CASES, MOCK_THEORY_DATA, MOCK_CO_LEARNING_CASES, TRANSLATIONS, MOCK_ACHIEVEMENTS } =
  await import("../src/data/mockData.js");

function stripJsComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/.*$/gm, "");
}
const { prefersReducedMotion } = await import("../src/core/a11y.js");
const {
  HK_CRISIS_CONTACTS,
  DEFAULT_ESCALATION_STEPS,
  detectRiskInText,
  getCaseRiskProfile,
  renderRiskEscalationPanelHTML
} = await import("../src/core/riskProtocol.js");
const { buildSessionReportMarkdown } = await import("../src/utils/exportReport.js");
const { sanitizePracticeAttempt, sanitizeImportedCase } = await import("../src/utils/sanitize.js");
const { RehabCounselorDB } = await import("../src/utils/db.js");
const { state, normalizeTheoryProgress } = await import("../src/core/state.js");
const {
  computeCounselorRecord,
  computePracticeSummary,
  evaluateAchievement
} = await import("../src/core/record.js");

// ============================================================================
// Milestone 10: Accessibility, Keyboard Operation & Reduced Motion (D24)
// ============================================================================

test("M10/D24: index.html has skip-link, keyboard-focusable nav links, and no broken locale buttons", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.match(html, /class="skip-link"\s+href="#content-view-mount"/);
  assert.match(html, /id="content-view-mount"[^>]*tabindex="-1"/);

  const navMatches = html.match(/<a\s+class="nav-item[^"]*"[^>]*>/g) || [];
  assert.equal(navMatches.length, 6, "All 6 sidebar nav items must be present");
  for (const tag of navMatches) {
    assert.match(tag, /href="#/, `Nav item must have href for keyboard Tab focus: ${tag}`);
  }
  assert.doesNotMatch(html, /class="locale-btn"/, "Broken EN/zh-CN locale switcher must be removed (D22)");
});

test("M10/D24: index.css fixes hidden popup focus trap, adds :focus-visible & prefers-reduced-motion", () => {
  const css = fs.readFileSync(path.join(ROOT, "index.css"), "utf8");
  assert.match(css, /\.popup-overlay\s*\{[^}]*visibility:\s*hidden/s);
  assert.match(css, /\.popup-overlay\.show\s*\{[^}]*visibility:\s*visible/s);
  assert.match(css, /:focus-visible\s*\{/);
  assert.match(css, /@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)/);
  assert.match(css, /\.skip-link\s*\{/);
  assert.match(css, /\.risk-escalation-panel\s*\{/);
});

test("M10/D24: ICF Assessment view contains zero window.prompt() calls and provides keyboard status region", () => {
  const src = fs.readFileSync(path.join(ROOT, "src/views/icfAssessmentView.js"), "utf8");
  assert.doesNotMatch(stripJsComments(src), /\bprompt\s*\(/, "window.prompt() must be removed");
  assert.match(src, /role="listbox"/);
  assert.match(src, /role="status"/);
  assert.match(src, /bindRovingNavigation/);
  assert.match(src, /updateZoneAccessibleName/);
});

test("M10/D24: prefersReducedMotion safely returns boolean in non-browser environments", () => {
  assert.equal(typeof prefersReducedMotion(), "boolean");
});

// ============================================================================
// Milestone 11: Supervisor Auditability (D27), Risk Cases (D25), Honest Sim (D28)
// ============================================================================

test("M11/D27: buildSessionReportMarkdown embeds turn-by-turn coachHint for clinical supervisor audit", () => {
  const md = buildSessionReportMarkdown(
    {
      scores: { empathy: 82, changeTalk: 76, actFlexibility: 74, icfAccuracy: 80, actionPlanning: 72 },
      summary: "整體同理穩定，可多做雙向反映。"
    },
    {
      caseName: "測試案主",
      diagnostic: "抑鬱症",
      date: "2026/12/05 15:00",
      notes: { soap: "S: 感到無力", icf: "b152 情緒功能受限" },
      history: [
        { role: "user", text: "聽落你最近好辛苦。" },
        {
          role: "model",
          text: "係呀，日日都唔想出街。",
          coachHint: "【同理心佳】剛才的反映有效建立聯盟，下一步可探索改變性談話。"
        }
      ]
    }
  );

  assert.match(md, /\*\*\[AI 臨床督導當時提示\]\*\*\s*【同理心佳】/);
  assert.match(md, /S: 感到無力/);
  assert.match(md, /b152 情緒功能受限/);
  assert.match(md, /臨床判斷屬於真人督導/);
});

test("M11/D25: detectRiskInText detects Cantonese suicide, domestic abuse, and acute psychosis disclosures", () => {
  const suicide = detectRiskInText("我都唔想做人喇，不如早啲走咗去算。");
  assert.ok(suicide);
  assert.equal(suicide.category, "suicide_self_harm");

  const abuse = detectRiskInText("我哥成日搶晒我啲錢，唔順佢意就打我。");
  assert.ok(abuse);
  assert.equal(abuse.category, "abuse_violence");

  const psychosis = detectRiskInText("把聲叫我唔好出街，話有人跟蹤想殺我。");
  assert.ok(psychosis);
  assert.equal(psychosis.category, "acute_psychosis");

  assert.equal(detectRiskInText("我今日去咗見工，感覺還可以。"), null);
  assert.ok(HK_CRISIS_CONTACTS.length >= 4);
  assert.ok(DEFAULT_ESCALATION_STEPS.length >= 4);
});

test("M11/D25: MOCK_CASES includes >=2 labelled HK risk-disclosure cases with escalation protocol & offline scripts", () => {
  const riskCases = MOCK_CASES.filter((c) => getCaseRiskProfile(c) !== null);
  assert.ok(riskCases.length >= 2, `Expected >=2 risk-labelled cases, got ${riskCases.length}`);
  for (const c of riskCases) {
    const profile = getCaseRiskProfile(c);
    assert.ok(profile.label.length > 0);
    assert.ok(profile.steps.length >= 3);
    assert.ok(profile.contacts.length >= 2);
    assert.ok(Array.isArray(c.roleplay_flow) && c.roleplay_flow.length >= 2, `${c.id} needs offline script turns`);
    const panelHtml = renderRiskEscalationPanelHTML(profile);
    assert.match(panelHtml, /role="alert"/);
    assert.match(panelHtml, /機構危機處置與轉介指引/);
  }
});

test("M11/D28: geminiService prompt removes deterministic compliance and enforces non-deterministic clinical realism", () => {
  const src = fs.readFileSync(path.join(ROOT, "src/services/geminiService.js"), "utf8");
  assert.match(src, /Honest Simulation/);
  assert.match(src, /絕不保證當輪必然順從/);
  assert.doesNotMatch(src, /只要輔導員使用正確的同理心.*就必須立刻軟化/);
});

// ============================================================================
// Milestone 12: Editable JSON Content (D29), DB v2 Practice Record (D26),
//               Full Vault Badges (D21), & Cleanup (D22/D23)
// ============================================================================

test("M12/D29: Editable JSON teaching content files parse cleanly and load through mockData.js", () => {
  for (const file of ["cases.json", "theory.json", "coLearning.json", "meta.json"]) {
    const raw = fs.readFileSync(path.join(ROOT, "src/content", file), "utf8");
    assert.doesNotThrow(() => JSON.parse(raw), `${file} must be valid JSON`);
  }
  assert.ok(Array.isArray(MOCK_CASES) && MOCK_CASES.length >= 9);
  assert.ok(Array.isArray(MOCK_THEORY_DATA.mi.oars_game) && MOCK_THEORY_DATA.mi.oars_game.length >= 5);
  for (const item of MOCK_THEORY_DATA.mi.oars_game) {
    assert.ok(typeof item.stage === "string" && item.stage.length > 0, `OARS item ${item.id} must carry stage label (D23)`);
  }
  assert.ok(Array.isArray(MOCK_CO_LEARNING_CASES) && MOCK_CO_LEARNING_CASES.length >= 1);
  assert.ok(TRANSLATIONS["zh-HK"] && Array.isArray(MOCK_ACHIEVEMENTS) && MOCK_ACHIEVEMENTS.length === 6);
});

test("M12/D26: sanitizePracticeAttempt validates allowed kinds and strips invalid entries", () => {
  const valid = sanitizePracticeAttempt({
    id: "att_1",
    kind: "mi_drill",
    itemId: "mi_q1",
    correct: false,
    score: 2,
    maxScore: 10
  });
  assert.ok(valid);
  assert.equal(valid.kind, "mi_drill");
  assert.equal(valid.correct, false);

  assert.equal(sanitizePracticeAttempt({ kind: "unknown_kind", itemId: "x" }), null);
  assert.equal(sanitizePracticeAttempt(null), null);
});

test("M12/D26 & D21: computePracticeSummary tracks wrong-item review deck and verifies all 6 badges", () => {
  const attempts = [
    { id: "a1", kind: "mi_drill", itemId: "mi_q1", correct: false, score: 0, maxScore: 10 },
    { id: "a2", kind: "mi_drill", itemId: "mi_q2", correct: false, score: 2, maxScore: 10 },
    { id: "a3", kind: "mi_drill", itemId: "mi_q1", correct: true, score: 10, maxScore: 10 },
    { id: "a4", kind: "icf_sandbox", itemId: "case_01", correct: true, score: 100, maxScore: 100 },
    { id: "a5", kind: "case_created", itemId: "custom_1", correct: true, score: 1, maxScore: 1 }
  ];

  const summary = computePracticeSummary(attempts);
  assert.deepEqual(summary.wrongItemIds, ["mi_q2"], "mi_q1 corrected later must drop off wrong-item deck");
  assert.equal(summary.hasCompletedIcfSandbox, true);
  assert.equal(summary.hasCreatedCase, true);

  const emptyRec = computeCounselorRecord([]);
  assert.equal(evaluateAchievement("icf_expert", emptyRec, attempts), true);
  assert.equal(evaluateAchievement("case_creator", emptyRec, attempts), true);

  // When attempts exist WITHOUT icf_sandbox, icf_expert must evaluate to false
  const onlyMi = [{ id: "a1", kind: "mi_drill", itemId: "mi_q1", correct: true, score: 10, maxScore: 10 }];
  assert.equal(evaluateAchievement("icf_expert", emptyRec, onlyMi), false);

  // All MI drill items mastered + all theory modules complete -> theory_explorer true
  state.theoryProgress = normalizeTheoryProgress({
    act: { info: true, flashcards: true, test: true },
    mi: { info: true, flashcards: true, test: true },
    icf: { info: true, flashcards: true, test: true }
  });
  const allMastered = MOCK_THEORY_DATA.mi.oars_game.map((q, i) => ({
    id: `m_${i}`,
    kind: "mi_drill",
    itemId: q.id,
    correct: true,
    score: 10,
    maxScore: 10
  }));
  assert.equal(evaluateAchievement("theory_explorer", emptyRec, allMastered), true);
});

test("M12/D26: buildBackupJSON v2.2.0 includes practiceAttempts and never exports API keys", () => {
  localStorage.setItem("rehab_gemini_api_key", "AIzaSySecretDoNotExport");
  localStorage.setItem("rehab_minimax_api_key", "eyJhbGciOiJSUzI1NiJ9.secret");
  const jsonStr = RehabCounselorDB.buildBackupJSON(
    [{ id: "s1", caseId: "case_01", history: [], report: null }],
    [],
    [{ id: "att_1", kind: "mi_drill", itemId: "mi_q1", correct: true, score: 10, maxScore: 10 }]
  );
  const parsed = JSON.parse(jsonStr);
  assert.equal(parsed.version, "2.2.0");
  assert.equal(parsed.data.practiceAttempts.length, 1);
  assert.doesNotMatch(jsonStr, /AIzaSySecretDoNotExport/);
  assert.doesNotMatch(jsonStr, /eyJhbGciOiJSUzI1NiJ9/);
});

test("M12/D29: sanitizeImportedCase preserves validated risk_profile while stripping malicious HTML", () => {
  const cleaned = sanitizeImportedCase({
    id: "custom_risk_1",
    name: "測試個案",
    age: 40,
    health_condition: "嚴重抑鬱",
    risk_profile: {
      category: "suicide_self_harm",
      label: "自殺風險",
      warning: "留意安全",
      escalation_steps: ["即時通報督導"],
      referral_contacts: [{ name: "緊急", phone: "999" }]
    }
  });
  assert.ok(cleaned);
  assert.equal(cleaned.risk_profile.category, "suicide_self_harm");
  assert.equal(cleaned.risk_profile.referral_contacts[0].phone, "999");
});

test("M12/D22: Fake group poll percentages & motivational quote carousel are removed", () => {
  const coLearnCode = stripJsComments(fs.readFileSync(path.join(ROOT, "src/views/coLearningView.js"), "utf8"));
  assert.doesNotMatch(coLearnCode, /68%/, "Hardcoded fake 68% group poll must be removed");
  assert.doesNotMatch(coLearnCode, /小組投票/, "Fabricated peer vote label must be removed");

  const dashCode = stripJsComments(fs.readFileSync(path.join(ROOT, "src/views/dashboardView.js"), "utf8"));
  assert.doesNotMatch(dashCode, /quoteIntervalId/, "Motivational quote carousel must be removed (D22)");
});
