// RehabCounselor AI - Single Source of Derived Clinical Records & Badge Predicates (Milestone 7)
import { MOCK_THEORY_DATA } from "../data/mockData.js";
import { state } from "./state.js";

/**
 * 這場面談是否帶有 AI 臨床評估。
 * 離線示範模式沒有 AI，因此沒有評估（`report === null`）；PRD v3 不容許以罐頭
 * 評分充數。所有讀取評分的地方共用此述詞，避免出現多套判斷。
 */
export function hasEvaluation(session) {
  return !!(session && session.report && session.report.scores);
}

/**
 * Milestone 7：關於同工能力的每一個衍生數字的**單一推導點**。
 *
 * PRD v4「No Claim Without Evidence」要求每個數字都算自同工自己的紀錄，
 * 「SSOT」要求衍生值（場次、完成統計、雷達彙總、進度徽章）在**一處**計算。
 * 儀表板、分析頁、趨勢圖、徽章判定全部讀這支的輸出，不各自加總。
 *
 * ⚠️ `radar` 與 `radarAverage` 在零筆已評估面談時是 **null，不是 0**。
 * 這是結構性防呆：D20 的成因正是「沒有評估」被寫成 0 之後，靜默流進座標
 * 公式畫出一個收縮到圓心的五邊形 —— 讀起來是「這場拿了 0 分」。null 進入
 * 同一條公式會立刻壞掉而不是說謊，所以呼叫端被迫顯式處理「尚無紀錄」。
 */
export function computeCounselorRecord(historySessions) {
  const sessions = Array.isArray(historySessions) ? historySessions : [];
  const evaluatedSessions = sessions.filter(hasEvaluation);

  const distinctCaseIds = new Set();
  let userTurns = 0;
  sessions.forEach(s => {
    if (s && s.caseId) distinctCaseIds.add(s.caseId);
    if (s && Array.isArray(s.history)) {
      userTurns += s.history.filter(h => h && h.role === "user").length;
    }
  });

  let radar = null;
  let radarAverage = null;
  if (evaluatedSessions.length > 0) {
    const sum = { empathy: 0, changeTalk: 0, defusion: 0, icf: 0, action: 0 };
    evaluatedSessions.forEach(s => {
      const sc = s.report.scores;
      sum.empathy += sc.empathy || 0;
      sum.changeTalk += sc.changeTalk || 0;
      sum.defusion += sc.actFlexibility || 0;
      sum.icf += sc.icfAccuracy || 0;
      sum.action += sc.actionPlanning || 0;
    });
    const n = evaluatedSessions.length;
    radar = {
      empathy: Math.round(sum.empathy / n),
      changeTalk: Math.round(sum.changeTalk / n),
      defusion: Math.round(sum.defusion / n),
      icf: Math.round(sum.icf / n),
      action: Math.round(sum.action / n)
    };
    radarAverage = Math.round(
      (radar.empathy + radar.changeTalk + radar.defusion + radar.icf + radar.action) / 5
    );
  }

  return {
    totalSessions: sessions.length,
    evaluatedSessions,
    evaluatedCount: evaluatedSessions.length,
    distinctCaseIds,
    userTurns,
    radar,
    radarAverage
  };
}

/**
 * Milestone 7：五維雷達多邊形的座標公式，儀表板縮影與分析頁共用一份。
 * `radar` 為 null 時回傳 null —— 呼叫端據此**不輸出 polygon**，只留格線。
 */
export function radarPolygonPoints(radar, maxRadius) {
  if (!radar) return null;
  const r = maxRadius / 100;
  const p1 = { x: 100, y: 100 - r * radar.empathy };
  const p2 = { x: 100 + r * radar.changeTalk * 0.951, y: 100 - r * radar.changeTalk * 0.309 };
  const p3 = { x: 100 + r * radar.defusion * 0.588, y: 100 + r * radar.defusion * 0.809 };
  const p4 = { x: 100 - r * radar.icf * 0.588, y: 100 + r * radar.icf * 0.809 };
  const p5 = { x: 100 - r * radar.action * 0.951, y: 100 - r * radar.action * 0.309 };
  return [p1, p2, p3, p4, p5].map(p => `${p.x},${p.y}`).join(" ");
}

/**
 * Milestone 7 / PRD v4「No Claim Without Evidence」最後一句：
 * 凡出現分數或督導建議之處，都要聲明這是練習輔助，臨床判斷屬於真人督導。
 * 集中一處輸出，避免五個位置的措辭各自漂移。
 */
export const PRACTICE_SUPPORT_NOTICE = "以上為 AI 練習回饋，非督導評核；臨床判斷屬於真人督導。";
export const PRACTICE_SUPPORT_NOTICE_EN = "AI practice feedback, not a supervisory assessment. Clinical judgement rests with a human supervisor.";

export function practiceSupportNoticeText() {
  return state.locale === "en" ? PRACTICE_SUPPORT_NOTICE_EN : PRACTICE_SUPPORT_NOTICE;
}

