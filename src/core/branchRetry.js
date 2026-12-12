// RehabCounselor AI - Phase 3 Item 4: Branch & Retry Deliberate Practice Core
// Pure helpers for pairing turns, seeding branch interviews, building side-by-side
// comparisons, sanitizing branch metadata, and rendering escaped HTML cards.
// Imports only sanitize.js to preserve strict acyclic DAG.
import { escHtml } from "../utils/sanitize.js";

function cleanBranchText(raw, maxLen) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ").trim().slice(0, maxLen);
}

function deepCloneHistory(slice) {
  return JSON.parse(JSON.stringify(Array.isArray(slice) ? slice : []));
}

/**
 * Pair each counselor (user) turn with its immediate client (model) reply.
 * Returns immutable snapshots containing a deep-cloned `priorHistory` prefix.
 */
export function extractRetryableTurns(history) {
  if (!Array.isArray(history) || history.length === 0) return [];
  const turns = [];
  let turnNumber = 0;

  for (let i = 0; i < history.length; i++) {
    const entry = history[i];
    if (!entry || entry.role !== "user") continue;
    turnNumber += 1;

    const nextEntry = (i + 1 < history.length && history[i + 1] && history[i + 1].role !== "user")
      ? history[i + 1]
      : null;

    turns.push({
      turnNumber,
      userIndex: i,
      userText: typeof entry.text === "string" ? entry.text : "",
      userInputMode: entry.inputMode === "audio" ? "audio" : "text",
      originalClientReply: nextEntry && typeof nextEntry.text === "string" ? nextEntry.text : "",
      originalCoachHint: nextEntry && typeof nextEntry.coachHint === "string" ? nextEntry.coachHint : "",
      originalVocalFeedback: nextEntry && nextEntry.vocalFeedback ? nextEntry.vocalFeedback : null,
      scripted: !!(nextEntry && nextEntry.scripted),
      priorHistory: deepCloneHistory(history.slice(0, i))
    });
  }
  return turns;
}

/**
 * Create an immutable branch seed anchored at `userIndex` of a source session.
 */
export function createBranchSeed(sourceSession, userIndex, caseDetails = null) {
  const history = Array.isArray(sourceSession?.history) ? sourceSession.history : [];
  const turns = extractRetryableTurns(history);
  const target = turns.find((t) => t.userIndex === userIndex);
  if (!target) return null;

  return {
    sourceSessionId: typeof sourceSession?.id === "string" ? sourceSession.id : "",
    sourceCaseId: (caseDetails && caseDetails.id) || (sourceSession && sourceSession.caseId) || "",
    branchTurnNumber: target.turnNumber,
    branchUserIndex: target.userIndex,
    priorHistory: target.priorHistory,
    originalUserText: target.userText,
    originalClientReply: target.originalClientReply,
    originalCoachHint: target.originalCoachHint
  };
}

/**
 * Sanitize persisted branch metadata against an explicit allow-list.
 */
export function sanitizeBranchMeta(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const branchTurnNumber = typeof raw.branchTurnNumber === "number" && Number.isFinite(raw.branchTurnNumber)
    ? Math.max(1, Math.round(raw.branchTurnNumber))
    : null;
  const branchUserIndex = typeof raw.branchUserIndex === "number" && Number.isFinite(raw.branchUserIndex)
    ? Math.max(0, Math.round(raw.branchUserIndex))
    : null;

  if (branchTurnNumber === null || branchUserIndex === null) return null;

  const originalUserText = cleanBranchText(raw.originalUserText, 2000);
  const originalClientReply = cleanBranchText(raw.originalClientReply, 2000);
  if (!originalUserText && !originalClientReply) return null;

  const out = {
    sourceSessionId: cleanBranchText(raw.sourceSessionId, 120),
    branchTurnNumber,
    branchUserIndex,
    originalUserText,
    originalClientReply,
    originalCoachHint: cleanBranchText(raw.originalCoachHint, 2000)
  };

  const retriedUserText = cleanBranchText(raw.retriedUserText, 2000);
  const retriedClientReply = cleanBranchText(raw.retriedClientReply, 2000);
  if (retriedUserText) out.retriedUserText = retriedUserText;
  if (retriedClientReply) out.retriedClientReply = retriedClientReply;
  return out;
}

