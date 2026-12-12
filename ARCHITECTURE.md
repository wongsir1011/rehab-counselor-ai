# Architecture: RehabCounselor AI

> **Status**: Living Architecture Document (SSOT for Code Structure & Technical Design)  
> **Last Reconciled**: 2026-12-12 HKT (UTC+8) — Phase 3 項目 5「機構級本機加密備份（Web Crypto API）」與項目 6「平板橫向分割畫面、手機直向堆疊與小組投影研討工具」完成：新增 `src/utils/vaultCrypto.js`（原生 `AES-256-GCM + PBKDF2-HMAC-SHA256` 250k 次疊代金鑰派生與加密信封 `.enc.json`）與 `src/core/classroomTools.js`（先隱藏參考答案與一鍵揭曉、1/3/5 分鐘討論計時、投影全螢幕專注模式），串接無 `window.prompt()` 的無障礙密碼彈窗、平板（`769px–1180px`）分割佈局與手機（`<=768px`）單欄面談室；全站共 27 支無循環 live JS 模組、65 項自動化單元測試與 10 項真實 Chromium Playwright E2E 測試。

---

## 1. System Overview
RehabCounselor AI is an offline-capable, local-first Single Page Application (SPA) engineered with vanilla ECMAScript modules (ESM) and CSS3 Glassmorphism. It requires zero backend infrastructure, ensuring total client data confidentiality and instant portability.

```mermaid
graph TD
    UI[User Interface / Views] --> State[Central Reactive State (state.js / app.js)]
    State --> Storage[(IndexedDB / LocalStorage Vault)]
    
    UI --> SpeechEngine[Speech Engine (STT / TTS Router)]
    SpeechEngine --> WebSpeech[Web Speech API (Native)]
    SpeechEngine --> MiniMax[MiniMax Neural TTS API]
    
    UI --> GeminiService[AI Gateway (geminiService.js)]
    GeminiService --> GeminiAPI[Google Gemini 3.5 / 3.8 / 4 API]
    
    GeminiService --> ResponseSchema[Structured JSON ResponseSchema]
    ResponseSchema --> State
```

---

## 2. Core Modules & Responsibilities

