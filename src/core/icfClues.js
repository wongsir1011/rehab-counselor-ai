// RehabCounselor AI - Live In-Room ICF Clue Extraction & Capture Helpers (Part B / Closes D12)
import { escHtml } from "../utils/sanitize.js";

export const ICF_DOMAINS = {
  health_condition: { label: "健康狀況", short: "健康", color: "var(--accent-rose)" },
  body_functions: { label: "身體功能與結構", short: "身體功能", color: "var(--accent-purple)" },
  activities: { label: "個人活動", short: "活動", color: "var(--accent-cyan)" },
  participation: { label: "社會參與", short: "參與", color: "var(--accent-green)" },
  environmental_factors: { label: "環境因素", short: "環境", color: "var(--accent-amber)" },
  personal_factors: { label: "個人因素", short: "個人", color: "var(--text-muted)" }
};

const MAX_CLUE_TEXT_LEN = 140;
const MAX_CLUES_PER_TURN = 4;

/**
 * Sanitize and allow-list structured ICF clues returned by AI or case data.
 */
export function sanitizeIcfClues(rawClues) {
  if (!Array.isArray(rawClues)) return [];
  const seen = new Set();
  const out = [];

  for (const item of rawClues) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const domain = typeof item.domain === "string" ? item.domain.trim() : "";
    if (!(domain in ICF_DOMAINS)) continue;

    const rawText = typeof item.text === "string" ? item.text.replace(/[\r\n\t]+/g, " ").trim() : "";
    if (!rawText) continue;

    const text = rawText.length > MAX_CLUE_TEXT_LEN ? `${rawText.slice(0, MAX_CLUE_TEXT_LEN - 1)}…` : rawText;
    const dedupKey = `${domain}::${text}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    out.push({ domain, text });
    if (out.length >= MAX_CLUES_PER_TURN) break;
  }

  return out;
}

/**
 * Deterministically select 1-2 authored ICF factors from `caseDetails.icf_factors`
 * matching the current dialogue turn (never fabricating clinical facts in offline mode).
 */
export function extractOfflineIcfClues(caseDetails, turnText = "", turnIndex = 0) {
  const factors = caseDetails && Array.isArray(caseDetails.icf_factors)
    ? caseDetails.icf_factors.filter(f => f && typeof f === "object" && (f.type in ICF_DOMAINS) && typeof f.text === "string" && f.text.trim())
    : [];
  if (factors.length === 0) return [];

  const replyClean = typeof turnText === "string" ? turnText : "";
  const scored = factors.map((f, idx) => {
    const cleanText = f.text.replace(/^【(?:促進|阻礙)】/, "").trim();
    let score = 0;
    for (let i = 0; i < cleanText.length - 1; i++) {
      const bigram = cleanText.slice(i, i + 2);
      if (replyClean.includes(bigram)) score++;
    }
    return { domain: f.type, text: f.text.trim(), score, idx };
  });

  scored.sort((a, b) => (b.score - a.score) || (a.idx - b.idx));
  if (scored[0].score > 0) {
    return sanitizeIcfClues(scored.filter(s => s.score > 0).slice(0, 2));
  }

  // Deterministic rotation slice by turnIndex when surface text shares no bigrams
  const start = (Math.max(0, Number(turnIndex) || 0) * 2) % factors.length;
  const picked = [factors[start]];
  if (factors.length > 1) {
    picked.push(factors[(start + 1) % factors.length]);
  }
  return sanitizeIcfClues(picked.map(f => ({ domain: f.type, text: f.text })));
}

export function formatIcfClueLine(clue) {
  if (!clue || !(clue.domain in ICF_DOMAINS)) return "";
  const text = typeof clue.text === "string" ? clue.text.trim() : "";
  if (!text) return "";
  return `[${ICF_DOMAINS[clue.domain].label}] ${text}`;
}

/**
 * Append a formatted ICF clue bullet into existing ICF notes without duplicating.
 */
export function appendIcfClueToNotes(existingIcfNotes, clue) {
  const base = typeof existingIcfNotes === "string" ? existingIcfNotes : "";
  const line = formatIcfClueLine(clue);
  if (!line) return { text: base, added: false };
  if (base.includes(line)) return { text: base, added: false };

  const trimmedEnd = base.replace(/\s+$/, "");
  const bullet = `- ${line}`;
  const nextText = trimmedEnd ? `${trimmedEnd}\n${bullet}` : bullet;
  return { text: nextText, added: true };
}

export function renderIcfClueChipsHTML(clues, existingIcfNotes = "") {
  const list = sanitizeIcfClues(clues);
  if (list.length === 0) {
    return `<span class="icf-clues-empty">等待案主透露可收錄的 ICF 維度線索...</span>`;
  }
  const notesStr = typeof existingIcfNotes === "string" ? existingIcfNotes : "";
  return list.map((clue) => {
    const meta = ICF_DOMAINS[clue.domain];
    const line = formatIcfClueLine(clue);
    const captured = line && notesStr.includes(line);
    return `
      <button type="button"
              class="icf-clue-chip${captured ? " captured" : ""}"
              data-domain="${escHtml(clue.domain)}"
              data-clue-text="${escHtml(clue.text)}"
              aria-pressed="${captured ? "true" : "false"}"
              ${captured ? "disabled" : ""}
              style="--clue-color: ${meta.color};">
        <span class="icf-clue-domain">${escHtml(meta.short)}</span>
        <span class="icf-clue-text">${escHtml(clue.text)}</span>
        <i class="fa-solid ${captured ? "fa-check" : "fa-plus"}" aria-hidden="true"></i>
      </button>
    `;
  }).join("");
}
