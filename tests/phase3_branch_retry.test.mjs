// RehabCounselor AI - Phase 3 Item 4: Branch & Retry Deliberate Practice Tests
import test from "node:test";
import assert from "node:assert/strict";

if (typeof globalThis.localStorage === "undefined") {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(String(k), String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
  };
}

const {
  extractRetryableTurns,
  createBranchSeed,
  buildBranchComparison,
  resolveCaseForBranch,
  sanitizeBranchMeta,
  renderTurnTimelineHTML,
  renderBranchComparisonHTML
} = await import("../src/core/branchRetry.js");

const { sanitizeSessionRecord } = await import("../src/utils/sanitize.js");
const { buildSessionReportMarkdown, buildSessionReportHTML } = await import("../src/utils/exportReport.js");
const { state } = await import("../src/core/state.js");
const { hasUnsavedInterview } = await import("../src/core/router.js");

test("Phase 3 Item 4: extractRetryableTurns pairs turns cleanly with deep-cloned priorHistory", () => {
  const sourceHistory = [
    { role: "user", text: "第一句", inputMode: "audio", audioDurationSec: 5 },
    { role: "model", text: "案主第一句回應", coachHint: "第一回合督導" },
    { role: "user", text: "第二句說教" },
    { role: "model", text: "案主第二句防衛", coachHint: "注意糾正反射", scripted: true }
  ];

  const turns = extractRetryableTurns(sourceHistory);
  assert.equal(turns.length, 2);
  assert.equal(turns[0].turnNumber, 1);
  assert.equal(turns[0].userIndex, 0);
  assert.equal(turns[0].userInputMode, "audio");
  assert.deepEqual(turns[0].priorHistory, []);

  assert.equal(turns[1].turnNumber, 2);
  assert.equal(turns[1].userIndex, 2);
  assert.equal(turns[1].priorHistory.length, 2);
  assert.equal(turns[1].originalClientReply, "案主第二句防衛");
  assert.equal(turns[1].scripted, true);

  // Mutating priorHistory must NOT mutate sourceHistory
  turns[1].priorHistory[0].text = "MUTATED";
  assert.equal(sourceHistory[0].text, "第一句");
});

test("Phase 3 Item 4: createBranchSeed and buildBranchComparison track pending vs ready states", () => {
  const session = {
    id: "sess_src_1",
    caseId: "case_01",
    history: [
      { role: "user", text: "你好阿強" },
      { role: "model", text: "唔好同我講搵工", coachHint: "先接納感受" },
      { role: "user", text: "你一定要去上堂" },
      { role: "model", text: "算數啦唔好煩我", coachHint: "陷入糾正反射" }
    ]
  };

  const seed = createBranchSeed(session, 2);
  assert.ok(seed);
  assert.equal(seed.sourceSessionId, "sess_src_1");
  assert.equal(seed.branchTurnNumber, 2);
  assert.equal(seed.branchUserIndex, 2);
  assert.equal(seed.priorHistory.length, 2);
  assert.equal(seed.originalUserText, "你一定要去上堂");
  assert.equal(seed.originalClientReply, "算數啦唔好煩我");
  assert.equal(createBranchSeed(session, 99), null);

  const pendingMeta = sanitizeBranchMeta(seed);
  const pendingCmp = buildBranchComparison(pendingMeta, seed.priorHistory);
  assert.equal(pendingCmp.status, "pending");
  assert.equal(pendingCmp.retried, null);

  const liveHistory = [
    ...seed.priorHistory,
    { role: "user", text: "聽到你覺得俾人迫緊好辛苦，我哋慢慢傾。" },
    { role: "model", text: "係呀…其實我驚出去俾人睇唔起。", coachHint: "同理反映有效" }
  ];
  const readyCmp = buildBranchComparison(pendingMeta, liveHistory);
  assert.equal(readyCmp.status, "ready");
  assert.equal(readyCmp.original.userText, "你一定要去上堂");
  assert.equal(readyCmp.retried.userText, "聽到你覺得俾人迫緊好辛苦，我哋慢慢傾。");
  assert.equal(readyCmp.retried.clientReply, "係呀…其實我驚出去俾人睇唔起。");
});

