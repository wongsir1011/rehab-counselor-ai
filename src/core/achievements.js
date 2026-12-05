// RehabCounselor AI - Achievements Wall, Reconciliation & Toasts
import { MOCK_ACHIEVEMENTS } from "../data/mockData.js";
import { RehabCounselorDB } from "../utils/db.js";
import { safeWriteStorage } from "../utils/sanitize.js";
import { state } from "./state.js";
import { AudioSynth, triggerConfettiAtCenter } from "./audioSynth.js";
import { computeCounselorRecord, evaluateAchievement } from "./record.js";

export function renderAchievementsWall() {
  const unlocked = state.unlockedAchievements;

  // Milestone 7 §3.7：對帳曾收回徽章時，說明一次。不解釋就消失比留著假徽章更難理解。
  const reconcileNotice = state.achievementsReconciledCount > 0
    ? `<div class="achievement-reconcile-notice">
         <i class="fa-solid fa-circle-info"></i>
         ${state.locale === "en"
           ? `The unlock criteria for ${state.achievementsReconciledCount} badge(s) have been corrected to match what each badge claims. Badges whose criteria your record does not meet have been returned to locked, and can be earned again.`
           : `有 ${state.achievementsReconciledCount} 個徽章的達成條件已更正為與徽章描述一致。你的紀錄尚未符合的，已回到未解鎖狀態，可以重新達成。`}
       </div>`
    : "";

  return `
    <div class="achievement-section-title">
      <i class="fa-solid fa-trophy" style="color:var(--accent-amber);"></i> 職業復康同工成就徽章牆
    </div>
    ${reconcileNotice}
    <div class="achievement-grid">
      ${MOCK_ACHIEVEMENTS.map(ach => {
        const isUnlocked = unlocked.includes(ach.id);
        const rgb = ach.id === 'first_session' ? '124, 58, 237' :
                    ach.id === 'empathy_master' ? '244, 63, 94' :
                    ach.id === 'case_creator' ? '16, 185, 129' :
                    ach.id === 'icf_expert' ? '6, 182, 212' :
                    ach.id === 'theory_explorer' ? '245, 158, 11' : '99, 102, 241';
        return `
          <div class="badge-card ${isUnlocked ? 'unlocked' : ''}" style="--badge-color: ${ach.color}; --badge-color-rgb: ${rgb};">
            <div class="badge-status-tag">${isUnlocked ? '已解鎖' : '未解鎖'}</div>
            <div class="badge-card-icon"><i class="fa-solid ${ach.icon}"></i></div>
            <div class="badge-card-name">${ach.name}</div>
            <div class="badge-card-desc">${ach.description}</div>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

/** MI 闖關的滿分：各題最高分選項之和。由題庫算出，Training Lead 增減題目自動跟隨。 */

export const ACHIEVEMENT_RECONCILE_FLAG = "m7_achievement_reconcile";

export async function reconcileAchievementsOnce() {
  try {
    if (state.vaultMode === "indexeddb") {
      // ⚠️ getMeta() 回傳的是 **value 本身**（`req.result.value`），不是 `{key, value}`
      //    記錄。寫成 done.value.done 會永遠是 undefined，旗標形同不存在，對帳
      //    每次開機都重跑 —— 效果上冪等所以看不出來，但「只跑一次」的承諾沒有兌現。
      const done = await RehabCounselorDB.getMeta(ACHIEVEMENT_RECONCILE_FLAG);
      if (done && done.done) return;
    } else if (localStorage.getItem("rehab_m7_achievement_reconcile") === "done") {
      return;
    }

    const record = computeCounselorRecord(state.historySessions);
    const revoked = state.unlockedAchievements.filter(id => evaluateAchievement(id, record, state.practiceAttempts) === false);

    if (revoked.length > 0) {
      state.unlockedAchievements = state.unlockedAchievements.filter(id => !revoked.includes(id));
      safeWriteStorage("rehab_unlocked_achievements", JSON.stringify(state.unlockedAchievements));
      state.achievementsReconciledCount = revoked.length;
    }

    if (state.vaultMode === "indexeddb") {
      await RehabCounselorDB.setMeta(ACHIEVEMENT_RECONCILE_FLAG, { done: true, at: new Date().toISOString(), revoked });
    } else {
      localStorage.setItem("rehab_m7_achievement_reconcile", "done");
    }
  } catch (err) {
    // 對帳失敗不得阻擋開機 —— 徽章維持原樣，下次開機再試。
    console.warn("徽章對帳未完成：", err);
  }
}

export function checkAndUnlockAchievements(achId) {
  if (state.unlockedAchievements.includes(achId)) return;

  const ach = MOCK_ACHIEVEMENTS.find(a => a.id === achId);
  if (!ach) return;

  // Milestone 7：可查證的條件必須真的成立才發。null（無持久紀錄可查）者
  // 沿用呼叫端的判斷 —— 那是它當下觀察到的事實（如 ICF 沙盒 100% 正確）。
  if (evaluateAchievement(achId, null, state.practiceAttempts) === false) return;

  state.unlockedAchievements.push(achId);
  safeWriteStorage("rehab_unlocked_achievements", JSON.stringify(state.unlockedAchievements));

  // Play physical unlock glissando
  AudioSynth.playUnlock();

  // Show Toast
  showAchievementToast(ach);
}

export function showAchievementToast(ach) {
  const toast = document.createElement("div");
  toast.className = "achievement-toast";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  toast.innerHTML = `
    <div class="toast-badge-icon" style="color: ${ach.color}; border-color: ${ach.color};"><i class="fa-solid ${ach.icon}"></i></div>
    <div class="toast-content">
      <div class="toast-title" style="color: ${ach.color};">恭喜解鎖成就徽章</div>
      <div class="toast-name">${ach.name}</div>
      <div class="toast-desc">${ach.description}</div>
    </div>
  `;
  document.body.appendChild(toast);

  // Animation show
  setTimeout(() => toast.classList.add("show"), 100);

  // Rainbow particles rain
  triggerConfettiAtCenter();

  // Hide toast after 4.5 seconds
  setTimeout(() => {
    toast.classList.remove("show");
    setTimeout(() => toast.remove(), 600);
  }, 4500);
}
