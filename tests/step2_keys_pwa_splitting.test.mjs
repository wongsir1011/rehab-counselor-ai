// RehabCounselor AI - Step 2: Shared-Device Key Storage, Build-Time PWA Precache & Route Code-Splitting Tests
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function makeStorageMock() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(String(k), String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
  };
}

if (typeof globalThis.localStorage === "undefined") {
  globalThis.localStorage = makeStorageMock();
}
if (typeof globalThis.sessionStorage === "undefined") {
  globalThis.sessionStorage = makeStorageMock();
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const {
  KEY_STORAGE_MODES,
  normalizeKeyStorageMode,
  readSecretStorage,
  writeSecretStorage,
  clearAllSecretStorage
} = await import("../src/utils/sanitize.js");
const { RehabCounselorDB } = await import("../src/utils/db.js");
const { buildSwWithPrecacheManifest } = await import("../vite.config.js");

test("Step 2: writeSecretStorage / readSecretStorage enforce strict session vs local mutual exclusion", () => {
  localStorage.clear();
  sessionStorage.clear();

  assert.equal(normalizeKeyStorageMode("session"), KEY_STORAGE_MODES.SESSION);
  assert.equal(normalizeKeyStorageMode("invalid"), KEY_STORAGE_MODES.LOCAL);

  // Start in local mode -> stored in localStorage only
  writeSecretStorage("rehab_gemini_api_key", "AIza-Local-1", "local");
  assert.equal(localStorage.getItem("rehab_gemini_api_key"), "AIza-Local-1");
  assert.equal(sessionStorage.getItem("rehab_gemini_api_key"), null);
  assert.equal(readSecretStorage("rehab_gemini_api_key"), "AIza-Local-1");

  // Switch to shared-device session mode -> purges localStorage immediately and stores only in sessionStorage
  writeSecretStorage("rehab_gemini_api_key", "AIza-Session-2", "session");
  assert.equal(localStorage.getItem("rehab_gemini_api_key"), null);
  assert.equal(sessionStorage.getItem("rehab_gemini_api_key"), "AIza-Session-2");
  assert.equal(readSecretStorage("rehab_gemini_api_key"), "AIza-Session-2");

  // 1-click clear wipes both Gemini & MiniMax across both storage tiers
  writeSecretStorage("rehab_minimax_api_key", "sk-mm-secret", "local");
  writeSecretStorage("rehab_minimax_group_id", "1812345678", "session");
  clearAllSecretStorage();
  assert.equal(localStorage.getItem("rehab_gemini_api_key"), null);
  assert.equal(sessionStorage.getItem("rehab_gemini_api_key"), null);
  assert.equal(localStorage.getItem("rehab_minimax_api_key"), null);
  assert.equal(sessionStorage.getItem("rehab_minimax_group_id"), null);
});

test("Step 2: buildBackupJSON exports rehab_key_storage_mode preference while strictly excluding secrets from both tiers", () => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("rehab_key_storage_mode", "session");
  writeSecretStorage("rehab_gemini_api_key", "AIza-TOP-SECRET", "session");
  writeSecretStorage("rehab_minimax_api_key", "sk-TOP-SECRET", "local");

  const json = RehabCounselorDB.buildBackupJSON([], [], []);
  assert.equal(json.includes("AIza-TOP-SECRET"), false);
  assert.equal(json.includes("sk-TOP-SECRET"), false);
  const parsed = JSON.parse(json);
  assert.equal(parsed.data.settings.rehab_key_storage_mode, "session");
});

test("Step 2: buildSwWithPrecacheManifest injects deterministic cache version & precache asset list into sw.js", () => {
  const swTemplate = fs.readFileSync(path.join(ROOT, "public/sw.js"), "utf8");
  const out1 = buildSwWithPrecacheManifest(
    swTemplate,
    ["assets/index-AAA.js", "assets/theoryView-BBB.js", "assets/index-CCC.css", "assets/fa-solid-900.woff2"],
    "<html><body>v1</body></html>"
  );
  const out2 = buildSwWithPrecacheManifest(
    swTemplate,
    ["assets/index-DDD.js", "assets/theoryView-BBB.js", "assets/index-CCC.css", "assets/fa-solid-900.woff2"],
    "<html><body>v2</body></html>"
  );

  assert.match(out1.version, /^v2-[0-9a-f]{10}$/);
  assert.notEqual(out1.version, out2.version, "Cache version must rotate whenever assets or HTML change");
  assert.ok(out1.code.includes(out1.version));
  assert.ok(out1.code.includes("./assets/theoryView-BBB.js"));
  assert.ok(out1.code.includes("./assets/fa-solid-900.woff2"));
  assert.equal(out1.code.includes("__PRECACHE_VERSION__"), false);
  assert.equal(out1.code.includes("__PRECACHE_ASSETS__"), false);
  // Ensure generated SW remains syntactically valid JavaScript
  assert.doesNotThrow(() => new Function(out1.code));
});

test("Step 2: src/main.js lazy-loads non-dashboard views and vercel.json enforces HSTS", () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  assert.match(mainSrc, /import\(["']\.\/views\/theoryView\.js["']\)/);
  assert.match(mainSrc, /import\(["']\.\/views\/arenaView\.js["']\)/);
  assert.match(mainSrc, /import\(["']\.\/views\/coLearningView\.js["']\)/);
  assert.match(mainSrc, /import\(["']\.\/views\/analyticsView\.js["']\)/);
  assert.match(mainSrc, /import\(["']\.\/views\/settingsView\.js["']\)/);

  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  const globalHeaders = vercel.headers.find((h) => h.source === "/(.*)").headers;
  const hsts = globalHeaders.find((h) => h.key === "Strict-Transport-Security");
  assert.ok(hsts, "Strict-Transport-Security header must be present in vercel.json");
  assert.match(hsts.value, /max-age=\d+/);
});
