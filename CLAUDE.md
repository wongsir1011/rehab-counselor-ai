# RehabCounselor AI — Project Guide for Claude Code

## Project Overview
An offline-capable, local-first Single Page Application for clinical rehabilitation counseling simulation and training, integrating ACT, MI, and ICF clinical models in a Hong Kong Cantonese / Traditional Chinese context.

- **Architecture**: Modular Vanilla ES Modules (27 acyclic JS modules + 4 editable JSON content files under `src/`) + CSS3 Glassmorphism + lightweight **Vite** static bundler (zero UI frameworks, zero backend).
- **AI**: Google Gemini (structured `responseSchema` output & multimodal `inlineData` audio understanding via `geminiService.js`); speech via Web Speech STT, `MediaRecorder` Gemini Native Audio, and Web Speech / MiniMax Neural Cantonese TTS.
- **Repository**: https://github.com/wongsir1011/rehab-counselor-ai (**public**, verified 2026-10-01)
- **Deployment**: Vercel, production branch `main` → https://rehab-counselor-ai.vercel.app/

## ⚠️ Read this before touching anything

**1. Asset hashing is handled automatically by Vite.** Production builds (`npm run build`) emit content-hashed bundles into `dist/assets/`, replacing the legacy manual `?v=` query stamps. Do not re-introduce manual `?v=` import stamps.

**2. `src/` is now the live modular codebase.** All 27 JS modules and 4 JSON teaching-data files live under `src/` (`src/main.js`, `src/core/*`, `src/views/*`, `src/services/geminiService.js`, `src/data/mockData.js`, `src/content/*.json`, `src/utils/*`) with a strict acyclic dependency graph (verified by `tests/record_and_architecture.test.mjs`). The legacy root monolith (`app.js`, `geminiService.js`, `mockData.js`) has been removed.

**3. The SSOT living docs must be updated with the code.** Authority is split four ways per [ADR-0006](adr/0006-four-pillar-ssot-documentation.md): this file governs agent behaviour, `PRD.md` governs product intent, the code — **described by** `ARCHITECTURE.md` — governs actual behaviour, and `CHANGELOG.md` governs history. A code change without the matching doc update is an incomplete change.

`ARCHITECTURE.md` describes the code **as it is, not as intended** — where they differ, record the drift in its §7 rather than describing the target design. That rule exists because §3 claimed a single structured AI round-trip that the code never had, and the claim survived unchallenged for weeks.

`PRD.md` is at **v4** (approved 2026-08-29). Beyond v3 it adds: accessibility as a hard constraint (every exercise keyboard-operable, ICF must not require dragging), risk-disclosure cases that always appear with escalation steps, an item-level practice record kept in the vault, supervisor guidance carried turn-by-turn into the exported report, teaching material as editable data, a ban on the simulated client behaving as a deterministic reward function, and "No Claim Without Evidence" (no letter grades; every number about the counselor computed from their own record). It also puts **localized clinical content out of scope** — Traditional Chinese (HK) only — and writes the Phase 13 intervention feature into journey step 3.

It still deliberately **omits motivational quotes** — interface garnish is not product intent. PRD changes need owner approval and the diff shown first; never overwrite it silently, and never delete features to make the code match it.

**4. ADRs are immutable history.** `adr/*.md` records the decision as made, including its `Deciders` field. Add an Implementation Note or a new ADR; never rewrite a past decision to match present reality.

## Key Files
| File | Role |
| :--- | :--- |
| `index.html` | App shell, PWA manifest/icon links, system-fallback fonts, DOM mount points; boots `./src/main.js` and `./index.css` |
| `index.css` | Locally bundles `@fortawesome/fontawesome-free`, Glassmorphism design system, dark/light tokens (~163KB built CSS w/ FA) |
| `public/*` | `manifest.json`, `icon.svg`, and offline-shell Service Worker `sw.js` |
| `LICENSE` | MIT License |
| `e2e/app.spec.mjs` | Playwright real-browser E2E suite (11 tests incl. first-visit offline lazy-route reload, DB v2 persistence, Gemini audio, Branch & Retry, `.enc.json` crypto backup, workshop/tablet layouts & shared-device `sessionStorage` keys) |
| `src/main.js` | Thin entrypoint keeping `dashboard` eager and lazy-loading the other 5 views via dynamic `import()` into `router.js`, then booting `initApp()` |
| `src/core/*` | Reactive state, pure record & practice derivation (`record.js`), router, vault controller, accessibility runtime (`a11y.js`), clinical risk protocol (`riskProtocol.js`), live ICF clue engine (`icfClues.js`), multimodal audio core (`multimodalAudio.js`), branch retry core (`branchRetry.js`), workshop facilitator core (`classroomTools.js`), speech engine, audio synth, achievements |
| `src/views/*` | 8 view modules (`dashboardView`, `theoryView`, `arenaView`, `roleplayView`, `icfAssessmentView`, `coLearningView`, `analyticsView`, `settingsView`) |
| `src/services/geminiService.js` | AI gateway; Honest Simulation & risk prompts, `responseSchema` parsing, daily usage cap |
| `src/data/mockData.js` | Thin JSON data loader importing `src/content/*.json` |
| `src/content/*.json` | Editable teaching material (`cases.json` incl. 2 HK risk cases, `theory.json` with MI stage labels, `coLearning.json`, `meta.json`) |
| `src/utils/db.js` | `RehabCounselorDB` (`DB_VERSION = 2`) — IndexedDB vault (`sessions`, `custom_cases`, `practice_attempts`, `app_meta`), migration, atomic JSON backup/restore v2.2.0 |
| `src/utils/vaultCrypto.js` | Web Crypto API `AES-256-GCM + PBKDF2-HMAC-SHA256` encrypted backup `.enc.json` helper & envelope validator |
| `src/utils/sanitize.js` | Shared XSS escaping, case/session/report/practice-attempt allow-list sanitizers, safe localStorage helpers |
| `src/utils/exportReport.js` | Markdown & standalone print-ready A4 HTML/PDF supervision report exporters embedding SVG radar, dual notes & turn-by-turn `coachHint` |
| `vercel.json` | Vite deployment config, strict HTTP security headers (CSP `script-src 'self'`, `worker-src 'self'`), and `no-cache` for `/sw.js` |
| `tests/*.test.mjs` | Zero-dependency Node unit, security, PWA, Part B, Phase 3, P1/P2 audit & Step 2 DAG tests (`npm test`, 75 tests) |
| `playwright.config.mjs` | Playwright headless Chromium config for `npm run test:e2e` |
| `vite.config.js` / `package.json` | Lightweight Vite bundler & npm scripts (`dev`, `build`, `test`, `check`) |
| `check_syntax.py` | Project's own syntax gate — run via `npm run check` |