/**
 * Build structured side-by-side comparison between original turn and retried turn.
 */
export function buildBranchComparison(branchMeta, history = []) {
  const cleanMeta = sanitizeBranchMeta(branchMeta);
  if (!cleanMeta) return null;

  const idx = cleanMeta.branchUserIndex;
  const liveUser = Array.isArray(history) && history[idx] && history[idx].role === "user"
    ? history[idx]
    : null;
  const liveModel = Array.isArray(history) && history[idx + 1] && history[idx + 1].role !== "user"
    ? history[idx + 1]
    : null;

  const retriedUserText = (liveUser && typeof liveUser.text === "string" && liveUser.text.trim())
    ? liveUser.text.trim()
    : (cleanMeta.retriedUserText || "");
  const retriedClientReply = (liveModel && typeof liveModel.text === "string" && liveModel.text.trim())
    ? liveModel.text.trim()
    : (cleanMeta.retriedClientReply || "");
  const retriedCoachHint = (liveModel && typeof liveModel.coachHint === "string" && liveModel.coachHint.trim())
    ? liveModel.coachHint.trim()
    : "";

  const isReady = !!(retriedUserText && retriedClientReply);

  return {
    status: isReady ? "ready" : "pending",
    turnNumber: cleanMeta.branchTurnNumber,
    original: {
      userText: cleanMeta.originalUserText,
      clientReply: cleanMeta.originalClientReply,
      coachHint: cleanMeta.originalCoachHint
    },
    retried: isReady
      ? {
          userText: retriedUserText,
          clientReply: retriedClientReply,
          coachHint: retriedCoachHint
        }
      : null
  };
}

/**
 * Resolve the case profile for branching from an existing or historical session.
 * Falls back cleanly to reconstructing a minimal case object if a deleted custom case
 * is no longer present in `casesList`.
 */
export function resolveCaseForBranch(session, casesList = []) {
  const list = Array.isArray(casesList) ? casesList : [];
  if (session && session.caseId) {
    const matched = list.find((c) => c && c.id === session.caseId);
    if (matched) return matched;
  }

  const fallbackName = (session && typeof session.caseName === "string" && session.caseName.trim())
    ? session.caseName.trim()
    : "未知個案";
  const history = Array.isArray(session?.history) ? session.history : [];
  const firstClientTurn = history.find((h) => h && h.role !== "user" && typeof h.text === "string");

  return {
    id: (session && session.caseId) || `archived_case_${Date.now()}`,
    name: fallbackName,
    avatar: (session && session.caseAvatar) || "👤",
    age: 40,
    gender: "未知",
    health_condition: (session && session.caseDiagnostic) || "職業復康輔導個案",
    previous_job: "復康規劃中",
    family: "見面談歷史脈絡",
    welfare: "見面談歷史脈絡",
    emotional_state: "延續既有面談情境脈絡",
    icf_factors: [],
    initial_dialogue: (firstClientTurn && firstClientTurn.text) || `你好，我係${fallbackName}，我哋由上次講到嘅地方繼續。`,
    roleplay_flow: []
  };
}

/**
 * Render clickable turn-timeline cards inside reports so counselors can branch
 * from any critical turn directly into Deliberate Practice.
 */
export function renderTurnTimelineHTML(history, { offlineNotice = false } = {}) {
  const turns = extractRetryableTurns(history);
  if (turns.length === 0) {
    return `<p class="branch-timeline-empty">尚無可供分支的輔導員回應回合。</p>`;
  }

  const noticeMarkup = offlineNotice
    ? `<p class="branch-offline-note"><i class="fa-solid fa-clapperboard" aria-hidden="true"></i> 離線示範模式下案主仍會依固定劇本回應；配置 Gemini 金鑰即可觀察案主對不同介入語氣與技巧的真實動態轉折。</p>`
    : "";

  const itemsHtml = turns.map((turn) => {
    const hintSnippet = turn.originalCoachHint
      ? `<div class="branch-timeline-hint"><strong>當時督導重點：</strong>${escHtml(turn.originalCoachHint.slice(0, 140))}${turn.originalCoachHint.length > 140 ? "…" : ""}</div>`
      : "";
    return `
      <div class="branch-timeline-item">
        <div class="branch-timeline-meta">
          <span class="branch-turn-badge">第 ${turn.turnNumber} 回合</span>
          ${turn.userInputMode === "audio" ? `<span class="bubble-audio-tag">原音</span>` : ""}
          ${turn.scripted ? `<span class="bubble-scripted-tag">示範劇本</span>` : ""}
          <button type="button" class="btn-branch-retry" data-branch-user-index="${turn.userIndex}">
            <i class="fa-solid fa-code-branch" aria-hidden="true"></i> 從第 ${turn.turnNumber} 回合建立分支重試
          </button>
        </div>
        <div class="branch-timeline-pair">
          <div><strong>輔導員：</strong>${escHtml(turn.userText)}</div>
          ${turn.originalClientReply ? `<div class="branch-timeline-client"><strong>案主反應：</strong>${escHtml(turn.originalClientReply)}</div>` : ""}
          ${hintSnippet}
        </div>
      </div>
    `;
  }).join("");

  return `${noticeMarkup}<div class="branch-timeline-list">${itemsHtml}</div>`;
}

