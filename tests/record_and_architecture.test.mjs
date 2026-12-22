// RehabCounselor AI - Clinical Record Derivation, Speech Utilities & Architecture DAG Tests
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Ensure minimal storage polyfill exists before importing state-backed modules
if (typeof globalThis.localStorage === "undefined") {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(String(k), String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
  };
}

const { state, normalizeTheoryProgress } = await import("../src/core/state.js");
const {
  hasEvaluation,
  computeCounselorRecord,
  radarPolygonPoints,
  evaluateAchievement,
  miDrillMaxScore
} = await import("../src/core/record.js");
const { extractGroupIdFromJwt, hexToUint8Array } = await import("../src/core/speechEngine.js");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// ============================================================================
// 1. Clinical Record Derivation (Milestone 7 / PRD No Claim Without Evidence)
// ============================================================================

test("computeCounselorRecord returns null radar (NOT 0) for empty or offline-only vault", () => {
  const empty = computeCounselorRecord([]);
  assert.equal(empty.totalSessions, 0);
  assert.equal(empty.evaluatedCount, 0);
  assert.equal(empty.radar, null);
  assert.equal(empty.radarAverage, null);
  assert.equal(radarPolygonPoints(empty.radar, 80), null);

  const offlineOnly = computeCounselorRecord([
    { id: "s1", caseId: "case_01", history: [{ role: "user", text: "你好" }], report: null },
    { id: "s2", caseId: "case_02", history: [{ role: "user", text: "你好" }, { role: "model", text: "唔想講" }], report: null }
  ]);
  assert.equal(offlineOnly.totalSessions, 2);
  assert.equal(offlineOnly.evaluatedCount, 0);
  assert.equal(offlineOnly.distinctCaseIds.size, 2);
  assert.equal(offlineOnly.userTurns, 2);
  assert.equal(offlineOnly.radar, null, "Unevaluated sessions must NOT yield a zero radar");
  assert.equal(offlineOnly.radarAverage, null);
});

test("computeCounselorRecord excludes unevaluated sessions from denominator", () => {
  const mixed = computeCounselorRecord([
    {
      id: "s1",
      caseId: "case_01",
      history: [{ role: "user", text: "a" }],
      report: {
        scores: { empathy: 80, changeTalk: 60, actFlexibility: 70, icfAccuracy: 90, actionPlanning: 50 },
        summary: "good"
      }
    },
    { id: "s2", caseId: "case_02", history: [{ role: "user", text: "b" }], report: null }
  ]);

  assert.equal(mixed.evaluatedCount, 1);
  assert.equal(mixed.radar.empathy, 80);
  assert.equal(mixed.radarAverage, 70);
  const pts = radarPolygonPoints(mixed.radar, 80);
  assert.equal(pts.split(" ").length, 5);
});

test("evaluateAchievement matches descriptions and returns null when unverifiable", () => {
  const offlineRecord = computeCounselorRecord([{ id: "s1", caseId: "case_01", history: [], report: null }]);
  assert.equal(hasEvaluation({ report: null }), false);
  assert.equal(evaluateAchievement("first_session", offlineRecord), false);
  assert.equal(evaluateAchievement("icf_expert", offlineRecord), null);
  assert.equal(evaluateAchievement("case_creator", offlineRecord), null);

  const evalRecord = computeCounselorRecord([
    { id: "s1", caseId: "case_01", history: [], report: { scores: { empathy: 92, changeTalk: 70, actFlexibility: 70, icfAccuracy: 70, actionPlanning: 70 } } },
    { id: "s2", caseId: "case_02", history: [], report: null },
    { id: "s3", caseId: "case_03", history: [], report: null }
  ]);
  assert.equal(evaluateAchievement("first_session", evalRecord), true);
  assert.equal(evaluateAchievement("empathy_master", evalRecord), true);
  assert.equal(evaluateAchievement("combat_specialist", evalRecord), true);

  state.theoryProgress = normalizeTheoryProgress({ act: { info: true } });
  assert.equal(evaluateAchievement("theory_explorer", evalRecord), false);
  assert.ok(miDrillMaxScore([{ options: [{ score: 10 }, { score: 2 }] }]) === 10);
});

test("normalizeTheoryProgress preserves existing true flags while backfilling missing keys", () => {
  const normalized = normalizeTheoryProgress({ act: { info: true } });
  assert.equal(normalized.act.info, true);
  assert.equal(normalized.act.flashcards, false);
  assert.equal(normalized.mi.test, false);
  assert.equal(normalized.icf.info, false);
});

// ============================================================================
// 2. Speech Engine Pure Helpers
// ============================================================================

test("hexToUint8Array decodes valid hex and rejects malformed input", () => {
  const bytes = hexToUint8Array("494433");
  assert.deepEqual(Array.from(bytes), [0x49, 0x44, 0x33]);
  assert.equal(hexToUint8Array(""), null);
});

test("extractGroupIdFromJwt parses GroupID/group_id from JWT payload safely", () => {
  const header = Buffer.from(JSON.stringify({ alg: "HS256" })).toString("base64url");
  const payload1 = Buffer.from(JSON.stringify({ group_id: "1899990001" })).toString("base64url");
  const payload2 = Buffer.from(JSON.stringify({ GroupID: "1899990002" })).toString("base64url");
  assert.equal(extractGroupIdFromJwt(`${header}.${payload1}.sig`), "1899990001");
  assert.equal(extractGroupIdFromJwt(`${header}.${payload2}.sig`), "1899990002");
  assert.equal(extractGroupIdFromJwt("sk-api-non-jwt-key"), null);
  assert.equal(extractGroupIdFromJwt("bad.!!!.sig"), null);
});

// ============================================================================
// 3. Architecture Guard: Strict Acyclic Dependency Graph (DAG) across src/
// ============================================================================

test("All src/ ES modules form a strict DAG with zero circular imports", () => {
  const srcRoot = path.join(ROOT, "src");
  function walk(dir) {
    let out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out = out.concat(walk(full));
      else if (entry.name.endsWith(".js")) out.push(full);
    }
    return out;
  }

  const files = walk(srcRoot);
  const impRe = /(?:import\s+(?:[^;]*?\s+from\s+)?|\bimport\s*\(\s*)["']([^"']+)["']/g;
  const graph = new Map();

  for (const file of files) {
    const txt = fs.readFileSync(file, "utf8");
    const deps = [];
    for (const m of txt.matchAll(impRe)) {
      if (m[1].startsWith(".")) {
        deps.push(path.resolve(path.dirname(file), m[1]));
      }
    }
    graph.set(file, deps);
  }

  const visited = new Set();
  const stack = new Set();
  function dfs(node, trail) {
    visited.add(node);
    stack.add(node);
    for (const nxt of graph.get(node) || []) {
      assert.equal(
        stack.has(nxt),
        false,
        `Circular import detected: ${[...trail, nxt].map(p => path.relative(ROOT, p)).join(" -> ")}`
      );
      if (!visited.has(nxt)) dfs(nxt, [...trail, nxt]);
    }
    stack.delete(node);
  }

  for (const f of files) {
    if (!visited.has(f)) dfs(f, [f]);
  }
});