## Persistence (ADR-0005)
Storage is tiered: **session history and custom cases live in IndexedDB**; small settings (API keys, locale, voice, achievements, theory progress) stay in `localStorage`. The vault is read into `state.historySessions` / `state.cases` once during boot (`await hydrateVault()` inside `initApp()`, before the first `switchView`), so every render function can stay synchronous. Writes go through `persistCompletedSession()` / `persistCustomCases()`. See `ARCHITECTURE.md` §6.

## How work is sequenced

Every change follows the same rhythm, and each step gates the next:

1. **Take the next milestone from `Product_Roadmap.md`** — it is the only index for what to work on.
2. **Write `plan/NN-slug.md` before any code.** The plan states what will be built, reviews itself against the PRD (compliance, duplicate state, regressions, data-table changes), lists edge cases with decided handling, and discloses non-obvious decisions in one line. Number it to match the milestone.
3. **Get the owner's approval.** They approve or reject the whole plan; on rejection, re-judge and produce the next one.
4. **Build it**, then run `check_syntax.py` plus stub-level and real-browser verification. Record what was *not* verified — an honest "unverified" beats an unevidenced "works".
5. **Peer-review the result**: re-run the last known-good flow on the current version, check seams (who else uses what changed), execute error and edge paths, and rank findings by whether they break the Northstar or the SUCCESS clause.
6. **Update the four pillars**, then hand off for the owner to push.

Milestone plans stay small — one file each, never appended into one large document. `Product_Roadmap.md` links to them.

## Commands
Local dev server (Vite HMR):
```bash
npm run dev
```

Full verification gate (syntax + asset resolution + 75 unit/security/DAG/PWA/Part-B/Phase-3/Step-2 tests + production build + 11 browser E2E tests):
```bash
npm run check && npm run build && npm run test:e2e
```

## Git & deployment workflow
- **Do not run `git push`.** In the GitHub Desktop workflow the user handles pushes. In an owner-authorized ChatGPT Work maintenance session, authenticated connector operations may create a reviewable work branch and PR; a production-triggering merge needs owner approval.
- Credential availability is environment-specific. As of 2026-10-01 the repository is public and anonymous cloning works; an authenticated GitHub connector is available in ChatGPT Work. When the owner authorizes remote project maintenance, use a work branch and connector-created PR; do not write product changes directly to `main`. For GitHub Desktop work, retain the local commit/handoff flow. Compare live Vercel assets against the recorded source, and separately verify Production/Current and its commit.
- **Multiple clones exist on this machine.** `~/Projects/rehab-counselor-ai` is the working one. `~/.gemini/antigravity/scratch/rehab-counselor-ai` and `~/Documents/rehab-counselor-ai` are older clones — GitHub Desktop has pointed at the wrong one before.
- Commit messages are Conventional Commits with a Traditional Chinese subject, e.g. `feat(vault): 面談歷史與自定義個案遷移至 IndexedDB…`.

## Conventions
1. **Vanilla ESM + lightweight Vite only (no heavy UI frameworks or backend).** Keep modules strictly acyclic (enforced by `tests/record_and_architecture.test.mjs`).
2. **Language.** UI is Traditional Chinese (`zh-HK`); speech models default to Cantonese (`yue-Hant-HK` on Chrome, `zh-Hant-HK` on Safari).
3. **Fail loudly, no fake data.** Per the PRD, never substitute canned text for a failed AI response. The only sanctioned mock path is the explicit no-API-key offline demo mode. A previous canned "supervisor hint" fallback was removed for violating this.
4. **Never put API keys in exported files.** Vault backups deliberately exclude `rehab_gemini_api_key`, `rehab_minimax_api_key`, and `rehab_minimax_group_id` (see `EXPORTABLE_SETTINGS` in `src/utils/db.js`) so a backup can be handed to a supervisor safely.
5. **Data privacy.** No session data leaves the browser except direct client-to-API calls to Gemini/MiniMax using the user's own keys.

---
*Development moved to Claude Code in August 2026; earlier work (through ADR-0005's authorship) was done with Antigravity. Historical attributions in `adr/` and `CHANGELOG.md` reflect that and are left as written.*

## Project handoff and automated checks (2026-10-01)

See `README.md`, `PROJECT.md` and `docs/ACCEPTANCE.md` for current entry points and verified limits. Run `python3 scripts/check_project.py` alongside the existing syntax gate; the new GitHub Actions `Project checks` mirrors both. Repository housekeeping is separate from product milestones: this documentation/CI pass does not approve or implement Milestone 10, change the PRD, or rewrite historical ADRs.