/**
 * Render pre-retry review card inside the roleplay room before sending the retried response.
 */
export function renderBranchReviewPanelHTML(branchMeta, { isOffline = false } = {}) {
  const cleanMeta = sanitizeBranchMeta(branchMeta);
  if (!cleanMeta) return "";

  return `
    <div class="branch-panel-card" role="region" aria-label="分支重試參考面板">
      <div class="branch-panel-header">
        <span><i class="fa-solid fa-code-branch" aria-hidden="true"></i> 分支重試模式：第 ${cleanMeta.branchTurnNumber} 回合刻意練習</span>
        <button type="button" class="btn-branch-prefill" id="rp-branch-prefill-btn">
          <i class="fa-solid fa-pen-to-square" aria-hidden="true"></i> 填回原話以便微調
        </button>
      </div>
      <div class="branch-review-grid">
        <div class="branch-review-item">
          <span class="branch-review-label">原版輔導員發言</span>
          <p>${escHtml(cleanMeta.originalUserText)}</p>
        </div>
        <div class="branch-review-item">
          <span class="branch-review-label">原版案主反應</span>
          <p>${escHtml(cleanMeta.originalClientReply || "（無記錄）")}</p>
        </div>
      </div>
      ${cleanMeta.originalCoachHint ? `<div class="branch-review-hint"><strong>原版督導提示：</strong>${escHtml(cleanMeta.originalCoachHint)}</div>` : ""}
      ${isOffline ? `<div class="branch-offline-note">提示：目前處於離線示範模式（固定劇本）；配置 Gemini API 金鑰後即可即時體驗不同回應帶來的案主情緒變化。</div>` : ""}
    </div>
  `;
}

/**
 * Render side-by-side comparison card ("Original vs Retried Branch") shared across
 * the roleplay room, session report, and analytics history modal.
 */
export function renderBranchComparisonHTML(comparison) {
  if (!comparison || comparison.status !== "ready" || !comparison.retried) return "";

  return `
    <div id="rp-branch-comparison-card" class="branch-panel-card branch-comparison-ready" role="region" aria-label="原版與分支重試對比">
      <div class="branch-panel-header">
        <span><i class="fa-solid fa-code-compare" aria-hidden="true"></i> 刻意練習對比：第 ${escHtml(comparison.turnNumber)} 回合（原版 vs 分支重試）</span>
      </div>
      <div class="branch-compare-grid">
        <div class="branch-col branch-col-original">
          <div class="branch-col-title">原版介入</div>
          <div class="branch-col-block">
            <span class="branch-review-label">輔導員原回應</span>
            <p>${escHtml(comparison.original.userText)}</p>
          </div>
          <div class="branch-col-block">
            <span class="branch-review-label">案主原反應</span>
            <p>${escHtml(comparison.original.clientReply || "（無記錄）")}</p>
          </div>
        </div>
        <div class="branch-col branch-col-retried">
          <div class="branch-col-title">分支重試</div>
          <div class="branch-col-block">
            <span class="branch-review-label">調整後回應</span>
            <p>${escHtml(comparison.retried.userText)}</p>
          </div>
          <div class="branch-col-block">
            <span class="branch-review-label">案主新反應</span>
            <p>${escHtml(comparison.retried.clientReply)}</p>
          </div>
        </div>
      </div>
    </div>
  `;
}
