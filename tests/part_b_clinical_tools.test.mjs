// RehabCounselor AI - Part B Clinical Tools Unit Tests (Print-Ready HTML/PDF Report & Live ICF Clues)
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
  ICF_DOMAINS,
  sanitizeIcfClues,
  extractOfflineIcfClues,
  formatIcfClueLine,
  appendIcfClueToNotes,
  renderIcfClueChipsHTML
} = await import("../src/core/icfClues.js");
const { buildSessionReportHTML } = await import("../src/utils/exportReport.js");
const { generateClientReply, setDailyCap } = await import("../src/services/geminiService.js");

test("Part B: sanitizeIcfClues filters invalid domains/blank text, deduplicates, and caps at 4", () => {
  const cleaned = sanitizeIcfClues([
    { domain: "body_functions", text: "持續腰背神經痛與失眠" },
    { domain: "body_functions", text: "持續腰背神經痛與失眠" },
    { domain: "not_a_domain", text: "非法欄位" },
    { domain: "activities", text: "   " },
    { domain: "environmental_factors", text: "津貼審批真空期" },
    { domain: "participation", text: "退縮社交" },
    { domain: "personal_factors", text: "強烈自尊心" },
    { domain: "health_condition", text: "第五項超出上限" }
  ]);
  assert.equal(cleaned.length, 4);
  assert.equal(cleaned[0].domain, "body_functions");
  assert.equal(cleaned[3].domain, "personal_factors");
});

test("Part B: extractOfflineIcfClues surfaces authored case factors without fabricating", () => {
  const caseDetails = {
    icf_factors: [
      { type: "body_functions", text: "持續下肢麻痺、劇烈痛楚與嚴重失眠" },
      { type: "environmental_factors", text: "【阻礙】津貼審批真空期帶來沉重經濟壓力" },
      { type: "personal_factors", text: "強烈自尊心與責任感" }
    ]
  };
  const clues = extractOfflineIcfClues(caseDetails, "我日日痛到失眠，又冇錢交租", 0);
  assert.ok(clues.length >= 1 && clues.length <= 2);
  assert.equal(clues[0].domain, "body_functions");
  assert.equal(extractOfflineIcfClues({ icf_factors: [] }, "任意對白", 0).length, 0);
});

test("Part B: appendIcfClueToNotes formats ICF bullet cleanly and prevents duplicate capture", () => {
  const clue = { domain: "environmental_factors", text: "欠缺無障礙交通支援" };
  assert.equal(formatIcfClueLine(clue), "[環境因素] 欠缺無障礙交通支援");

  const first = appendIcfClueToNotes("", clue);
  assert.equal(first.added, true);
  assert.equal(first.text, "- [環境因素] 欠缺無障礙交通支援");

  const dup = appendIcfClueToNotes(first.text, clue);
  assert.equal(dup.added, false);
  assert.equal(dup.text, first.text);

  const chipHtml = renderIcfClueChipsHTML([clue], first.text);
  assert.match(chipHtml, /class="icf-clue-chip captured"/);
  assert.match(chipHtml, /aria-pressed="true"/);
  assert.ok("health_condition" in ICF_DOMAINS);
});

test("Part B: buildSessionReportHTML generates print-ready A4 HTML with SVG radar, dual notes, coachHint & zero <script>", () => {
  const html = buildSessionReportHTML(
    {
      scores: { empathy: 88, changeTalk: 82, actFlexibility: 78, icfAccuracy: 85, actionPlanning: 76 },
      summary: "同理反映穩定，建議多探索價值承諾。"
    },
    {
      caseName: "陳先生",
      counselorName: "李姑娘",
      diagnostic: "中風後左側偏癱",
      date: "2026/12/05 18:00",
      notes: { soap: "S: 擔心重返職場", icf: "- [環境因素] 僱主提供彈性工時" },
      history: [
        { role: "user", text: "聽落你對重返職場有啲顧慮。" },
        { role: "model", text: "係呀，我怕做得慢。", coachHint: "【反映佳】可進一步探索價值觀。" }
      ]
    }
  );

  assert.doesNotMatch(html, /<script\b/i, "Standalone HTML report must contain zero <script> tags");
  assert.match(html, /@media print/);
  assert.match(html, /<svg\b/);
  assert.match(html, /<polygon\b/);
  assert.match(html, /同理心與反映式傾聽/);
  assert.match(html, /S: 擔心重返職場/);
  assert.match(html, /僱主提供彈性工時/);
  assert.match(html, /【反映佳】可進一步探索價值觀/);
  assert.match(html, /真人臨床督導審閱意見/);
  assert.match(html, /臨床判斷屬於真人督導/);
});

test("Part B: buildSessionReportHTML stays honest for offline sessions (no zero radar) and escapes XSS", () => {
  const html = buildSessionReportHTML(null, {
    caseName: '<img src=x onerror="alert(1)">',
    counselorName: "測試同工",
    diagnostic: "<script>bad()</script>",
    date: "2026/12/05 18:10",
    notes: { soap: "<b>soap</b>", icf: "<i>icf</i>" },
    history: [
      { role: "model", text: '<svg onload="evil()">', coachHint: '<img src=x onerror="x">', scripted: true }
    ]
  });

  assert.doesNotMatch(html, /<polygon\b/, "Offline report must NOT draw a zero radar polygon");
  assert.match(html, /離線示範模式/);
  assert.doesNotMatch(html, /<script\b/i);
  assert.doesNotMatch(html, /onerror="alert\(1\)"/);
  assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  assert.match(html, /&lt;svg onload=&quot;evil\(\)&quot;&gt;/);
});

test("Part B: generateClientReply returns sanitized icfClues in online mode", async () => {
  localStorage.clear();
  setDailyCap(50);

  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              reply: "我隻手冇力，返唔到以前地盤。",
              coachHint: "建議反映情緒。",
              icfClues: [
                { domain: "body_functions", text: "上肢肌力不足" },
                { domain: "invalid", text: "ignored" }
              ]
            })
          }]
        }
      }]
    })
  });

  try {
    const online = await generateClientReply(
      "KEY",
      "gemini-3.5-flash-lite",
      { name: "阿強", age: 48, gender: "男", health_condition: "中風", previous_job: "地盤", family: "已婚", welfare: "津貼", emotional_state: "抗拒" },
      [],
      "你好"
    );
    assert.equal(online.icfClues.length, 1);
    assert.equal(online.icfClues[0].domain, "body_functions");
  } finally {
    globalThis.fetch = origFetch;
  }
});