export function practiceSupportNoticeHTML(extraStyle) {
  return `<p class="practice-support-notice"${extraStyle ? ` style="${extraStyle}"` : ""}>
    <i class="fa-solid fa-circle-info"></i> ${practiceSupportNoticeText()}
  </p>`;
}


export function miDrillMaxScore(oarsGame) {
  if (!Array.isArray(oarsGame)) return 0;
  return oarsGame.reduce((total, q) => {
    const best = (q.options || []).reduce((m, o) => Math.max(m, o.score || 0), 0);
    return total + best;
  }, 0);
}

/** 三個理論模組（info / flashcards / test）是否全部完成。 */
export function allTheoryModulesComplete() {
  return ["act", "mi", "icf"].every(k => {
    const p = state.theoryProgress && state.theoryProgress[k];
    return !!(p && p.info && p.flashcards && p.test);
  });
}

/**
 * Milestone 12 / D26：由保險箱的逐題練習紀錄（practice_attempts）推導學習者狀態。
 * - wrongItemIds：最後一次作答仍為錯誤的 MI 題目 ID（供錯題重練優先呈現）。
 * - allMiMastered / hasCompletedIcfSandbox / hasCreatedCase：讓 D21 全部六枚徽章可由保險箱查證。
 */
export function computePracticeSummary(practiceAttempts) {
  const attempts = Array.isArray(practiceAttempts) ? practiceAttempts : [];
  const miLatestByItem = new Map();
  let hasCompletedIcfSandbox = false;
  let hasCreatedCase = false;

  for (const a of attempts) {
    if (!a || typeof a !== "object") continue;
    if (a.kind === "mi_drill" && a.itemId) {
      miLatestByItem.set(a.itemId, a);
    } else if (a.kind === "icf_sandbox" && a.correct) {
      hasCompletedIcfSandbox = true;
    } else if (a.kind === "case_created") {
      hasCreatedCase = true;
    }
  }

  const wrongItemIds = [];
  let miMasteredCount = 0;
  for (const [itemId, latest] of miLatestByItem.entries()) {
    if (latest.correct) miMasteredCount++;
    else wrongItemIds.push(itemId);
  }

  const drillItems = (MOCK_THEORY_DATA.mi && Array.isArray(MOCK_THEORY_DATA.mi.oars_game))
    ? MOCK_THEORY_DATA.mi.oars_game
    : [];
  const allMiMastered = drillItems.length > 0 &&
    drillItems.every((item) => {
      const latest = miLatestByItem.get(item.id);
      return !!(latest && latest.correct);
    });

  return {
    totalAttempts: attempts.length,
    miAttemptedCount: miLatestByItem.size,
    miMasteredCount,
    wrongItemIds,
    allMiMastered,
    hasCompletedIcfSandbox,
    hasCreatedCase
  };
}

/**
 * Milestone 7 + 12：徽章條件的**單一判定點**（D21 閉環）。
 */
export function evaluateAchievement(achId, record, practiceAttempts = state.practiceAttempts) {
  const rec = record || computeCounselorRecord(state.historySessions);
  const practice = computePracticeSummary(practiceAttempts);
  const customCasesCount = Array.isArray(state.cases)
    ? state.cases.filter(c => c && !String(c.id || "").startsWith("case_")).length
    : 0;

  switch (achId) {
    // 描述：「成功完成第一次案主模擬對話並生成評估報告」——「評估報告」是條件的一部分。
    case "first_session":
      return rec.evaluatedCount >= 1;

    // 描述：「同理心 (MI OARS) 評定達到 90 分或以上」
    case "empathy_master":
      return rec.evaluatedSessions.some(s => (s.report.scores.empathy || 0) >= 90);

    // 描述：「累積完成 3 次不同案主的全套輔導對話」
    case "combat_specialist":
      return rec.distinctCaseIds.size >= 3;

    // 描述：「ACT、MI、ICF 三個理論模組全部完成，且 OARS 闖關每一題都選中最高分回應」
    case "theory_explorer": {
      if (!allTheoryModulesComplete()) return false;
      if (practice.allMiMastered) return true;

      const oarsGame = MOCK_THEORY_DATA.mi && MOCK_THEORY_DATA.mi.oars_game;
      const maxScore = miDrillMaxScore(oarsGame);
      if (maxScore <= 0) return null;

      const finished = state.miGameIndex >= (oarsGame.length || 0);
      if (finished) return state.miGameScore >= maxScore;
      if (practice.miAttemptedCount > 0) return false;
      return null;
    }

    // M12 / D26：由保險箱逐題練習紀錄查證
    case "icf_expert":
      if (practice.hasCompletedIcfSandbox) return true;
      return practice.totalAttempts > 0 ? false : null;

    case "case_creator":
      if (practice.hasCreatedCase || customCasesCount > 0) return true;
      return practice.totalAttempts > 0 ? false : null;

    default:
      return null;
  }
}

/**
 * Milestone 7 §3.7：一次性徽章對帳。
 * 對**條件可查證**的徽章重新判定，不符者收回；null（無可查證紀錄）者原樣保留。
 * 只跑一次，旗標寫入既有的 app_meta store（不需 DB 版本變更）。
 */