| Module / File | Responsibility |
| :--- | :--- |
| `index.html` | Application shell, PWA manifest/icon links, optional system-fallback fonts, DOM mount points; boots `./src/main.js` and `./index.css` (hashed by Vite). |
| `index.css` | Locally imports `@fortawesome/fontawesome-free/css/all.min.css` (woff2 webfonts bundled offline by Vite), Glassmorphism design system, dark/light semantic tokens, accessibility & reduced-motion styles. |
| `public/manifest.json` / `public/sw.js` / `public/icon.svg` | Offline-First PWA Web App Manifest, Service Worker (Network-First navigations + Cache-First same-origin static assets; never caches POST or cross-origin AI requests), and vector app emblem. |
| `LICENSE` | MIT License at repository root. |
| `playwright.config.mjs` / `e2e/app.spec.mjs` | Real-browser Chromium Playwright E2E suite (10 tests covering local FontAwesome, Light Theme contrast, keyboard-only ICF sandbox, high-risk roleplay + coachHint + Part B ICF capture, DB v2 cross-reload persistence, true `setOffline(true)` PWA reload, Gemini native multimodal audio turn, Phase 3 Item 4 Branch & Retry, Item 5 Web Crypto `.enc.json` export/restore, and Item 6 workshop tools + tablet/mobile layouts). |
| `vite.config.js` / `package.json` | Lightweight Vite static bundler (`dist/` output, content-hashed assets, zero runtime framework dependencies). |
| `src/main.js` | Thin entrypoint registering all 6 view renderers into `router.js` and booting `initApp()`. |
| `src/core/state.js` | Central reactive `state` store, `BUILTIN_CASE_IDS`, `normalizeTheoryProgress()`, `t()`, and static chrome helpers. |
| `src/core/record.js` | Single pure derivation engine (`computeCounselorRecord`, `hasEvaluation`, `radarPolygonPoints`, `evaluateAchievement`). |
| `src/core/router.js` | View registry & dispatcher (`switchView`), boot lifecycle, unsaved-interview guard, and failure cards. |
| `src/core/vaultController.js` | Vault boot hydration, persistence bridges (`persistCompletedSession`/`persistCustomCases`), backup/restore UI wiring. |
| `src/core/speechEngine.js` | Cantonese dual-engine TTS router (MiniMax + Web Speech), continuous STT, MediaRecorder Gemini native audio controller, and single-stream FFT audio visualizer. |
| `src/core/multimodalAudio.js` | Phase 3 Item 1 pure core: voice input mode normalization & capability gating (`resolveEffectiveVoiceInputMode`), MIME negotiation & allow-list validation, 8KB-chunk base64 encoder, bounded `sanitizeVocalFeedback()`, and escaped vocal feedback card renderer. |
| `src/core/branchRetry.js` | Phase 3 Item 4 pure core: deliberate-practice turn pairing (`extractRetryableTurns`), immutable branch seeding (`createBranchSeed`), original-vs-retried side-by-side comparison (`buildBranchComparison`), missing-case fallback resolution (`resolveCaseForBranch`), bounded `sanitizeBranchMeta()`, and shared escaped timeline/comparison HTML renderers. |
| `src/core/classroomTools.js` | Phase 3 Item 6 pure core: Co-Learning workshop discussion countdown state machine (`createDiscussionTimerState`, `tickDiscussionTimer`, `formatCountdown`), preset durations (`DEFAULT_DISCUSSION_PRESETS`), and facilitator answer hide/reveal visibility resolver (`resolveFacilitatorAnswerState`). |
| `src/core/audioSynth.js` | Web Audio API sound synthesizer and confetti triggers. |
| `src/core/a11y.js` | M10/D24 accessibility runtime: `prefersReducedMotion()`, `initA11yRuntime()` (delegated `[data-activate]` + `MutationObserver` silencing decorative FA icons), `bindRovingNavigation()`, `updateZoneAccessibleName()`, `enhanceModalDialog()`. |
| `src/core/riskProtocol.js` | M11/D25 HK clinical risk-disclosure detection (`detectRiskInText`), case risk profile normalization (`getCaseRiskProfile`), `HK_CRISIS_CONTACTS`, and in-room escalation panel HTML (`renderRiskEscalationPanelHTML`). |
| `src/core/icfClues.js` | Part B live in-room ICF clue extraction (`extractOfflineIcfClues`, `sanitizeIcfClues`), 1-click deduplicated ICF note capture (`appendIcfClueToNotes`), and accessible chip renderer (closes D12). |
| `src/core/achievements.js` | Achievement wall renderer, one-time reconciliation, and accessible unlock toasts (`role="status"`). |
| `src/services/geminiService.js` | AI Gateway communicating with Google Gemini REST API (`x-goog-api-key` header, `responseSchema`, daily cap, timeouts, non-deterministic Honest Simulation prompt, and risk-case Role A/B guidance). |
| `src/data/mockData.js` | Thin ESM JSON loader re-exporting teaching content from `src/content/{cases,theory,coLearning,meta}.json` (M12/D29). |
| `src/content/*.json` | Editable teaching data files (`cases.json` incl. 2 HK risk-disclosure cases, `theory.json` with MI stage labels, `coLearning.json`, `meta.json`) maintainable by Training Leads without modifying code. |
| `src/utils/db.js` | `RehabCounselorDB` (`DB_VERSION = 2`, `BACKUP_VERSION = "2.2.0"`) — IndexedDB local vault (`sessions`, `custom_cases`, `practice_attempts`, `app_meta`), bounded waits, boot migration, and atomic JSON backup/restore (backward-compatible with v2.0/v2.1). |
| `src/utils/vaultCrypto.js` | Phase 3 Item 5 pure crypto core: Web Crypto API `AES-256-GCM + PBKDF2-HMAC-SHA256` (250k iterations, random 16B salt + 12B IV) backup encryption/decryption (`encryptBackupJSON`, `decryptBackupJSON`), envelope inspection (`isEncryptedVaultEnvelope`), passphrase validation, and wrong-passphrase error classification (`WRONG_PASSPHRASE`). |
| `src/utils/sanitize.js` | Shared HTML escaping (`escHtml`), allow-list sanitizers (`sanitizeImportedCase` incl. `risk_profile`, `sanitizeSessionRecord`, `sanitizeReport`, `sanitizePracticeAttempt`, `sanitizeAvatar`), dual-note display formatter, and fault-tolerant `localStorage` helpers. |
| `src/utils/exportReport.js` | Pure Markdown (`buildSessionReportMarkdown`) & standalone print-ready A4 HTML/PDF (`buildSessionReportHTML`, embedded SVG radar, zero `<script>`, `@media print`) clinical supervision report builders & downloaders embedding turn-by-turn `coachHint`. |
| `src/views/*.js` | 8 dedicated view modules (`dashboardView`, `theoryView`, `arenaView`, `roleplayView`, `icfAssessmentView`, `coLearningView`, `analyticsView`, `settingsView`) forming a strict acyclic DAG. |
| `vercel.json` | Vite deployment config + strict HTTP security headers (CSP `script-src 'self'`, `connect-src` restricted to Gemini & MiniMax endpoints, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`). |

---

## 3. Data Flow & Conversational Pipeline

1. **Voice Input (Web Speech STT or Gemini Native Multimodal Audio)**:
   - Counselors switch between **Web Speech STT** (`webkitSpeechRecognition`, `yue-Hant-HK` / `zh-Hant-HK`) and **Gemini Native Audio** (`MediaRecorder` up to 60s / 10MB).
   - In **Gemini Native Audio** mode (requires API key & `MediaRecorder`), audio stays strictly in memory for the turn (never persisted to IndexedDB/`localStorage`), is sent once via `generateClientReplyFromAudio()` as `inlineData` over `x-goog-api-key`, and returns a 4-in-1 structured JSON payload (`transcript`, `vocalFeedback` for tone/pace/empathy warmth/observation, `reply`, `coachHint`, and `icfClues`). Only transcript text, duration metadata, and sanitized `vocalFeedback` are retained in `session.history`.
2. **AI Inference & Structured Gateway** (conforms to [ADR-0002](adr/0002-unified-structured-gemini-schema.md) since Milestone 5):
   - The user message, active case context, and conversational history are submitted to `generateClientReply()` in `geminiService.js`.
   - **One** round-trip carries a dual-persona `systemInstruction` — Role A is the Cantonese client producing `reply`, Role B is the clinical supervisor producing `coachHint` — plus `responseMimeType: "application/json"` and a lean `responseSchema` with `required: ["reply","coachHint"]` and `propertyOrdering: ["reply","coachHint"]`, so the model writes the client reply first and then analyses it within the same pass. The same ordering requirement is also stated in prose inside the instruction, so behaviour does not depend on `propertyOrdering` alone.
   - Role A is explicitly forbidden from putting narration, stage directions, or analysis into `reply` (that field is fed straight to TTS); Role B is forbidden from using the client's voice in `coachHint`.
   - The response is parsed by `parseFlexibleJson()` (models occasionally still wrap JSON in Markdown), then **strictly validated**: if either field is absent, non-string, or blank after trimming, `generateClientReply()` throws with the raw response attached rather than substituting text. `generateCoachHint()` and its canned fallback sentence were deleted.
2b. **Offline demo path (no API key)** — since Milestone 6:
   - `generateClientReply()` plays only the case's own `roleplay_flow`. There is **no generic fallback line**: a case with no authored script, or one whose script is exhausted, throws an error carrying `code: "OFFLINE_NO_SCRIPT"` or `"OFFLINE_SCRIPT_EXHAUSTED"`, which `app.js` presents as a normal boundary rather than a failure.
   - `startRoleplaySession()` refuses to open the interview room for a scriptless case while offline, showing an explanatory panel instead — enforced once, so all four entry points are covered.
   - Scripted turns are marked at three levels: the chat bubble (badge + amber left border), the persisted `history[].scripted` flag, and the Markdown export (per-line `［示範劇本］` plus a header warning).
3. **Audio Synthesis (TTS Router)**:
   - The returned `reply` is routed to `speakCantonese()`.
   - Client gender (`selectedCase.gender`) dictates voice model selection:
     - **MiniMax Mode**: Calls MiniMax v2 TTS REST endpoint with male/female timbres (`cantonese_male` / `cantonese_female`).
     - **System Fallback Mode**: Filters native browser voices for Hong Kong Cantonese (`zh-HK`) with gender keyword matching.
4. **State & DOM Update**:
   - Verbatim dialogue, supervisor hint, and timestamp append to `state.activeSession.history`.
   - DOM bubbles render with audio reactive equalizer indicators (`startVoiceFFT()`).

---

## 4. Clinical Theory Framework Integration

```
       [ACT 心理彈性六角]
  接納 ── 認知解離 ── 關注當下
  以己為景 ── 價值澄清 ── 承諾行動
              │
    [MI 動機式訪談法]
  OARS (開放提問/肯定/反映/總結)
  改變性談話 (Change Talk) 激發
              │
    [ICF 生物心理社會模型]
  健康狀況 ── 身體功能 ── 活動與參與
  環境促進/阻礙 ── 個人因素
```

---

## 5. Security & Access Model
- **Confidentiality**: Zero patient data or simulation records leave the user's browser.
- **Key Management**: API keys (`rehab_gemini_api_key`, `rehab_minimax_api_key`) are stored strictly in client-side `localStorage`. Gemini keys are transmitted exclusively in the `x-goog-api-key` HTTP header (never in URL query strings); MiniMax requests strictly respect the user's selected regional endpoint (`minimax-cn` vs `minimax-global`) with redacted Group IDs in in-memory diagnostic logs and a 6-attempt cap with 12s timeouts. **API keys are deliberately excluded from vault backup exports** (see `EXPORTABLE_SETTINGS` in `src/utils/db.js`). `vercel.json` enforces strict CSP (`script-src 'self'`, restricted `connect-src`) as browser-level defense-in-depth alongside render-time escaping and import/restore allow-list sanitization in `src/utils/sanitize.js`.

---

## 6. Persistence Layer: The Local Vault ([ADR-0005](adr/0005-indexeddb-local-vault-persistence.md))

Storage is **tiered by growth profile**, not moved wholesale:

| Data | Store | Rationale |
| :--- | :--- | :--- |
| Session history, custom cases, item-level practice attempts | **IndexedDB** (`RehabCounselorDB` v2, `src/utils/db.js`) | The data that grows over time (`sessions`, `custom_cases`, `practice_attempts`, plus `app_meta`). Hundreds of MB available. |
| Keys, locale, voice/TTS settings, achievements, theory progress | `localStorage` | A few KB total; migrating them would force `await` on every read site for zero benefit. |

**Synchronicity strategy** — `localStorage` is synchronous, IndexedDB is not, and `app.js` contains 6000+ lines of synchronous render code. Rather than convert render functions to `async`, the vault is read **once** into memory during boot:

```
initApp()  →  await hydrateVault()  →  switchView("dashboard")   // first render happens only after hydration
```

`state.historySessions` and `state.cases` are the in-memory authoritative copies that every render function reads synchronously; writes go through `persistCompletedSession()` / `persistCustomCases()`, which update memory and `await` the IndexedDB write.

**Migration** — `migrateFromLocalStorage()` runs on every boot but is a fast no-op when `localStorage` holds no bulk data. It writes to IndexedDB, **verifies every source id was persisted**, and only then deletes the `localStorage` copies — deleting them is what actually reclaims the 5MB quota. It runs on every boot (not once behind a flag) so that records written by the degraded path below are absorbed once IndexedDB recovers.

**Degraded mode** — if IndexedDB is unavailable (e.g. Safari private browsing), `hydrateVault()` falls back to reading `localStorage` and sets `state.vaultMode = "localstorage-fallback"`. The Settings page states this explicitly in red, and restore is blocked with an explanatory message rather than silently showing an empty vault — per the PRD's "fail loudly, no fake data" constraint.

**Backup / restore** — Settings → 資料保險箱 exports the full vault (sessions, custom cases, achievements, theory progress, non-secret settings) as `RehabCounselor_Vault_YYYY-MM-DD.json`, and restores it as an overwrite (validate → `clearAll()` → write). The Danger Zone reset offers a backup export before its two destructive confirmations, and calls `clearAll()` so reset data does not resurrect on the next boot.

**Bounded waits (Milestone 8)** — every promise in `db.js` now goes through `settleWithin()`, which guarantees settlement: a hard timeout (8s for `open()`, 5s for individual operations), plus the two handlers whose absence caused permanent hangs. `open()` gained `onblocked` — reproduced before the fix as a promise that never settled and never recovered, now rejecting in ~2ms with `VAULT_BLOCKED`. Every transaction gained `onabort`, which fires without `oncomplete`/`onerror` when a transaction is aborted — `clearAll()`, used by both the Danger Zone reset and backup restore, hung forever on that path.

The connection now sets `onversionchange` (close and drop the cached handle so this tab never blocks another tab's upgrade) and `onclose` (drop the cache so a dead handle is not reused). **`DB_VERSION` is still 1, so no upgrade has ever been attempted; these two handlers are the precondition that makes any future schema change safe** rather than a permanent "加載中..." for every counselor with two tabs open.

The intent (ADR-0007 rule 4) is that timeouts, blocks and aborts are **re-thrown** rather than swallowed into the existing fallback return values (`false` / `[]` / `null`), because "not responding" silently rendered as "no data" reads to the counselor as lost records.

The guard is `isVaultSignal(err)` — an explicit allow-list, because `VAULT_ERROR` values are strings while every `DOMException.code` is numeric. An earlier `if (err && err.code)` predicate matched all DOMExceptions and cost the counselor a finished, evaluated interview (D32, fixed 2026-08-31).

**Write results reach the screen.** `persistCompletedSession()` returns `{ ok, reason }`; `writeSessionToVault()` is the pure-write half, so a retry re-sends the same record without duplicating it in memory. `state.activeSession.vaultedAt` is stamped **only when the write succeeded**, which keeps the unsaved-interview guard protecting a session that has no durable copy yet. Both completion screens render a failure card naming the real reason, and offer 「重試寫入保險箱」 — a retry that does not re-run the AI evaluation, since the evaluation had already succeeded.

**Degradation reasons (Milestone 8)** — `probe()` returns `{ available, reason, message }` and `state.vaultDegradedReason` carries it (`unavailable` | `blocked` | `timeout` | `error`). The distinction is not cosmetic: under `blocked`/`timeout` the sessions are still sitting in IndexedDB, so the banner says **「你的面談紀錄沒有遺失」**, while `unavailable` (private browsing) genuinely means new records cannot be stored durably. `hydrateVault()` always completes, so `switchView("dashboard")` always runs; the degraded banner and its retry button are rendered by `switchView()` on every view.

Milestone 7's `reconcileAchievementsOnce()` is **skipped** whenever the reason is `blocked`/`timeout`/`error`, and its flag is not written. Reconciling against a vault that could not be read would revoke legitimately earned badges — a real data loss caused by a read failure.

**Write-then-remember (Milestone 9)** — `persistCompletedSession()` calls `writeSessionToVault()` first and adds the record to `state.historySessions` **only when the write succeeded**. Before this, the unshift came first and was never rolled back, so a failed write left the interface showing sessions the vault did not hold — and, because badge predicates read the same array, granted badges against records that did not exist. The degraded (`localStorage`) branch therefore builds a candidate array `[session, ...state.historySessions]` rather than serialising the live array, since the record is not in it yet. `writeSessionToVault()` is the pure-write half so the retry button can re-send the same record without a second unshift.

**Untrusted content is escaped at render (Milestone 9)** — `escHtml()` covers `&`, `<`, `>`, `"` and `'`, and is applied at all 48 insertion points carrying case fields, AI output, or session snapshots into `innerHTML`. Quotes are included because one insertion sits in an attribute value (`data-text="${f.text}"`). Markdown **export** paths are deliberately left unescaped — that output is a file for the supervisor, not DOM. Gene-code import additionally rebuilds the case object from a field allow-list, so unknown keys (including `__proto__`) never reach the vault.

**Derived values (Milestone 7)** — every number the interface states about the counselor is computed in one place, `computeCounselorRecord(historySessions)` in `app.js`, which returns `{ totalSessions, evaluatedSessions, evaluatedCount, distinctCaseIds, userTurns, radar, radarAverage }`. The dashboard, the analytics page, the longitudinal trend chart and the achievement predicates all read it; none of them aggregates on its own.

`radar` and `radarAverage` are **`null`, not `0`, when no session carries an AI evaluation**. This is deliberate and structural: D20 happened because "not evaluated" was written as `0`, then flowed silently into a coordinate formula and drew a pentagon collapsed at the centre — which reads as "this counselor scored zero". `null` breaks that formula instead of lying, so each consumer is forced to render an explicit "no record yet" state. `radarPolygonPoints(radar, maxRadius)` returns `null` for a `null` radar and the caller emits no `<polygon>`.

The `completedCasesCount` / `completedCaseIds` `localStorage` copies were **deleted** in the same pass (D7). The `sessions` object store is the only home; `buildBackupJSON()` still emits the `completedCount` / `completedIds` backup fields under their original names, but computes them from `sessions`, and `importFullBackupJSON()` ignores them on restore because they are derived. Backup format version and field names are unchanged, so older backups still restore.

---

## 7. Known Drift: Code vs. PRD (audited 2026-08-27 23:14 HKT against PRD v1; re-based on PRD v3 at 23:28 HKT)

A full clause-by-clause audit of `PRD.md` against `origin/main` (`1d531a5`, byte-identical to the live deployment) found the following. This section records **what the code actually does**; it is not a to-do list — sequencing lives in `Product_Roadmap.md`.

### Blocking the Northstar or the SUCCESS criterion

| ID | Drift | Location | PRD clause breached |
| :--- | :--- | :--- | :--- |
| ~~D1~~ | ~~Supervisor hint hidden by default and re-hidden every turn~~ | **RESOLVED (M5, 2026-08-27)**: panel renders open, every turn sets it visible, and a single `setCoachPanelVisible()` keeps panel and toggle label in sync. The toggle remains — the PRD permits dismissible, not hidden-by-default. |
| ~~D2~~ | ~~Two sequential calls, zero `responseSchema`~~ | **RESOLVED (M5)**: one `responseSchema`-constrained round-trip returning `{ reply, coachHint }`, verified by stub test asserting `callCount === 1`. |
| ~~D3~~ | ~~Canned supervisor hint on failure~~ | **RESOLVED (M5)**: `generateCoachHint()` deleted. Failures surface the real error and leave the panel in a neutral, non-clinical state. |
| ~~D4~~ | ~~Hard-coded opening hint asserting "強烈的抗拒姿態" for every case~~ | **RESOLVED (M5)**: replaced with a neutral empty state making no clinical claim. Necessary because M5 makes the panel permanently visible. |
| ~~D5~~ | ~~Offline demo returns a generic canned line when a case has no script or its script runs out, unmarked~~ | **RESOLVED (M6, 2026-08-28)**: the generic fallback is deleted. A scriptless case cannot be entered offline at all — `startRoleplaySession()` shows an explanatory panel instead — and an exhausted script says so, naming the turn count, rather than inventing dialogue. |
| ~~D6~~ | ~~SOAP/ICF drafts live only in `state.activeSession.notes`; no `beforeunload` guard anywhere; the UI nevertheless displays a green **"已安全備份"** indicator~~ | **RESOLVED (M8, 2026-08-30)**: `beforeunload` now guards any in-progress interview that has content, in-app navigation is guarded at the single `switchView()` choke point, and the green indicator is replaced by a standing amber line that says the draft lives only in this tab. Drafts are still **not** persisted — PRD OUT OF SCOPE forbids resuming an interrupted interview, so the fix is to tell the truth and intercept the exit, not to add the excluded capability. The **SUCCESS clause can now be walked end to end.** |

### Logged, non-blocking

| ID | Drift | Note |
| :--- | :--- | :--- |
| ~~D7~~ | ~~Completed-session count has three parallel homes~~ | **RESOLVED (M7, 2026-08-29)**: both `localStorage` copies deleted. `rehab_completed_cases_count` had **zero** readers; `rehab_completed_case_ids` had one (the 實戰特工 badge), now `computeCounselorRecord().distinctCaseIds`. The `sessions` store is the only home. Backup round-trip verified identical before/after restore. |
| ~~D8~~ | ~~MiniMax diagnostics persist a masked key and a plaintext Group ID to `localStorage`~~ | **RESOLVED (M9, 2026-09-02)**: three changes together — the log is no longer written to `localStorage` at all, the log **content** no longer contains any key characters (it records format and length only) or the plaintext Group ID (only whether parsing succeeded), and boot removes the old `rehab_minimax_debug_log` key so existing installs are cleaned. Verified by driving `fetchMiniMaxTTSAudio()` with a JWT-shaped key: no `****` pattern, no key fragment, no Group ID, `localStorage` entry `null`. |
| ~~D9~~ | ~~Five shipped feature areas absent from `PRD.md`~~ | **RESOLVED by PRD v3 (2026-08-27 23:28 HKT)**: Theory Hub, group projector study, MI staged drills and achievements are now written into USER JOURNEY steps 1 and 5. Motivational quotes were deliberately left out as interface garnish, not product intent. |
| ~~D10~~ | ~~Generator exposes four parameters where the PRD named three; "verified" dialogue characteristics had no verification step~~ | **RESOLVED by PRD v3**: journey step 2 now names all four parameters, and the unbacked word "verified" was dropped. |
| D11 | `sessions` has no index; ordering relies on `b.id.localeCompare(a.id)` being correct only because `"session_" + Date.now()` is fixed-width | Correct today, fragile by construction |
| ~~D12~~ | ~~ICF sandbox lives in the case catalog, not in the interview view; it does not assist SOAP drafting~~ | **RESOLVED (Part B, 2026-12-08)**: `src/core/icfClues.js` + `geminiService.js` single-round-trip optional `icfClues` surface turn-level ICF clues inside `roleplayView.js` (`#rp-icf-clues-section`) with 1-click capture directly into the counselor's live ICF notes (`state.activeSession.notes.icf`), verified by both unit tests and Playwright E2E. |

### New gaps introduced by PRD v3 (2026-08-27 23:28 HKT)

PRD v3 tightened several clauses and added one wholly new obligation. Measured against the same `origin/main`:

| ID | PRD v3 clause | Code status |
| :--- | :--- | :--- |
| ~~D13~~ | ~~**Usage Guardrail** — a per-counselor daily cap on model calls~~ | **RESOLVED (M9, 2026-09-02)**: counting lives in `callGeminiAPI()`, the single network exit all five exported functions pass through, so no call path can miss it. One logical call = one unit (internal retries are not counted separately); the counter increments **before** the request, because a failed request can still reach Google's bill. `rehab_daily_usage` (`{date, count}`, resets when the date changes) and `rehab_daily_call_cap` (default 200, adjustable 10–2000). Settings shows 已用／上限／尚餘 **next to the API key field**, per the PRD's wording. Offline demo never enters `callGeminiAPI()` and is not counted — verified. |
| ~~D14~~ | ~~Scripted demo turns must be visibly marked; scriptless cases must not be roleplayable without a key~~ | **RESOLVED (M6)**: every scripted bubble carries a "示範劇本" badge and an amber left border; `history[].scripted` persists into the vault so the session-detail popup and the Markdown export both mark demo turns for the supervisor; scriptless cases are blocked at entry. |
| ~~D1′~~ | ~~Supervisor hint visible by default on arrival~~ | **RESOLVED (M5)**, verified in-browser: hint readable with no click on the first turn. |
| ~~D6′~~ | ~~Interface **must never claim a draft is saved when it is not**~~ | **RESOLVED (M8, 2026-08-30)**: the indicator and its entire「同步中... → 已安全備份」state machine are deleted, along with the now-orphaned `@keyframes pulse-amber-dot`. The replacement makes no durability claim at all: 「草稿只存在於此分頁 · 面談結束後才寫入保險箱」. |

### Findings from the Milestone 5 peer review (2026-08-28 02:26 HKT)

Every item below was reproduced by running the app, not inferred from reading the diff.

| ID | Finding | Evidence |
| :--- | :--- | :--- |
| ~~**D15**~~ | **RESOLVED (M6, 2026-08-28)** — the failure rollback now restores the queued directives, verified in-browser: after a forced failure the retry request still carries `臨床督導即時注入指令`. *Original finding:* a supervisor intervention directive queued via the Phase 13 buttons was **silently lost** if that turn's API call failed. `app.js:3762` clears `state.activeSession.promptModifiers` *before* the request; the failure rollback added in M5 then pops the orphan history entry that used to carry the directive text. The counselor retries believing the intervention applies — it does not, and nothing on screen says so. | A/B tested with identical fetch interception against `063acdc` (pre-M5) served on a second port: old build's second request still contained `臨床督導即時注入指令`, the M5 build's did not. Violates the project principle that errors must surface rather than appear to succeed. |
| ~~D16~~ | **RESOLVED (M9, 2026-09-02)** — and the surface was **much larger than this row claimed**. The note 「this is the only such surface」 was wrong: a systematic scan found **48** insertion points carrying untrusted data into `innerHTML`, of which the supervisor panel was one. See the M9 row in §7 below. *Original finding:* The supervisor panel renders model output through `innerHTML`, so markup emitted by the model executes. An `<img src=x onerror=…>` payload **actually fired** in testing. The client's own dialogue is safe (`renderChatBubble` uses `textContent`); this is the only such surface. **Pre-existing — M5 did not worsen it**, since the old code also assigned `innerHTML` and `display:none` does not suppress `onerror`. A reachable chain exists: the case "gene code" import (`synthesis-import-btn`) accepts arbitrary base64 from another person, which can carry a prompt injection, and the payload would execute in a browser whose `localStorage` holds the API keys. | Executed in-browser; `window.__XSS` was set. |
| ~~D17~~ | ~~Phase 13 supervisor intervention absent from the PRD~~ | **RESOLVED by PRD v4 (2026-08-29)**: written into USER JOURNEY step 3, with the wording narrowed to rehearsing a specific clinical turn so it does not read as a way to puppet the client. | `grep -niE "intervention\|inject\|干預\|directive" PRD.md` returns nothing. |

Verified sound during the same review, by execution rather than assertion: the other four Gemini functions are unaffected by the `callGeminiAPI` signature change (`responseSchema === undefined` for all four under stub); two consecutive failures leave no bubble accumulation (7 → 7 → 7); a failure does not overwrite text the counselor typed while waiting; `setCoachPanelVisible()` is a top-level declaration with all three call sites after it; `clientShortName` has zero remaining references.

### Findings from the Milestone 6 peer review (2026-08-29 00:52 HKT) — both resolved in the same round

| ID | Finding | Evidence & resolution |
| :--- | :--- | :--- |
| ~~D18~~ | **Fabricated clinical evaluation in offline mode.** `generateSessionReport()` returned a hard-coded report — fixed scores (80/75/85/70/90) and a summary that named 阿強 regardless of which case was interviewed, praising the counselor for things that never happened. It fed the radar chart, was written to the vault, and was exported to supervisors with no marking. | Proven by direct module calls: two different cases and two different transcripts produced byte-identical scores and summary, and the summary still said 阿強 when the case was 美玲. **RESOLVED**: the offline branch now throws `OFFLINE_NO_EVALUATION`; the session is still finalized and vaulted with `report: null`, preserving the transcript and notes, and every consumer is guarded by a single `hasEvaluation()` predicate. |
| ~~D19~~ | **Fabricated radar defaults.** With zero sessions the Analytics radar was seeded with `{75, 60, 80, 45, 65}` and derived a grade from it, so a counselor who had never held an interview was shown "優良 (B+)" as their own standing. | **RESOLVED**: with no evaluated sessions the radar renders empty and the grade line reads 「尚無已評估的面談紀錄」. The longitudinal trend chart's simulated data was **left alone** — it already carries a `simulatedBadge` and dashed strokes, so it was honest to begin with. |

Aggregates now exclude unevaluated sessions from the **denominator** rather than counting them as zero — verified with a mixed vault (one session scored 60 across all five dimensions plus one unevaluated): the grade came out 合格 (C) with an average of 60, not 需提升 (D) at 30.

### Open finding from the F1-fix peer review (2026-08-29 02:04 HKT)

| ID | Finding | Evidence |
| :--- | :--- | :--- |
| ~~**D20**~~ | **RESOLVED (M7, 2026-08-29)** — and it was **four** places, not three: the longitudinal trend chart gated `isSimulated` on `historySessions.length < 2`, so two offline demo sessions removed the「模擬成長對照引導線」badge while `filter(hasEvaluation)` left the series empty — a chart with no badge, no data points, presented as the counselor's own. All four now branch on the evaluated count. Verified in a real browser with a vault holding only unevaluated sessions: dashboard shows `—`, the analytics radar draws no polygon, the detail popup shows an explanation card instead of a zero pentagon, and the trend chart keeps its simulated badge. *Original finding:* **"Not evaluated" is rendered as "scored zero" in three places.** The F1 fix removed the flattering fabrication but left its mirror image: a session that was never evaluated is drawn as a zero score, which is equally untrue. (a) **Dashboard** `app.js:800-802` gates the average on `historySessions.length > 0` rather than on the evaluated count, so a counselor whose vault holds only offline demo sessions sees **「0分」** and an empty ring. (b) **Session-detail popup** `app.js:5947` onward still renders the whole radar block under the heading 「本次面談技巧評分」 using the zero-filled destructuring — a pentagon collapsed at the centre reads as "this session scored zero", not "this session was not evaluated"; only the adjacent summary text was fixed. (c) **Analytics radar** `app.js:5581`/`5732` still plots the polygon from the all-zero `state.radarScores`, though the grade line beside it does correctly read 「尚無已評估的面談紀錄」. | (a) proven by evaluating the expression with `historySessions = [{report:null}]` → renders `0分` where `—` is correct. (b) and (c) proven by reading the templates: the score block and the polygon are unconditional. **Not visually confirmed** — see the note below. |

These are one defect in three locations and must be fixed in a single pass; fixing them separately would repeat the narrow-fix mistake that produced this finding. **Scheduled into Milestone 7「每個數字都來自你的紀錄」on 2026-08-29**, together with the hardcoded dashboard "Competence Radar", the unconditional mastery claim at the end of the MI drill, and the mismatched「知識探險家」badge — all four are the same pattern: a claim about the counselor that is not computed from their record. Traces to the same PRD clause as D18: presenting the counselor with a clinical conclusion that does not exist.

> **Verification note**: the browser pane stayed at `visibilityState: "hidden"` throughout that review, so every asynchronous IndexedDB call timed out and the app did not finish `hydrateVault()` on boot. D20 rests on code and expression-level evidence, not on screenshots. The pre-commit round did exercise the browser, but it covered the *post-interview completion screen* and the *mixed-denominator* case — not "dashboard with only unevaluated sessions" or "detail popup of an unevaluated session", which is exactly why these slipped through.

### PRD v3 ↔ code calibration (2026-08-29 03:27 HKT)

Audited against `PRD.md` **v3** on disk — the v4 draft raised the same day was **not approved and not written**, so v3 remains the source of product truth. Code audited was `origin/main` = `9988551`, verified byte-for-byte against the five files served from the Vercel deployment.

~~**The SUCCESS clause cannot currently be walked end to end.**~~ **RESOLVED (M8, 2026-08-30).** At the time of this audit it stated that the counselor *"attempts to leave the page mid-interview and is stopped by a warning"* while `beforeunload` appeared **zero** times — which reframed D6 as blocking the PRD's own demo script. M8 added the guard and verified it by dispatching real `beforeunload` events: intercepted with SOAP content, intercepted with ICF content only, **not** intercepted when the room is empty or the notes are whitespace only.

| ID | Finding | Evidence |
| :--- | :--- | :--- |
| ~~**D21**~~ | **RESOLVED (M12, 2026-12-05)**: `DB_VERSION = 2` introduces the `practice_attempts` store (`mi_drill`, `icf_sandbox`, `case_created`), persisted via `persistPracticeAttempt()` and summarized by `computePracticeSummary()`. `evaluateAchievement()` now verifies all six badges against durable vault records (`first_session`, `empathy_master`, `combat_specialist`, `theory_explorer`, `icf_expert`, `case_creator`), returning `null` only for pre-v2 legacy vaults with zero practice attempts so previously earned badges are not unfairly revoked on upgrade. | Automated verification in `tests/phase1_m10_m12.test.mjs`. |
| ~~D22~~ | **RESOLVED (M12, 2026-12-05)**: Removed the broken EN / 简中 `.locale-selector` buttons from `index.html`, locked `state.locale = "zh-HK"` across boot and backup restore (`state.js`, `router.js`, `vaultController.js`), removed the motivational-quote carousel and `quoteIntervalId` from `dashboardView.js`, and removed the fabricated `"小組投票 68%/16%/11%/5%"` percentages from `coLearningView.js`. | Automated verification in `tests/phase1_m10_m12.test.mjs`. |
| ~~D23~~ | **RESOLVED (M12, 2026-12-05)**: Added explicit change-stage labels (`stage`, e.g., 「前意向期」、「矛盾期」、「準備期」) to all MI OARS drill items in `src/content/theory.json` and rendered stage badges in `src/views/theoryView.js`. | Automated verification in `tests/phase1_m10_m12.test.mjs`. |

**Verified sound in the same pass**, by execution rather than assertion: no OUT OF SCOPE clause is violated — the initial `LMS`/`credential` grep returned six hits that all proved to be `miniMax**xApi**Key` matching the `xapi` pattern, and both `password` hits are the API-key input fields, not a login. The access model matches the PRD exactly. Journey steps 1, 2, 3 and 5 are met; Capabilities & Voice, AI Gateway & Validation, and Roles & Access are met in full.

### Gaps introduced by PRD v4 (approved 2026-08-29 05:53 HKT)

Tightening the PRD moves the code further from it. These are deliberately recorded known distances, not oversights. Measured against the same `origin/main` = `9988551`.

| ID | PRD v4 clause | Code status |
| :--- | :--- | :--- |
| ~~**D24**~~ | ~~**Everyone Can Operate It** — every exercise keyboard-operable, screen-reader legible, nothing dependent on dragging, motion respects the reduced-motion preference~~ | **RESOLVED (M10, 2026-12-05)**: Added `src/core/a11y.js` (`initA11yRuntime`, `bindRovingNavigation`, `updateZoneAccessibleName`, `enhanceModalDialog`, `prefersReducedMotion`), `.skip-link` to `#content-view-mount` (`tabindex="-1"`), `href="#..."` + `aria-current="page"` on all 6 nav items, global `:focus-visible`, `@media (prefers-reduced-motion: reduce)` + JS guards in `audioSynth.js` & `arenaView.js`, fixed `.popup-overlay` hidden focus trap (`visibility: hidden`), removed `window.prompt()`, and replaced drag-only ICF boards (`icfAssessmentView.js` & `theoryView.js`) with unified keyboard/click/drag roving-tabindex select-then-place boards + `role="status"` live announcements. Real-browser VoiceOver walkthrough remains pending owner acceptance. |
| ~~**D25**~~ | ~~**Risk Is Practised, Never Improvised** — labelled risk-disclosure cases, always shown with escalation and referral steps~~ | **RESOLVED (M11, 2026-12-05)**: Added `src/core/riskProtocol.js` (`HK_CRISIS_CONTACTS`, `DEFAULT_ESCALATION_STEPS`, `detectRiskInText`, `getCaseRiskProfile`, `renderRiskEscalationPanelHTML`), authored 2 HK risk-disclosure cases (`case_08_suicide_risk` & `case_09_domestic_abuse`) in `src/content/cases.json` with pre-entry `.risk-disclosure-badge` + Arena `risk` filter + in-room `role="alert"` escalation panel (rendered on entry for labelled risk cases and triggered dynamically on risk keywords in live dialogue). |
| ~~**D26**~~ | ~~Item-level practice record in the vault; wrongly answered drill items come back~~ | **RESOLVED (M12, 2026-12-05)**: Bumped `RehabCounselorDB` to `DB_VERSION = 2` (`practice_attempts` store, backup `v2.2.0`), persisted every MI OARS answer / ICF completion / case creation via `persistPracticeAttempt()`, and added adaptive **「錯題強化模式」** in `theoryView.js` driven by `computePracticeSummary().wrongItemIds`. |
| ~~**D27**~~ | ~~The exported session report carries, turn by turn, the guidance the AI gave~~ | **RESOLVED (M11, 2026-12-05)**: `roleplayView.js` now persists `coachHint` on each client turn in `session.history`, `analyticsView.js` renders persisted `coachHint` in the Session Detail Popup Transcript tab, and `buildSessionReportMarkdown()` in `src/utils/exportReport.js` embeds `> **[AI 臨床督導當時提示]**` turn by turn for supervisor audit. |
| ~~**D28**~~ | ~~**Honest Simulation** — the simulated client must not be a deterministic reward function~~ | **RESOLVED (M11, 2026-12-05)**: Replaced deterministic technique→compliance wording in `src/services/geminiService.js` with explicit non-deterministic clinical uncertainty guidance (good technique raises probability over multiple turns without guaranteeing compliance) plus risk-disclosure guidance for Role A/B. |
| ~~**D29**~~ | ~~**Teaching Material Is Data** — extendable by a Training Lead without code changes~~ | **RESOLVED (M12, 2026-12-05)**: Extracted all teaching content from `mockData.js` into editable JSON files under `src/content/{cases,theory,coLearning,meta}.json` and added a **「培訓主管教材管理」** JSON template export & case-pack import panel in `settingsView.js`. |
| ~~D30~~ | ~~**No Claim Without Evidence** — no letter grades; every claim computed from the counselor's own record~~ | **RESOLVED (M7, 2026-08-29)**: the four letter grades are gone; the hardcoded dashboard radar polygon and its "極佳 (A) / 優良 (B+)" footer are computed from the record or say 「尚無已評估的面談紀錄」; the MI drill states `score / max` with a verdict matched to the actual ratio; badge criteria match their descriptions; and the practice-support statement appears at all five score/guidance surfaces including the exported report. Four further same-pattern claims found during the build were fixed with it — see the M7 row below. |
| ~~**D31**~~ | ~~**Security & Secrets** — model output rendered as text, never as markup~~ | **RESOLVED (M9, 2026-09-02)**: `escHtml()` applied at all 48 untrusted insertion points, plus a field allow-list on gene-code import. The clause's second half — 「so **imported case content** cannot reach the browser through it」 — turned out to be the more urgent half: import validated only that three fields *existed* and wrote arbitrary objects straight into the vault. |

### Findings from the Milestone 7 build (2026-08-29)

Four additional claims of the same family were found by reading the code during the build and fixed in the same pass. They were never separately numbered because they are the same defect as D30, in different locations.

| Location | Claim it made | Now |
| :--- | :--- | :--- |
| `mockData.js` `mini_radar_desc` | 「平台整合自學表現與 **SOAP 評核**的雷達圖」 | No code path ever integrated self-study progress or SOAP notes into that chart. Reworded to name its real source: the counselor's evaluated sessions. |
| Analytics 「專家培訓建議」 | 「你目前在 ACT 的心理彈性概念上**自學非常充足**」, hardcoded — shown at 0/9 modules | Derived: names the theory modules actually incomplete, or the lowest-scoring dimension in the record; makes no claim when there is neither. |
| Co-Learning Studio closing panel | 「同工小組…**深化了**對於 MI…的實戰心得」, regardless of answers | States the item count completed and points at the next activity. |
| 「初試啼聲」 badge | Description says *"and generated an evaluation report"*, but it was granted after offline sessions that have no evaluation | Criterion now requires an evaluated session, matching the description. |

**A second bug was caught by the peer-review read, not by the tests**: `reconcileAchievementsOnce()` checked its once-only flag as `done.value.done`, but `RehabCounselorDB.getMeta()` returns the **value itself** (`req.result.value`), not the `{key, value}` record — so the flag never matched and reconciliation re-ran on every boot. It is idempotent in effect, which is exactly why the first round of tests passed for the wrong reason. Fixed to `done.done` and re-verified across two boots with the badge deliberately re-seeded in between.

**One bug was caught by the milestone's own test, not by reading the code**: the first version of `evaluateAchievement("theory_explorer")` returned `false` when the MI drill had not been run in the current session — so a legitimately earned badge was revoked on **every page reload**, because `miGameScore` resets to 0 on boot. The predicate now returns `null` (cannot verify) in that case and `false` only when the *persisted* theory progress proves non-compliance. Re-verified: badge retained across reloads when theory modules are complete, revoked when they are not.

**The one-time reconciliation** (`reconcileAchievementsOnce()`, flagged in `app_meta`) revokes only badges whose criteria are verifiably unmet, shows a one-time explanation on the badge wall, and is idempotent — verified by seeding all six badges against a record that justifies four.

### Findings from the Milestone 8 build (2026-08-30)

**A correction to the roadmap's own claim.** `Product_Roadmap.md` said the boot hang could be triggered by simply opening two tabs. Measured: it cannot, today. `DB_VERSION` has always been 1, so no upgrade is requested and `onblocked` never fires — two tabs were opened and both booted normally. The defect was **loaded but unfired**: the first `DB_VERSION` bump would have hung every counselor with two tabs open, permanently, because the holding tab had no `onversionchange` to let go. The other two paths (transaction abort; IndexedDB not responding in a throttled tab) were live. The PRD's "or unresponsive" clause required the fix regardless of trigger.

**The strongest evidence came from an accident.** Mid-verification the tool environment began throttling IndexedDB (`indexedDB.databases()` answered normally while `indexedDB.open()` timed out indefinitely). In exactly that state, a stale-cached **M7 build** was observed sitting at 「加載中... / 請稍候...」 with an empty content area and **not one line in the console** — the defect verbatim. The M8 build under the identical condition rendered the dashboard, showed 「本機儲存沒有回應 · 你的面談紀錄沒有遺失」 with a working retry button, and logged two deliberate, explanatory warnings.

**One bug was caught by the milestone's own test.** The first version of the in-app guard asked for confirmation, and on "yes" navigated away — but left `state.activeSession` holding the abandoned draft. `hasUnsavedInterview()` therefore stayed true forever, so **every subsequent navigation and every tab close asked the same question again about an interview the counselor had already abandoned.** `discardActiveInterview()` now clears the in-memory copy once the counselor confirms (and on the 放棄返回 button), and only for sessions without `vaultedAt` — the report page and the exporter still need `activeSession` after finalization.

**A structural fix, not a workaround.** The "正在評估" state used to *replace* `#content-view-mount`, which is why a failed evaluation could only `switchView("arena")` and throw the whole interview away: the room's DOM was gone and re-rendering it via `startRoleplaySession()` would rebuild `state.activeSession` and wipe the transcript. It is now a non-destructive overlay. Verified: forcing a failure leaves the counselor in the room with all three bubbles, the SOAP notes and the coach hint byte-identical, and a retry then completes normally.

**Known, unhandled, and recorded**: the interview room is largely illegible in the light theme. M8's own new elements are readable in both themes (measured), but the room's pre-existing hardcoded panel backgrounds are not — this is the §8 issue, and rebuilding a whole view's light theme is outside the "presentation work rides along with the screen you touch" rule that M8 applied to its own components.

### Findings from the Milestone 8 peer review (2026-08-31 13:28 HKT)

Reviewed in a browser with IndexedDB **working** — Milestone 8's own verification ran entirely in degraded mode because the tool environment was throttling IndexedDB at the time, so the normal-mode paths had never been exercised. M5, M6 and M7 were re-run end to end in normal mode first and showed no regression: empty-vault dashboard, full interview → evaluation → vault write to IndexedDB (not localStorage), analytics figures with no letter grades, backup round-trip, offline demo marking, single structured round-trip.

| ID | Finding | Evidence |
| :--- | :--- | :--- |
| ~~**D32**~~ | **RESOLVED (M8 補完, 2026-08-31)**: replaced with an explicit allow-list, `isVaultSignal(err)` — `VAULT_ERROR` values are strings, `DOMException.code` is numeric, so the type alone separates them, plus a `Set` guard. Verified by isolation test across ten error shapes. The fix went further than the predicate: `persistCompletedSession()` now returns `{ok, reason}`, `vaultedAt` is stamped **only on success** so the guard keeps protecting an unwritten interview, and both completion screens say what actually happened instead of the hardcoded 「面談已完成並存入保險箱」. A **「重試寫入保險箱」** button re-sends the same record without re-running the AI evaluation. *Original finding:* **`if (err && err.code) throw err` is a wrong assumption, and it loses interviews.** The predicate was written to re-throw only this project's `VAULT_ERROR` codes, but **every `DOMException` carries a truthy numeric `.code`** (`AbortError` 20, `QuotaExceededError` 22, `NotFoundError` 8), so all native IndexedDB errors are now re-thrown instead of falling back to `false`/`[]`/`null`. Consequence, reproduced end to end: an interview whose AI evaluation **succeeded** but whose vault write failed shows 「評估報告生成失敗」 (wrong — the evaluation worked), then the guard asks the counselor to confirm leaving a page they never asked to leave; answering yes loses three bubbles and the SOAP notes, and the already-paid-for scores with them. Before Milestone 8, `saveSession()` returned `false`, `persistCompletedSession()` alerted 「未能寫入本地保險箱」, and the flow **continued to the full report screen**, which the counselor could export. This is a Milestone 8 regression against ADR-0007's own rule 4. | Measured `.code` on three DOMException types; drove the full chain by patching `db.transaction` to abort mid-write |
| ~~**D33**~~ | **RESOLVED (M8 補完, 2026-08-31)**: root cause fixed by `normalizeTheoryProgress()`, applied at all three read points — it **fills in missing keys without resetting existing ones** (verified: an all-`true` record round-trips unchanged). The pollution source is closed too: `buildBackupJSON()` now omits the field entirely when the key is absent rather than writing `{}`. Two layers of protection added on top: `initApp().catch()` renders a boot-failure screen with the real error and two ways forward, and `switchView()` wraps its render calls so a failing view shows its own error card instead of silently leaving the previous page under a new title. *Original finding:* **An exception during first render still leaves a blank screen with no explanation.** `initApp().catch()` logs to the console and does nothing else. Triggered naturally by restoring a backup whose `theoryProgress` is `{}` (which `buildBackupJSON()` writes whenever the key is absent): `state.theoryProgress.act` becomes undefined and `renderDashboard` throws on `.act.info`. The counselor sees the correct title, an **empty** content area, no error, no button. On the analytics page it is worse — `innerHTML` is never assigned, so the **previous page's content stays** under the new title (verified: title 「學習分析與歷程」 above the settings page). **Pre-existing, not introduced this round** — the three relevant code sites are byte-identical in `HEAD~1`, and `git diff` touches `theoryProgress` zero times. Recorded here because it defeats Milestone 8's own promise by a different route than the vault hang, and because M8 built the mechanism (`renderVaultLoadingState()`) that could report it but never wired it to the catch. | Reproduced via backup restore; confirmed pre-existing by two-version code comparison |
| ~~**D34**~~ | **RESOLVED (M8 補完, 2026-08-31)**: classification moved into a single `classifyVaultError()` shared by `probe()` and `vaultReasonFromError()` (they previously each carried their own, and two copies drift). `VersionError` gets its own `version` category — 「你開啟的是舊版程式 … **你的面談紀錄沒有遺失** … 請強制重新整理」 — and `unavailable` is now reserved for `SecurityError`/`InvalidStateError`, the cases where storage genuinely cannot be used. *Original finding:* **The degraded banner gives a wrong diagnosis on `VersionError`.** `probe()` classifies only `VAULT_BLOCKED` and `VAULT_TIMEOUT`; every other failure falls into `unavailable`, whose wording is the most specific and most likely wrong one: 「本機儲存不可用 / 可能是無痕瀏覽視窗…改用一般瀏覽視窗開啟即可恢復」. With a database at v2 and code at v1 — which any future `DB_VERSION` bump plus a cached old `app.js` produces, and which was observed during this very review — the advice is useless and, critically, the banner **omits** 「你的面談紀錄沒有遺失」 while the dashboard shows 「互動 0 輪」. The counselor is shown zeroed figures next to a sentence that does not say their data survived. | Reproduced by upgrading the database to v2 from a second tab, then reloading |

**Non-blocking, recorded for completeness:**

| ID | Finding |
| :--- | :--- |
| D35 | `tx.onabort` never wins the race when requests are in flight — the request error bubbles to `tx.onerror` first and `settleWithin`'s `settled` flag discards the later `onabort`. Behaviour is still correct (1ms rejection, no hang), but `VAULT_ERROR.ABORTED` is dead code in the common case, and the CHANGELOG's 「補上 onabort」 overstates what was achieved. |
| ~~D36~~ | **RESOLVED (M8 補完)**: the previous inline value is remembered and restored; computed `position` returns to `static`. |
| ~~D37~~ | **RESOLVED (M8 補完)**: the banner is removed before being re-inserted. Verified by calling the renderer three times in a row — one banner, and zero after returning to normal mode. |
| ~~D38~~ | **RESOLVED (M8 補完)**: both rules deleted; `app.js` carries zero references. |
| D39 | The degraded banner does not appear in the interview room or the report screen, because neither goes through `switchView()`. Judged acceptable — the counselor passes through the case lobby (which does render it) to reach either. |

**Verified sound in the same pass**, by execution: `switchView()`'s new boolean return is consumed by exactly one of eleven call sites (`initNavigation`), the other ten ignore it as they ignored the previous `undefined`; the ICF sandbox seam is clean (entering and leaving `icf_board` neither triggers nor is blocked by the guard); `vaultedAt` is set on both the evaluated and the offline-no-evaluation paths (they share one `persistCompletedSession()` call) and is **absent from the backup file**, confirming it never reaches an object store; the retry button's **success** path — unverified last round — recovers in 404ms and the vault is genuinely readable and writable afterwards, not merely banner-free; `onversionchange` was directly observed letting a v2 upgrade through, against the permanent silent queue produced by a tab running the pre-M8 build.

### Findings from the Milestone 9 build (2026-09-02 10:24 HKT)

**D31's recorded scope was wrong by a factor of 48.** `ARCHITECTURE.md` claimed the supervisor panel was 「the only such surface」. A systematic scan of untrusted-data insertion points found: case fields 25, ICF factors 10 (including one **attribute-value** position, `data-text="${f.text}"`), session snapshots 5, AI quiz 4, AI summary 2, transcript 1, coach hint 1.

**The most dangerous path never touches the model at all.** Gene-code import (`app.js:3572`) checked only that `id`/`name`/`health_condition` *existed*, then wrote the decoded object straight into `state.cases` and `persistCustomCases()` — permanent vault storage. An attacker hands a counselor a base64 string; importing it executes arbitrary JS in the browser whose `localStorage` holds the Gemini key. The PRD's wording 「so **imported case content** cannot reach the browser through it」 names exactly this.

Two defences, both necessary: `escHtml()` at render (which also protects malicious cases **already sitting in the vault** from before the fix — an allow-list alone cannot reach those), and a field allow-list at import (which stops unknown fields, including `__proto__`, from ever being stored).

**The attribute-value case required escaping quotes**, which Milestone 8's `escapeHtmlText()` does not do — it is DOM-based and only handles `<`/`>`/`&`. The two now have documented, separate roles: `escapeHtmlText()` for error messages (element content), `escHtml()` for untrusted data (safe in both positions). Verified: after escaping, `dataset.text` still reads back the original string, so ICF drag-and-drop matching is unaffected.

**C1 (from the 2026-08-31 peer review) is closed by the same milestone.** `persistCompletedSession()` now writes first and only adds to `state.historySessions` on success. Because dashboard figures, analytics aggregates, radar and **badge predicates** all read that array through `computeCounselorRecord()`, one ordering change fixed all of them at once — verified: a failed write now leaves badges `[]` where it previously granted `first_session` and `empathy_master` against an empty vault.

**Deliberately not fixed**: the daily-cap input does not follow the light theme. Measured against its neighbour — the Gemini key field behaves identically in both themes (`.form-group input` wins on specificity and is dark-on-light in both). Making this one input light would make it inconsistent with the field beside it. The rule was removed and the reason recorded in `index.css`; the settings page's light theme belongs to the §8 design-system work.

### Findings from the Milestone 9 peer review (2026-09-02 11:38 HKT) — all fixed in the same round

**The import allow-list ate the offline script.** `sanitizeImportedCase()` looked for `x.text` on each `roleplay_flow` entry, but the real shape is `{ user, ai_reply, coach_hint }` — no `text` field at all. Every entry was judged invalid and dropped. Measured on the full user path: sharing 阿強's gene code, importing it (「🎉 成功導入」), then opening it offline produced 「此個案未附示範劇本，無法對話」 — a 3-turn script destroyed by the import itself, with a success message. Fixed by cleaning the real fields; an entry needs both `ai_reply` and `coach_hint` to count, because a turn without a hint leaves the supervisor panel blank with no explanation. The import notice now reports dropped turns — counting only top-level keys hid this, since `roleplay_flow` still existed as an empty array.

**Then four escape gaps surfaced while re-running the security sweep.** `completion: 1` — the offline completion screen fired. Root cause: `historyText` is the name of **two different variables** — one feeds a `<pre>` via `innerHTML` (`app.js:5300→5326`), the other builds the Markdown export (`app.js:7893→7929`). Grepping for `.map(h => …)` and seeing an export-shaped string, I classified it as export **twice** — once while building, once while reviewing.

Re-scanning by a different method — enumerate `innerHTML` templates first, then look for un-escaped data inside them, rather than grepping by field name — found four (offline completion transcript and notes, report-page notes backup, detail-popup SOAP tab) and then three more:

| Location | Why it mattered |
| :--- | :--- |
| `app.js:1608` | The mystery-box picks from `state.cases`, which **includes imported cases** |
| `app.js:5649` | **The write side of `data-text` was escaped in M9; the read-back side was not.** `getAttribute("data-text")` returns the original string and went straight into `innerHTML` — the attack still fired on drag-and-drop. Half an escape is no escape. |
| `app.js:7137` | Browser voice names — system-supplied rather than counselor input, low risk, handled for consistency |

The same scan confirmed 18 `state.theoryProgress.*` insertions are booleans mapped to CSS variable names (not data), and that `opt.text` / `ach.name` / `node.name` come from `mockData.js` — teaching material, trusted and possibly intentionally formatted.

Verified after fixing: a malicious case planted **in the vault** walked through the mystery box, case lobby, ICF sandbox (with an actual drag-and-drop), interview room, a scripted turn, the completion screen, history cards and the detail popup's SOAP tab — `window.__XSS` stayed **0** throughout. Counselor-typed markup in the notes field also renders as text. Markdown export still contains no `&lt;`/`&amp;`/`&quot;`.

### Confirmed sound

- **Access model matches the PRD exactly** — single-user, local-first, no accounts, no server-side gate to bypass, no multi-tenant data. Nothing added beyond the PRD, nothing missing from it.
- **Nothing in OUT OF SCOPE is violated.** The Co-Learning Studio reads `MOCK_CO_LEARNING_CASES[0]` entirely locally — no WebSocket, WebRTC, or backend — so it is not a "multi-counselor synchronous conference room".
- **Storage schema is clean**: three object stores (`sessions`, `custom_cases`, `app_meta`), all in use, no orphan stores. `DB_VERSION` is still 1 and `onupgradeneeded` only creates absent stores, so no destructive migration has ever run. The ADR-0005 migration verifies every source id landed in IndexedDB *before* deleting the `localStorage` copies — verified by live browser test.
- `custom_cases` carries a latent orphan risk: `persistCustomCases()` only `put`s, never `delete`s. No delete UI exists today, so there are no orphans — but adding one without a matching delete path would strand records.

---

## 8. Presentation Layer: measured state (2026-08-29)

Recorded because these numbers explain why visual consistency is expensive to maintain, and because they are not visible from any single file.

> **量測方法**（2026-09-03 重數，記錄下來讓日後的數字可以比對而非重新發明）：
> inline style = `grep -o 'style="' app.js | wc -l`；class = 同法數 `class="`；
> 類別選擇器 = `grep -cE '^\.[a-zA-Z][a-zA-Z0-9_-]*[^{]*\{' index.css`（只數規則開頭，不含續行）；
> 淺色覆寫 = `grep -c '\[data-theme="light"\]' index.css`；權杖引用 = `grep -o 'var(--' app.js | wc -l`。

**Styles live mostly outside the stylesheet.** `app.js` carries **801** inline `style="…"` attributes against **739** `class` attributes, while `index.css` defines **416** class-rule openings. (Milestones 7–9 moved in the right direction on the first two — new components were written with classes rather than inline styles — but the ratio is still roughly one inline style per class.) **187** of those inline styles exceed 100 characters (longest 524). Most visual decisions are therefore made inside template literals rather than in a stylesheet.

Two consequences follow directly:

1. **No scale can hold.** Across `app.js` and `index.css` there are **447** `font-size` declarations using **71 distinct sizes** (70 in `rem`, 1 in `px`); **190 of them sit between 0.70rem and 0.85rem**, a handful of steps inside a 2.4px range, which cannot express hierarchy. Spacing uses **20** distinct px values (including 1, 2, 3, 5, 7px), border-radius **11**, and there are **6** ad-hoc breakpoints (420/500/650/768/900/950px).

   > The distinct-size count rose from the 45 recorded on 2026-08-29 to 71, while the crowded 0.70–0.85rem band *fell* from 219 to 190. Both moved for the same reason: Milestones 7–9 added their components as CSS classes with their own sizes rather than as inline styles inside the existing band. That is the right direction for maintainability and the wrong one for the scale — it confirms the section's own point that a design system, not another milestone's good intentions, is what fixes this. Counted with `grep -oE 'font-size:\s*[0-9.]+(rem|px)'` over both files; spacing and radius counts re-run unchanged.
2. **The light theme cannot fully apply.** Inline styles outrank any selector, and **155** colour literals are hardcoded inside them (most frequently `rgba(255,255,255,0.02)` and `rgba(255,255,255,0.05)`, 11 times each — white surface tints that create depth on a dark ground and vanish on a light one). `index.css` carries only **44** `[data-theme="light"]` override rules against 416 class-rule openings — 34 originally, +2 in Milestone 7 (`#radar-recommendation-panel`, whose hardcoded `rgba(10,15,30,0.85) !important` put dark text on a dark panel), +4 in Milestone 8 (draft-status line, degraded banner, evaluating overlay), +4 in Milestone 9 (write-failure card, boot/view failure cards, usage panel). Each increment follows the roadmap's rule that presentation work rides along with whichever milestone touches a screen; none attempted a whole view. **Milestone 9 deliberately removed one such override** — the daily-cap input — after measuring that the neighbouring Gemini key field is dark-on-light in *both* themes, so styling one input correctly would make it inconsistent with the field beside it. The interview room remains largely illegible in the light theme — measured during the M8 peer review, the CSS tokens *do* switch correctly (`--text-muted` → `rgb(100,116,139)`), and the fault is the room's hardcoded panel backgrounds. Inline styles do also use design tokens — **707** `var(--…)` references — so the escape hatch is the exception, not the rule.

**Motion and focus**: **26** `@keyframes` with **0** `prefers-reduced-motion` handling; 9 `:focus` rules but no `:focus-visible`. (Milestone 8 deleted `pulse-amber-dot` and added none, so the count is unchanged; `prefers-reduced-motion` remains **D24** and unaddressed.)

The token layer itself is sound: **32** CSS variables (14 accent, 10 nested surface, 6 text, 6 illustration, 5 card, 4 shadow, 4 background, 1 transition). The problem is not the absence of tokens, it is that half the interface does not go through them.

> **Phase 2 進展（2026-12-05）**：已在 `index.css` `:root` 與 `[data-theme="light"]` 建立完整語義表面／邊框／字級 tokens（`--surface-panel`、`--surface-elevated`、`--surface-subtle`、`--surface-input`、`--surface-input-focus`、`--surface-code`、`--surface-modal`、`--surface-drawer`、`--surface-projector`、`--surface-card-front`、`--surface-card-back`、`--surface-bubble-ai-speaking`、`--border-subtle/default/strong`、`--text-xs..2xl`），移除所有破壞淺色主題的深黑 `!important` 覆寫（`.co-projector-panel`、`.co-dialogue-segment-box`、`#radar-recommendation-panel`、`.hud-log-stream`、`.chat-bubble.bubble-ai.is-speaking`）與 `.form-group input`／`.daily-usage-cap-input` 淺色不一致問題，並將全站視圖中硬編碼的深色與半透明白底行內樣式全數改為語義 CSS 變數（`tests/phase2_design_system.test.mjs` 持續守衛）。同時完成 D22 徹底收斂（以 AST 移除全站 200+ 處 `state.locale === "en"`／`"zh-CN"` 死分支）及臨床用語統一。實機瀏覽器深淺雙主題視覺逐頁驗收仍待擁有者確認。
