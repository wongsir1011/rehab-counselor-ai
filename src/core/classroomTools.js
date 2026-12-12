// RehabCounselor AI - Phase 3 Item 6: Co-Learning Classroom Timer & Answer-Reveal State Helpers
// Pure leaf module (zero external imports) to keep dependency graph strictly acyclic.

export const DEFAULT_DISCUSSION_PRESETS = [60, 180, 300];

/**
 * Format remaining seconds as MM:SS (clamped >= 0).
 */
export function formatCountdown(seconds) {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Create an immutable timer state for facilitator-led workshop discussion.
 */
export function createDiscussionTimerState(presetSec = 180) {
  const safePreset = Number.isFinite(presetSec) && presetSec > 0 ? Math.round(presetSec) : 180;
  return {
    presetSec: safePreset,
    remainingSec: safePreset,
    running: false,
    finished: false
  };
}

/**
 * Advance discussion timer by 1 second, automatically stopping when reaching 0.
 */
export function tickDiscussionTimer(timerState) {
  const cur = timerState && typeof timerState === "object"
    ? timerState
    : createDiscussionTimerState(180);
  if (!cur.running) return { ...cur };

  const nextRemaining = Math.max(0, (Number.isFinite(cur.remainingSec) ? cur.remainingSec : 0) - 1);
  return {
    ...cur,
    remainingSec: nextRemaining,
    running: nextRemaining > 0,
    finished: nextRemaining === 0
  };
}

/**
 * Derive classroom answer visibility from facilitator mode, group selection, and reveal action.
 */
export function resolveFacilitatorAnswerState({
  hideAnswersMode = true,
  selectedIdx = null,
  revealed = false
} = {}) {
  const hasSelection = Number.isInteger(selectedIdx) && selectedIdx >= 0;
  if (!hideAnswersMode) {
    return {
      showCorrectHighlight: hasSelection || !!revealed,
      showExplanation: hasSelection || !!revealed,
      showRevealButton: false,
      selectionRecordedOnly: false
    };
  }

  const isRevealed = !!revealed;
  return {
    showCorrectHighlight: isRevealed,
    showExplanation: isRevealed,
    showRevealButton: !isRevealed,
    selectionRecordedOnly: hasSelection && !isRevealed
  };
}