test("Phase 3 Item 4: resolveCaseForBranch matches live case or safely reconstructs archived custom case", () => {
  const liveMatch = resolveCaseForBranch(
    { caseId: "case_01", caseName: "阿強" },
    [{ id: "case_01", name: "阿強", initial_dialogue: "hi" }]
  );
  assert.equal(liveMatch.initial_dialogue, "hi");

  const reconstructed = resolveCaseForBranch(
    {
      caseId: "deleted_custom_99",
      caseName: "陳太",
      caseAvatar: "👩",
      caseDiagnostic: "肩周炎康復期",
      history: [{ role: "model", text: "手仲好痛點做野" }]
    },
    []
  );
  assert.equal(reconstructed.id, "deleted_custom_99");
  assert.equal(reconstructed.name, "陳太");
  assert.equal(reconstructed.health_condition, "肩周炎康復期");
  assert.equal(reconstructed.initial_dialogue, "手仲好痛點做野");
});

test("Phase 3 Item 4: sanitizeBranchMeta, sanitizeSessionRecord & XSS escaping in timeline/comparison/exports", () => {
  assert.equal(sanitizeBranchMeta(null), null);
  assert.equal(sanitizeBranchMeta({ branchTurnNumber: 1, branchUserIndex: 0 }), null);

  const xssRaw = {
    sourceSessionId: "s1",
    branchTurnNumber: 2,
    branchUserIndex: 2,
    originalUserText: "<img src=x onerror=alert(1)>原回應",
    originalClientReply: "<script>evil()</script>原反應",
    originalCoachHint: "<b>提示</b>",
    retriedUserText: "調整後<svg onload=alert(2)>",
    retriedClientReply: "新反應\"onclick=alert(3)",
    extraUnknown: "drop"
  };

  const cleanMeta = sanitizeBranchMeta(xssRaw);
  assert.ok(cleanMeta);
  assert.equal("extraUnknown" in cleanMeta, false);

  const restored = sanitizeSessionRecord({
    id: "sess_branch_1",
    caseName: "阿強",
    history: [
      { role: "user", text: "q1" },
      { role: "model", text: "a1" },
      { role: "user", text: "調整後回應" },
      { role: "model", text: "新反應", coachHint: "好" }
    ],
    report: null,
    branchMeta: xssRaw
  });
  assert.ok(restored.branchMeta);
  assert.equal(restored.branchMeta.branchTurnNumber, 2);

  const timelineHtml = renderTurnTimelineHTML([
    { role: "user", text: "<img src=x onerror=alert(1)>" },
    { role: "model", text: "reply", coachHint: "<script>bad</script>" }
  ]);
  assert.doesNotMatch(timelineHtml, /<img\s+src=x|<script>/i);
  assert.match(timelineHtml, /data-branch-user-index="0"/);

  const cmp = buildBranchComparison(restored.branchMeta, restored.history);
  const cmpHtml = renderBranchComparisonHTML(cmp);
  assert.doesNotMatch(cmpHtml, /<img\s+src=x|<script>/i);

  const md = buildSessionReportMarkdown(null, restored);
  assert.match(md, /關鍵回合分支對比（第 2 回合）/);
  assert.match(md, /原版輔導員回應/);

  const html = buildSessionReportHTML(null, restored);
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /<img\s+src=x/i);
  assert.match(html, /刻意練習：關鍵回合分支對比（第 2 回合）/);
});

test("Phase 3 Item 4: hasUnsavedInterview ignores preloaded priorHistory until counselor adds a new turn", () => {
  const prev = state.activeSession;
  try {
    state.activeSession = {
      history: [
        { role: "user", text: "old1" },
        { role: "model", text: "old2" }
      ],
      notes: { soap: "", icf: "" },
      branchMeta: { branchTurnNumber: 2, branchUserIndex: 2, originalUserText: "orig", originalClientReply: "reply" }
    };
    assert.equal(hasUnsavedInterview(), false);

    state.activeSession.history.push({ role: "user", text: "retried turn" });
    assert.equal(hasUnsavedInterview(), true);
  } finally {
    state.activeSession = prev;
  }
});
