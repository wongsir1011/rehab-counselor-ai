// RehabCounselor AI - Learning Analytics, Longitudinal Trends & Portfolio Viewer
import { escHtml, formatSessionNotesForDisplay } from "../utils/sanitize.js";
import { exportSessionReport } from "../utils/exportReport.js";
import { state, t } from "../core/state.js";
import { AudioSynth } from "../core/audioSynth.js";
import { enhanceModalDialog } from "../core/a11y.js";
import { hasEvaluation, computeCounselorRecord, radarPolygonPoints, practiceSupportNoticeHTML } from "../core/record.js";
import { renderAchievementsWall } from "../core/achievements.js";
import { switchView } from "../core/router.js";

export function generateLongitudinalChartHTML(historySessions) {
  let dataPoints = [];
  let isSimulated = false;

  // Milestone 7：門檻改看**已評估**場次。舊版看 historySessions.length，兩場離線
  // 示範面談就會被當成「有真實資料」→ 抽掉「模擬引導線」徽章，而 dataPoints 經
  // filter(hasEvaluation) 後是空陣列，畫出一張無徽章、無資料點卻聲稱屬於同工的圖。
  const evaluatedForTrend = historySessions.filter(hasEvaluation);
  if (evaluatedForTrend.length < 2) {
    isSimulated = true;
    if (state.locale === "en") {
      dataPoints = [
        { label: "Baseline", avg: 65, empathy: 60, act: 58 },
        { label: "Sim-1", avg: 72, empathy: 70, act: 68 },
        { label: "Sim-2", avg: 85, empathy: 82, act: 80 }
      ];
    } else if (state.locale === "zh-CN") {
      dataPoints = [
        { label: "起步水平", avg: 65, empathy: 60, act: 58 },
        { label: "模拟会话一", avg: 72, empathy: 70, act: 68 },
        { label: "模拟会话二", avg: 85, empathy: 82, act: 80 }
      ];
    } else {
      dataPoints = [
        { label: "起步水平", avg: 65, empathy: 60, act: 58 },
        { label: "模擬會話一", avg: 72, empathy: 70, act: 68 },
        { label: "模擬會話二", avg: 85, empathy: 82, act: 80 }
      ];
    }
  } else {
    dataPoints = evaluatedForTrend.map((session, index) => {
      const s = session.report.scores;
      const avg = Math.round((s.empathy + s.changeTalk + s.actFlexibility + s.icfAccuracy + s.actionPlanning) / 5);
      return {
        label: session.caseName.split(" ")[0] || (state.locale === "en" ? `Session ${index + 1}` : `會話 ${index + 1}`),
        avg: avg,
        empathy: s.empathy,
        act: s.actFlexibility
      };
    });
  }

  // Dimensions of SVG
  const width = 800;
  const height = 220;
  const paddingLeft = 40;
  const paddingRight = 20;
  const paddingTop = 30;
  const paddingBottom = 40;
  
  const chartWidth = width - paddingLeft - paddingRight;
  const chartHeight = height - paddingTop - paddingBottom;
  
  // X coordinates
  const pointsCount = dataPoints.length;
  const getX = (index) => paddingLeft + (index / (pointsCount - 1)) * chartWidth;
  
  // Y coordinate mapping (scores range from 0 to 100)
  const getY = (score) => paddingTop + chartHeight - (score / 100) * chartHeight;
  
  // Generate Line Paths
  let avgPoints = [];
  let empathyPoints = [];
  let actPoints = [];
  
  for (let i = 0; i < pointsCount; i++) {
    const x = getX(i);
    avgPoints.push(`${x},${getY(dataPoints[i].avg)}`);
    empathyPoints.push(`${x},${getY(dataPoints[i].empathy)}`);
    actPoints.push(`${x},${getY(dataPoints[i].act)}`);
  }
  
  const avgPath = `M ${avgPoints.join(" L ")}`;
  const empathyPath = `M ${empathyPoints.join(" L ")}`;
  const actPath = `M ${actPoints.join(" L ")}`;
  
  // Area path for Average Score
  const avgAreaPath = `${avgPath} L ${getX(pointsCount - 1)},${getY(0)} L ${getX(0)},${getY(0)} Z`;

  // Draw vertical grid lines and labels
  let gridLines = "";
  let xLabels = "";
  for (let i = 0; i < pointsCount; i++) {
    const x = getX(i);
    gridLines += `<line x1="${x}" y1="${paddingTop}" x2="${x}" y2="${paddingTop + chartHeight}" stroke="rgba(255,255,255,0.04)" stroke-dasharray="3,3" />`;
    xLabels += `<text x="${x}" y="${height - 15}" fill="var(--text-muted)" font-size="10" text-anchor="middle" font-family="'Outfit', sans-serif" font-weight="600">${dataPoints[i].label}</text>`;
  }

  // Horizontal grids (0, 20, 40, 60, 80, 100)
  let horizontalGrids = "";
  let yLabels = "";
  for (let s = 0; s <= 100; s += 20) {
    const y = getY(s);
    horizontalGrids += `<line x1="${paddingLeft}" y1="${y}" x2="${width - paddingRight}" y2="${y}" stroke="rgba(255,255,255,0.05)" />`;
    yLabels += `<text x="${paddingLeft - 10}" y="${y + 4}" fill="var(--text-muted)" font-size="9" text-anchor="end" font-family="'Outfit', sans-serif" font-weight="600">${s}</text>`;
  }

  // Draw points
  let pointsElements = "";
  for (let i = 0; i < pointsCount; i++) {
    const x = getX(i);
    const yAvg = getY(dataPoints[i].avg);
    const yEmp = getY(dataPoints[i].empathy);
    const yAct = getY(dataPoints[i].act);
    
    // Average
    pointsElements += `
      <g class="chart-point-group">
        <circle cx="${x}" cy="${yAvg}" r="6" fill="#100c12" stroke="var(--accent-cyan)" stroke-width="2" />
        <circle cx="${x}" cy="${yAvg}" r="3" fill="var(--accent-cyan)" />
        <title>${state.locale === "en" ? "Average Score" : "平均得分"}: ${dataPoints[i].avg}分</title>
      </g>
    `;
    
    // Empathy
    pointsElements += `
      <g class="chart-point-group">
        <circle cx="${x}" cy="${yEmp}" r="4" fill="#100c12" stroke="var(--accent-amber)" stroke-width="1.5" />
        <circle cx="${x}" cy="${yEmp}" r="2" fill="var(--accent-amber)" />
      </g>
    `;

    // ACT
    pointsElements += `
      <g class="chart-point-group">
        <circle cx="${x}" cy="${yAct}" r="4" fill="#100c12" stroke="var(--accent-purple)" stroke-width="1.5" />
        <circle cx="${x}" cy="${yAct}" r="2" fill="var(--accent-purple)" />
      </g>
    `;
  }

  const titleText = state.locale === "en" 
    ? "Longitudinal Competence Growth Trends" 
    : state.locale === "zh-CN" 
    ? "职业复康能力纵向发展趋势图" 
    : "職業復康能力縱向發展趨勢圖";

  const simulatedText = state.locale === "en"
    ? "Simulated Baseline Guide"
    : state.locale === "zh-CN"
    ? "模拟成长对照引导线"
    : "模擬成長對照引導線";

  const avgLegend = state.locale === "en" ? "Average Score" : "綜合平均";
  const empathyLegend = state.locale === "en" ? "Empathy (MI)" : "同理傾聽 (MI)";
  const actLegend = state.locale === "en" ? "Defusion (ACT)" : "心理解離 (ACT)";

  const simulatedBadge = isSimulated ? `
    <div style="position: absolute; top: 16px; right: 16px; background: rgba(124, 58, 237, 0.15); border: 1px solid rgba(124, 58, 237, 0.3); color: var(--accent-purple); padding: 4px 10px; border-radius: 6px; font-size: 0.72rem; font-weight: 800; display:flex; align-items:center; gap:6px;">
      <i class="fa-solid fa-graduation-cap"></i>
      <span>${simulatedText}</span>
    </div>
  ` : "";

  return `
    <div class="glass-card" style="margin-bottom: 24px; position: relative; padding: 20px; display:flex; flex-direction:column; gap:12px; overflow: hidden;">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <h3 style="font-size:1.1rem; font-weight:800; color:var(--text-bright); display:flex; align-items:center; gap:8px;">
          <i class="fa-solid fa-chart-line" style="color:var(--accent-cyan);"></i>
          ${titleText}
        </h3>
        
        <!-- Legend -->
        <div style="display:flex; gap:12px; font-size:0.75rem; font-weight:600;">
          <div style="display:flex; align-items:center; gap:5px; color:var(--accent-cyan);">
            <span style="display:inline-block; width:10px; height:3px; background:var(--accent-cyan); border-radius:2px;"></span>
            <span>${avgLegend}</span>
          </div>
          <div style="display:flex; align-items:center; gap:5px; color:var(--accent-amber);">
            <span style="display:inline-block; width:10px; height:3px; background:var(--accent-amber); border-radius:2px;"></span>
            <span>${empathyLegend}</span>
          </div>
          <div style="display:flex; align-items:center; gap:5px; color:var(--accent-purple);">
            <span style="display:inline-block; width:10px; height:3px; background:var(--accent-purple); border-radius:2px;"></span>
            <span>${actLegend}</span>
          </div>
        </div>
      </div>
      
      ${simulatedBadge}

      <!-- Chart Wrapper for responsiveness -->
      <div style="width:100%; overflow-x:auto;">
        <svg viewBox="0 0 ${width} ${height}" style="width:100%; height:auto; min-width:600px; display:block;">
          <defs>
            <linearGradient id="area-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="var(--accent-cyan)" stop-opacity="0.35" />
              <stop offset="100%" stop-color="var(--accent-cyan)" stop-opacity="0.0" />
            </linearGradient>
            <filter id="glow-cyan" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="6" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="glow-purple" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="glow-amber" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          
          <!-- Grid Lines -->
          ${horizontalGrids}
          ${gridLines}
          
          <!-- Axis Labels -->
          ${yLabels}
          ${xLabels}
          
          <!-- Area Gradient under average score path -->
          <path d="${avgAreaPath}" fill="url(#area-grad)" stroke="none" />
          
          <!-- Lines -->
          <path d="${avgPath}" fill="none" stroke="var(--accent-cyan)" stroke-width="3" filter="url(#glow-cyan)" stroke-linecap="round" stroke-linejoin="round" ${isSimulated ? 'stroke-dasharray="6,4"' : ''} />
          <path d="${empathyPath}" fill="none" stroke="var(--accent-amber)" stroke-width="2" filter="url(#glow-amber)" stroke-linecap="round" stroke-linejoin="round" opacity="0.85" ${isSimulated ? 'stroke-dasharray="6,4"' : ''} />
          <path d="${actPath}" fill="none" stroke="var(--accent-purple)" stroke-width="2" filter="url(#glow-purple)" stroke-linecap="round" stroke-linejoin="round" opacity="0.85" ${isSimulated ? 'stroke-dasharray="6,4"' : ''} />
          
          <!-- Points -->
          ${pointsElements}
        </svg>
      </div>
    </div>
  `;
}

/* ==========================================================================
   View 7: Analytics
   ========================================================================== */
export function renderAnalytics(container) {
  // Get history sessions
  // ADR-0005：改讀記憶體副本（開機時由 hydrateVault() 從 IndexedDB 載入）
  const historySessions = state.historySessions;

  // Milestone 7：雷達彙總改由 computeCounselorRecord() 單處推導，本頁不再自行加總。
  const record = computeCounselorRecord(historySessions);
  const totalSessions = record.evaluatedCount;
  const hasRadarData = record.radar !== null;

  // state.radarScores 由「另一份彙總副本」降格為本次 render 的推導快取；
  // 語意改為 null = 尚無已評估紀錄，讓消費端無法把它誤當成 0 分。
  state.radarScores = record.radar;

  // D20(c)：舊版在零筆已評估時把五維填成 0 再照樣畫多邊形 —— 收縮到圓心的
  // 五邊形讀起來是「這位同工五項都拿 0 分」。null 時不輸出 polygon。
  const pointsStr = radarPolygonPoints(record.radar, 80);
  const totalAvg = record.radarAverage;

  // PRD v4「No Claim Without Evidence」：no letter grades。
  // 舊版由平均分算出 卓越(A)/優良(B+)/合格(C)/需提升(D) 四個等第，
  // 把語言模型的即時印象呈現為評核結果。改為據實陳述分數與其來源。
  // 舊版此處寫死「你目前在 ACT 的心理彈性概念上自學非常充足」—— 與 theoryProgress
  // 無關，零進度亦然。改為只指向紀錄裡確實未完成的模組／確實最低的維度；
  // 兩者都沒有紀錄時，不作任何關於同工的宣稱。
  const nextStepSuggestion = (() => {
    const label = state.locale === "en" ? "💡 <strong>Next step</strong>" : "💡 <strong>下一步建議</strong>";
    const moduleNames = { act: "接納承諾療法 (ACT)", mi: "動機式訪談法 (MI)", icf: "全人復康矩陣 (ICF)" };
    const incomplete = ["act", "mi", "icf"].filter(k => {
      const p = state.theoryProgress && state.theoryProgress[k];
      return !(p && p.info && p.flashcards && p.test);
    });

    if (incomplete.length > 0) {
      const names = incomplete.map(k => moduleNames[k]).join("、");
      return state.locale === "en"
        ? `${label}: ${incomplete.length} theory module(s) are still incomplete. Finishing them is the shortest next step.`
        : `${label}：你尚有 ${incomplete.length} 個理論模組未完成（${names}）。把它們讀完是最短的下一步。`;
    }

    if (record.radar) {
      const dims = [
        { key: "empathy", zh: "傾聽共情 (MI)", en: "Empathy (MI)" },
        { key: "changeTalk", zh: "改變談話 (MI)", en: "Change Talk" },
        { key: "defusion", zh: "心理解離 (ACT)", en: "Defusion (ACT)" },
        { key: "icf", zh: "環境與個人診斷 (ICF)", en: "ICF Diagnostic" },
        { key: "action", zh: "漸進式行動計劃", en: "Action Plan" }
      ];
      const weakest = dims.reduce((a, b) => (record.radar[b.key] < record.radar[a.key] ? b : a));
      return state.locale === "en"
        ? `${label}: across your ${record.evaluatedCount} evaluated session(s), <strong>${weakest.en}</strong> scored lowest (${record.radar[weakest.key]}). That is where more practice would show up first.`
        : `${label}：在你 ${record.evaluatedCount} 場已評估面談中，<strong>${weakest.zh}</strong> 的平均最低（${record.radar[weakest.key]} 分）。那裡是練習最快看得見變化的地方。`;
    }

    return state.locale === "en"
      ? `${label}: theory modules are all complete. Hold an interview with an API key to see figures computed from your own record here.`
      : `${label}：理論模組已全部完成。以金鑰進行一次面談後，這裡會顯示來自你自己紀錄的數字。`;
  })();

  const feedbackLine = hasRadarData
    ? (state.locale === "en"
        ? `<strong>AI practice feedback</strong>: your ${totalSessions} evaluated session(s) average <strong>${totalAvg}</strong> across the five dimensions.`
        : `<strong>AI 即時回饋（練習參考）</strong>：你 ${totalSessions} 場已評估面談的五維平均為 <strong>${totalAvg}</strong> 分。`)
    : (state.locale === "en"
        ? "No evaluated sessions yet. Once you finish an interview with an API key, the figures here will be computed from your own record."
        : "尚無已評估的面談紀錄。完成一次有金鑰的面談後，這裡會顯示來自你自己紀錄的平均分。");

  // Create markup for history list
  let historyMarkup = "";
  if (historySessions.length === 0) {
    historyMarkup = `
      <div class="glass-card" style="text-align: center; padding: 48px 24px; color: var(--text-muted); font-size: 0.9rem; border: 1px dashed var(--card-border);">
        <i class="fa-solid fa-folder-open" style="font-size: 3rem; color: var(--accent-purple); opacity: 0.5; margin-bottom: 12px; display: block;"></i>
        ${state.locale === "en" ? "No session history recorded yet. Complete a roleplay session to unlock." : state.locale === "zh-CN" ? "尚无已记录的面谈历程。完成一次个案模拟对话后即可在此查看。" : "尚無已記錄的面談歷程。完成一次個案模擬對話後即可在此查看。"}
      </div>
    `;
  } else {
    historyMarkup = `
      <div class="history-grid">
        ${historySessions.map(session => {
          const evaluated = hasEvaluation(session);
          const avgScore = evaluated ? Math.round((session.report.scores.empathy + session.report.scores.changeTalk + session.report.scores.actFlexibility + session.report.scores.icfAccuracy + session.report.scores.actionPlanning) / 5) : null;
          return `
            <div class="history-card" role="button" tabindex="0" data-activate aria-label="查看面談紀錄：${escHtml(session.caseName)}（${escHtml(session.date)}）" data-session-id="${escHtml(session.id)}">
              <div class="history-card-header">
                <span class="history-card-avatar">${escHtml(session.caseAvatar)}</span>
                <span class="history-card-date">${escHtml(session.date)}</span>
              </div>
              <div class="history-card-name">${escHtml(session.caseName)}</div>
              <div class="history-card-diag">${escHtml(session.caseDiagnostic)}</div>
              <div class="history-card-scores">
                ${evaluated ? `
                  <span class="history-score-tag high">${state.locale === "en" ? "Avg" : "平均"} ${escHtml(avgScore)}分</span>
                  <span class="history-score-tag">${state.locale === "en" ? "Empathy" : "同理"} ${escHtml(session.report.scores.empathy)}</span>
                  <span class="history-score-tag">${state.locale === "en" ? "ACT" : "彈性"} ${escHtml(session.report.scores.actFlexibility)}</span>
                ` : `
                  <span class="history-score-tag" style="border-color:rgba(245,158,11,0.4); color:var(--accent-amber); background:rgba(245,158,11,0.1);">
                    <i class="fa-solid fa-clapperboard"></i> ${state.locale === "en" ? "Demo — not evaluated" : "離線示範 · 未評估"}
                  </span>
                `}
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  container.innerHTML = `
    <div class="grid-2col" style="margin-bottom: 24px; align-items:stretch;">
      
      <!-- Left: Study hours progression -->
      <div class="glass-card" style="display:flex; flex-direction:column; gap:16px;">
        <h3 style="font-size:1.15rem; font-weight:800; color:var(--text-bright);">
          ${state.locale === "en" ? "Self-Study Progression" : state.locale === "zh-CN" ? "理论学习时数分布 (自学时数)" : "理論學習時數分布 (自學時數)"}
        </h3>
        
        <!-- Progress representation -->
        ${(() => {
          const actCompleted = (state.theoryProgress.act.info ? 1 : 0) + (state.theoryProgress.act.flashcards ? 1 : 0) + (state.theoryProgress.act.test ? 1 : 0);
          const actPercent = Math.round((actCompleted / 3) * 100);
          const miCompleted = (state.theoryProgress.mi.info ? 1 : 0) + (state.theoryProgress.mi.flashcards ? 1 : 0) + (state.theoryProgress.mi.test ? 1 : 0);
          const miPercent = Math.round((miCompleted / 3) * 100);
          const icfCompleted = (state.theoryProgress.icf.info ? 1 : 0) + (state.theoryProgress.icf.flashcards ? 1 : 0) + (state.theoryProgress.icf.test ? 1 : 0);
          const icfPercent = Math.round((icfCompleted / 3) * 100);

          return `
            <div style="display:flex; flex-direction:column; gap:16px; margin:16px 0;">
              <div>
                <div style="display:flex; justify-content:space-between; font-size:0.8rem; margin-bottom:4px;">
                  <span style="color:var(--text-muted); font-weight:600;">ACT ${state.locale === "en" ? "Acceptance & Commitment" : "接納承諾療法"}</span>
                  <span style="color:var(--text-bright); font-weight:700;">${actPercent}% (${actCompleted}/3)</span>
                </div>
                <div style="background:rgba(255,255,255,0.05); height:8px; border-radius:10px; overflow:hidden; margin-bottom:6px;">
                  <div style="background:var(--accent-purple); width:${actPercent}%; height:100%; border-radius:10px;"></div>
                </div>
                <div style="display:flex; gap:10px; font-size:0.7rem; color:var(--text-muted);">
                  <span><i class="fa-solid ${state.theoryProgress.act.info ? 'fa-circle-check' : 'fa-circle'}" style="color:${state.theoryProgress.act.info ? 'var(--accent-green)' : 'var(--text-muted)'};"></i> ${t("self_study_item_info")}</span>
                  <span><i class="fa-solid ${state.theoryProgress.act.flashcards ? 'fa-circle-check' : 'fa-circle'}" style="color:${state.theoryProgress.act.flashcards ? 'var(--accent-green)' : 'var(--text-muted)'};"></i> ${t("self_study_item_cards")}</span>
                  <span><i class="fa-solid ${state.theoryProgress.act.test ? 'fa-circle-check' : 'fa-circle'}" style="color:${state.theoryProgress.act.test ? 'var(--accent-green)' : 'var(--text-muted)'};"></i> ${t("self_study_item_test")}</span>
                </div>
              </div>

              <div>
                <div style="display:flex; justify-content:space-between; font-size:0.8rem; margin-bottom:4px;">
                  <span style="color:var(--text-muted); font-weight:600;">MI ${state.locale === "en" ? "Motivational Interviewing" : "動機式訪談"}</span>
                  <span style="color:var(--text-bright); font-weight:700;">${miPercent}% (${miCompleted}/3)</span>
                </div>
                <div style="background:rgba(255,255,255,0.05); height:8px; border-radius:10px; overflow:hidden; margin-bottom:6px;">
                  <div style="background:var(--accent-amber); width:${miPercent}%; height:100%; border-radius:10px;"></div>
                </div>
                <div style="display:flex; gap:10px; font-size:0.7rem; color:var(--text-muted);">
                  <span><i class="fa-solid ${state.theoryProgress.mi.info ? 'fa-circle-check' : 'fa-circle'}" style="color:${state.theoryProgress.mi.info ? 'var(--accent-green)' : 'var(--text-muted)'};"></i> ${t("self_study_item_info")}</span>
                  <span><i class="fa-solid ${state.theoryProgress.mi.flashcards ? 'fa-circle-check' : 'fa-circle'}" style="color:${state.theoryProgress.mi.flashcards ? 'var(--accent-green)' : 'var(--text-muted)'};"></i> ${t("self_study_item_cards")}</span>
                  <span><i class="fa-solid ${state.theoryProgress.mi.test ? 'fa-circle-check' : 'fa-circle'}" style="color:${state.theoryProgress.mi.test ? 'var(--accent-green)' : 'var(--text-muted)'};"></i> ${t("self_study_item_test")}</span>
                </div>
              </div>

              <div>
                <div style="display:flex; justify-content:space-between; font-size:0.8rem; margin-bottom:4px;">
                  <span style="color:var(--text-muted); font-weight:600;">ICF ${state.locale === "en" ? "Full Matrix" : "全人復康矩陣"}</span>
                  <span style="color:var(--text-bright); font-weight:700;">${icfPercent}% (${icfCompleted}/3)</span>
                </div>
                <div style="background:rgba(255,255,255,0.05); height:8px; border-radius:10px; overflow:hidden; margin-bottom:6px;">
                  <div style="background:var(--accent-cyan); width:${icfPercent}%; height:100%; border-radius:10px;"></div>
                </div>
                <div style="display:flex; gap:10px; font-size:0.7rem; color:var(--text-muted);">
                  <span><i class="fa-solid ${state.theoryProgress.icf.info ? 'fa-circle-check' : 'fa-circle'}" style="color:${state.theoryProgress.icf.info ? 'var(--accent-green)' : 'var(--text-muted)'};"></i> ${t("self_study_item_info")}</span>
                  <span><i class="fa-solid ${state.theoryProgress.icf.flashcards ? 'fa-circle-check' : 'fa-circle'}" style="color:${state.theoryProgress.icf.flashcards ? 'var(--accent-green)' : 'var(--text-muted)'};"></i> ${t("self_study_item_cards")}</span>
                  <span><i class="fa-solid ${state.theoryProgress.icf.test ? 'fa-circle-check' : 'fa-circle'}" style="color:${state.theoryProgress.icf.test ? 'var(--accent-green)' : 'var(--text-muted)'};"></i> ${t("self_study_item_test")}</span>
                </div>
              </div>
            </div>
          `;
        })()}
        
        <p style="font-size:0.8rem; color:var(--text-muted); line-height:1.5; margin:0;">
          ${nextStepSuggestion}
        </p>
      </div>

      <!-- Right: Interactive Dynamic Skills Radar Chart 2.0 -->
      <div class="glass-card" style="display:flex; flex-direction:column; gap:12px; align-items:center; position:relative; overflow:hidden;">
        <h3 style="font-size:1.15rem; font-weight:800; color:var(--text-bright); align-self:flex-start; margin-bottom:4px;">
          ${state.locale === "en" ? "Overall Competence Radar" : state.locale === "zh-CN" ? "综合复康辅导实践力 (Competence Radar)" : "綜合復康輔導實踐力 (Competence Radar)"}
        </h3>
        
        <!-- Dynamic Interactive SVG radar representation -->
        <svg width="220" height="220" viewBox="0 0 200 200" role="img" aria-label="${escHtml(record.radar ? `綜合復康輔導實踐力雷達圖：傾聽共情 ${record.radar.empathy} 分、改變談話 ${record.radar.changeTalk} 分、心理解離 ${record.radar.defusion} 分、全人評估 ${record.radar.icf} 分、承諾行動 ${record.radar.action} 分` : "尚無已評估的面談紀錄")}" style="margin:4px 0; z-index:2;">
          <!-- Radar grid rings -->
          <circle cx="100" cy="100" r="80" fill="none" stroke="var(--illustration-line-faint)" stroke-width="1"/>
          <circle cx="100" cy="100" r="60" fill="none" stroke="var(--illustration-line-faint)" stroke-width="1"/>
          <circle cx="100" cy="100" r="40" fill="none" stroke="var(--illustration-line-faint)" stroke-width="1"/>
          <circle cx="100" cy="100" r="20" fill="none" stroke="var(--illustration-line-faint)" stroke-width="1"/>
          
          <!-- Radar axes -->
          <line x1="100" y1="100" x2="100" y2="20" stroke="var(--illustration-line)" stroke-width="1"/>
          <line x1="100" y1="100" x2="176" y2="76" stroke="var(--illustration-line)" stroke-width="1"/>
          <line x1="100" y1="100" x2="147" y2="165" stroke="var(--illustration-line)" stroke-width="1"/>
          <line x1="100" y1="100" x2="53" y2="165" stroke="var(--illustration-line)" stroke-width="1"/>
          <line x1="100" y1="100" x2="24" y2="76" stroke="var(--illustration-line)" stroke-width="1"/>
          
          <!-- Dynamic Score Polygon（Milestone 7：無已評估紀錄時不輸出，只留格線） -->
          ${pointsStr
            ? `<polygon id="radar-poly" points="${pointsStr}" fill="rgba(6, 182, 212, 0.25)" stroke="var(--accent-cyan)" stroke-width="2" style="transition: points 0.5s ease-out; filter: drop-shadow(0 0 6px rgba(6,182,212,0.15));"/>`
            : `<text x="100" y="103" fill="var(--text-muted)" font-size="9" text-anchor="middle" style="font-weight:700;">${state.locale === "en" ? "No record yet" : "尚無紀錄"}</text>`}

          <!-- Interactive Dot Markers at maximum radius -->
          <circle class="radar-dot" role="button" tabindex="0" data-activate aria-label="檢視傾聽共情維度建議" data-dim="0" cx="100" cy="20" r="4.5" fill="var(--accent-purple)" style="cursor:pointer; transition: r 0.2s, fill 0.2s; filter:drop-shadow(0 0 4px var(--accent-purple));"></circle>
          <circle class="radar-dot" role="button" tabindex="0" data-activate aria-label="檢視改變談話維度建議" data-dim="1" cx="176" cy="76" r="4.5" fill="var(--accent-rose)" style="cursor:pointer; transition: r 0.2s, fill 0.2s; filter:drop-shadow(0 0 4px var(--accent-rose));"></circle>
          <circle class="radar-dot" role="button" tabindex="0" data-activate aria-label="檢視心理解離維度建議" data-dim="2" cx="147" cy="165" r="4.5" fill="var(--accent-purple)" style="cursor:pointer; transition: r 0.2s, fill 0.2s; filter:drop-shadow(0 0 4px var(--accent-purple));"></circle>
          <circle class="radar-dot" role="button" tabindex="0" data-activate aria-label="檢視環境與個人診斷維度建議" data-dim="3" cx="53" cy="165" r="4.5" fill="var(--accent-amber)" style="cursor:pointer; transition: r 0.2s, fill 0.2s; filter:drop-shadow(0 0 4px var(--accent-amber));"></circle>
          <circle class="radar-dot" role="button" tabindex="0" data-activate aria-label="檢視漸進式行動計劃維度建議" data-dim="4" cx="24" cy="76" r="4.5" fill="var(--accent-cyan)" style="cursor:pointer; transition: r 0.2s, fill 0.2s; filter:drop-shadow(0 0 4px var(--accent-cyan));"></circle>

          <!-- Clickable Axis Labels -->
          <text class="radar-label" data-dim="0" x="100" y="15" fill="var(--text-muted)" font-size="8" text-anchor="middle" style="cursor:pointer; font-weight:700; transition: fill 0.2s, font-size 0.2s;">${state.locale === "en" ? "Empathy (MI)" : "傾聽共情 (MI)"}</text>
          <text class="radar-label" data-dim="1" x="182" y="76" fill="var(--text-muted)" font-size="8" text-anchor="start" style="cursor:pointer; font-weight:700; transition: fill 0.2s, font-size 0.2s;">${state.locale === "en" ? "Change Talk" : "改變談話 (MI)"}</text>
          <text class="radar-label" data-dim="2" x="152" y="175" fill="var(--text-muted)" font-size="8" text-anchor="start" style="cursor:pointer; font-weight:700; transition: fill 0.2s, font-size 0.2s;">${state.locale === "en" ? "Defusion (ACT)" : "心理解離 (ACT)"}</text>
          <text class="radar-label" data-dim="3" x="48" y="175" fill="var(--text-muted)" font-size="8" text-anchor="end" style="cursor:pointer; font-weight:700; transition: fill 0.2s, font-size 0.2s;">${state.locale === "en" ? "ICF Diagnostic" : "環境與個人診斷"}</text>
          <text class="radar-label" data-dim="4" x="18" y="76" fill="var(--text-muted)" font-size="8" text-anchor="end" style="cursor:pointer; font-weight:700; transition: fill 0.2s, font-size 0.2s;">${state.locale === "en" ? "Action Plan" : "漸進式行動計劃"}</text>
        </svg>

        <p style="font-size:0.8rem; color:var(--text-muted); text-align:center; margin: 0 0 6px 0;">
          ${feedbackLine}
        </p>
        ${practiceSupportNoticeHTML("text-align:center; margin:0 0 10px 0;")}

        <!-- Dynamic Recommendation Console mounting point -->
        <div id="radar-recommendation-panel" style="width:100%; background:var(--nested-bg-medium); border:1px solid var(--card-border); border-radius:10px; padding:12px; animation:fadeIn 0.4s ease; text-align:left;">
          <div id="radar-rec-content"></div>
        </div>
      </div>

    </div>

    <!-- Phase 6 SVG Longitudinal Trend Chart -->
    ${generateLongitudinalChartHTML(historySessions)}

    <!-- Phase 5 Visual Therapy Portfolios History section -->
    <div class="history-section-title" style="margin-top: 32px;">
      <i class="fa-solid fa-folder-open" style="color:var(--accent-purple);"></i>
      ${state.locale === "en" ? "Therapy Portfolios History Log" : state.locale === "zh-CN" ? "面谈历程会话档案库" : "面談歷程會話檔案庫"}
    </div>
    ${historyMarkup}

    <!-- Achievement Wall (Phase 4) -->
    ${renderAchievementsWall()}
  `;

  // Define static recommendation details database inside renderAnalytics
  const radarDimensionDetails = [
    {
      title: state.locale === "en" ? "Empathy (MI)" : "傾聽共情 (MI)",
      scoreKey: "empathy",
      desc: state.locale === "en" 
        ? "Motivational Interviewing core empathy. Focuses on reflective listening, open-ended questions, and affirmation while suppressing the Righting Reflex."
        : "動機式訪談法 (MI) 的核心心法。同工需使用開放式提問、肯定與深刻的『反映式傾聽 (Reflective Listening)』，接納案主的防衛情緒，避免進行批判或說教型糾正反射。",
      advice: state.locale === "en"
        ? "We suggest conducting more roleplay sessions. Try to start with reflective sentence patterns like 'It sounds like you feel...' in the first two rounds."
        : "建議增加模擬會話練習，在對話前幾輪多使用『聽起來你覺得...』或『你擔心...』的反映句型，避免過早給予就業強行建議。",
      actionBtnText: state.locale === "en" ? "Practice [OARS] Techniques" : "立即前往 [動機式訪談] OARS 訓練",
      actionView: "theory",
      actionTab: "mi"
    },
    {
      title: state.locale === "en" ? "Change Talk (MI)" : "改變談話 (MI)",
      scoreKey: "changeTalk",
      desc: state.locale === "en"
        ? "Eliciting internal motivation. Detect and amplify client's self-expressed language regarding desire, ability, reason, and need to make vocational changes."
        : "引發案主內在就業動機的關鍵技巧。同工需敏銳捕捉案主的準備度與改變性語言，並透過 OARS 提問引導案主口述改變的必要性與個人價值。",
      advice: state.locale === "en"
        ? "Go to the Co-Learning Studio and generate custom AI resistance quizzes to analyze change-talk indicators in depth."
        : "可在小組研討中仔細觀察案主對話片段，學習如何識別 OARS 經典關卡的 Change Talk 特徵，並利用 AI 研討題目生成艙動態生成更多對比題。",
      actionBtnText: state.locale === "en" ? "Go to [Co-Learning Studio]" : "進入 [小組研討] 生成阻抗題",
      actionView: "co-learning",
      actionTab: null
    },
    {
      title: state.locale === "en" ? "Defusion (ACT)" : "心理解離 (ACT)",
      scoreKey: "defusion",
      desc: state.locale === "en"
        ? "Acceptance & Commitment Therapy core. Guide client to separate from cognitive fusions (e.g. self-deprecating labels or paralysis concepts)."
        : "接納承諾療法 (ACT) 的靈魂維度。同工需引導案主與其大腦產生的『廢人標籤』或『殘疾融合想法』進行認知解離，澄清核心價值，重塑觀察自我。",
      advice: state.locale === "en"
        ? "If this score is low, try the Cognitive Defusion Sandbox to practice writing HK Cantonese defusion templates."
        : "若此項得分較低，強烈建議進入 ACT 實務鞏固測驗的『認知解離沙盒』進行寫作，練習港式解離口訣『我注意到，我腦海中浮現一個諗法話我...』。",
      actionBtnText: state.locale === "en" ? "Go to [Cognitive Defusion Sandbox]" : "進入 [認知解離沙盒] 練習解離",
      actionView: "theory",
      actionTab: "act"
    },
    {
      title: state.locale === "en" ? "ICF Diagnostic" : "環境與個人診斷 (ICF)",
      scoreKey: "icf",
      desc: state.locale === "en"
        ? "WHO Biopsychosocial full matrix. Objectively categorize client factors into health, structures, limitations, environment, and personal criteria."
        : "世界衛生組織 (WHO) 全人復康評估矩陣。要求同工徹底摒棄醫學殘疾偏見，將案主特徵客觀分類至健康、身體功能、活動局限、環境與個人因素等 6 大維度中。",
      advice: state.locale === "en"
        ? "Go to the ICF Sandbox to practice drag-and-drop categorizations to improve diagnostic precision."
        : "建議至 ICF 實務測驗分頁的『ICF 診斷沙盒』進行拖曳磁吸分門別類訓練，深入理解如何將環境阻礙因子與個人優勢因子寫入 SOAP 記錄中。",
      actionBtnText: state.locale === "en" ? "Practice [ICF Sandbox]" : "進入 [ICF 全人診斷沙盒] 強化分類",
      actionView: "theory",
      actionTab: "icf"
    },
    {
      title: state.locale === "en" ? "Action Plan" : "漸進式行動計劃",
      scoreKey: "action",
      desc: state.locale === "en"
        ? "Vocational counseling wrap-up. Negotiate committed action plans cut exactly to the client's values and verified readiness indicators."
        : "復康輔導的實戰收尾。同工需與案主共同協商出具備具體性、漸進性且切合 ACT 價值澄清的實際承諾行動 (Committed Action)，防止流於空談。",
      advice: state.locale === "en"
        ? "In the roleplay cabin, leverage the sliding SOAP assistant panel to co-draft committed actions from AI supervisor summaries."
        : "在模擬輔導室最後階段，利用 S-O-A-P 輔助日誌，一鍵開啟側滑式 AI SOAP 建議助手，綜合面談全對白起草承諾協議，大幅提升計劃可行性分數。",
      actionBtnText: state.locale === "en" ? "Practice in [Roleplay Cabin]" : "進入 [個案實戰 Arena] 實踐計劃",
      actionView: "arena",
      actionTab: null
    }
  ];

  function renderRadarRecommendation(idx) {
    const panel = document.getElementById("radar-rec-content");
    if (!panel) return;
    
    const details = radarDimensionDetails[idx];
    // Milestone 7：state.radarScores 為 null 代表尚無已評估紀錄，不得顯示成 0 分。
    const currentScore = state.radarScores ? state.radarScores[details.scoreKey] : null;
    const scoreBadgeText = currentScore === null
      ? (state.locale === "en" ? "Not evaluated" : "未評估")
      : `${state.locale === "en" ? "Score" : "平均"} ${currentScore} ${state.locale === "en" ? "" : "分"}`;
    
    // Highlight active label and dot in SVG
    const labels = container.querySelectorAll(".radar-label");
    const dots = container.querySelectorAll(".radar-dot");
    
    labels.forEach((l, i) => {
      l.style.fill = (i === idx) ? "var(--accent-cyan)" : "var(--text-muted)";
      l.style.fontSize = (i === idx) ? "9.5px" : "8px";
    });
    
    dots.forEach((d, i) => {
      d.setAttribute("r", (i === idx) ? "6.5" : "4.5");
      d.style.fill = (i === idx) ? "var(--accent-cyan)" : "";
    });
    
    panel.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; border-bottom:1px solid rgba(255,255,255,0.06); padding-bottom:6px;">
        <h4 style="font-size:0.92rem; font-weight:800; color:var(--text-bright); display:flex; align-items:center; gap:6px; margin:0;">
          <i class="fa-solid fa-compass" style="color:var(--accent-cyan);"></i>
          ${details.title}
        </h4>
        <span class="lcd-digital-badge" style="font-size:0.75rem; padding:2px 8px;">${scoreBadgeText}</span>
      </div>
      <p style="font-size:0.78rem; color:var(--text-main); line-height:1.5; margin:0 0 10px 0;">${details.desc}</p>
      <div style="background:rgba(6,182,212,0.04); border:1px solid rgba(6,182,212,0.12); padding:8px 12px; border-radius:8px; margin-bottom:10px; font-size:0.75rem; line-height:1.5; color:var(--text-bright);">
        <strong>💡 ${state.locale === "en" ? "Clinical Advice" : "臨床改善建議"}</strong>：${details.advice}
      </div>
      <button class="btn btn-primary" id="radar-rec-action-btn" style="width:100%; padding:6px 0; justify-content:center; font-size:0.75rem;">
        <i class="fa-solid fa-bolt"></i> ${details.actionBtnText}
      </button>
    `;
    
    // Attach click on recommendation shortcut button
    document.getElementById("radar-rec-action-btn").addEventListener("click", () => {
      AudioSynth.playClick();
      if (details.actionView) {
        switchView(details.actionView);
        if (details.actionTab) {
          // Wait slightly for DOM to mount and click sub-tab
          setTimeout(() => {
            const tab = document.getElementById(`tab-btn-${details.actionTab}`);
            if (tab) tab.click();
          }, 150);
        }
      }
    });
  }

  // Attach event listener on each history card to trigger visual popup
  const cards = container.querySelectorAll(".history-card");
  cards.forEach(card => {
    card.addEventListener("click", () => {
      const sessionId = card.getAttribute("data-session-id");
      const foundSession = historySessions.find(s => s.id === sessionId);
      if (foundSession) {
        showSessionDetailPopup(foundSession, card);
      }
    });
  });

  // Attach Radar clicks to labels and dots
  const radarLabels = container.querySelectorAll(".radar-label");
  const radarDots = container.querySelectorAll(".radar-dot");
  
  radarLabels.forEach(label => {
    label.addEventListener("click", () => {
      const idx = parseInt(label.getAttribute("data-dim"));
      AudioSynth.playClick();
      renderRadarRecommendation(idx);
    });
  });
  
  radarDots.forEach(dot => {
    dot.addEventListener("click", () => {
      const idx = parseInt(dot.getAttribute("data-dim"));
      AudioSynth.playClick();
      renderRadarRecommendation(idx);
    });
  });
  
  // Render default first view (Empathy) on load
  renderRadarRecommendation(0);
}

/**
 * Milestone 7：單場面談的五維分數卡（只在該場**確實有** AI 評估時呼叫）。
 * 座標公式與儀表板縮影、分析頁共用 radarPolygonPoints()。
 */
export function renderSessionScoreCard(scores) {
  const radar = {
    empathy: scores.empathy || 0,
    changeTalk: scores.changeTalk || 0,
    defusion: scores.actFlexibility || 0,
    icf: scores.icfAccuracy || 0,
    action: scores.actionPlanning || 0
  };
  const rows = [
    [state.locale === "en" ? "Empathy (MI OARS)" : "同理反映", radar.empathy],
    [state.locale === "en" ? "Capture Change Talk" : "改變談話", radar.changeTalk],
    [state.locale === "en" ? "ACT Flexibility" : "心理彈性", radar.defusion],
    [state.locale === "en" ? "ICF Matrix Diagnostic" : "全人評估", radar.icf],
    [state.locale === "en" ? "Action Planning" : "承諾行動", radar.action]
  ];

  return `
    <div class="glass-card" style="display:flex; flex-direction:column; gap:12px; align-items:center; background:var(--nested-bg-medium); padding:16px;">
      <h4 style="font-size:0.85rem; font-weight:800; color:var(--text-bright); align-self:flex-start;">
        ${state.locale === "en" ? "Competence Scores" : state.locale === "zh-CN" ? "本次面谈技巧评分" : "本次面談技巧評分"}
      </h4>
      <svg width="180" height="180" viewBox="0 0 200 200">
        <circle cx="100" cy="100" r="80" fill="none" stroke="var(--illustration-line-faint)" stroke-width="1"/>
        <circle cx="100" cy="100" r="60" fill="none" stroke="var(--illustration-line-faint)" stroke-width="1"/>
        <circle cx="100" cy="100" r="40" fill="none" stroke="var(--illustration-line-faint)" stroke-width="1"/>
        <circle cx="100" cy="100" r="20" fill="none" stroke="var(--illustration-line-faint)" stroke-width="1"/>

        <line x1="100" y1="100" x2="100" y2="20" stroke="var(--illustration-line)" stroke-width="1"/>
        <line x1="100" y1="100" x2="176" y2="76" stroke="var(--illustration-line)" stroke-width="1"/>
        <line x1="100" y1="100" x2="147" y2="165" stroke="var(--illustration-line)" stroke-width="1"/>
        <line x1="100" y1="100" x2="53" y2="165" stroke="var(--illustration-line)" stroke-width="1"/>
        <line x1="100" y1="100" x2="24" y2="76" stroke="var(--illustration-line)" stroke-width="1"/>

        <text x="100" y="15" fill="var(--text-muted)" font-size="8" text-anchor="middle">${state.locale === "en" ? "Empathy (MI)" : "同理反映"}</text>
        <text x="182" y="76" fill="var(--text-muted)" font-size="8" text-anchor="start">${state.locale === "en" ? "Change Talk" : "改變談話"}</text>
        <text x="152" y="175" fill="var(--text-muted)" font-size="8" text-anchor="start">${state.locale === "en" ? "Flexibility (ACT)" : "心理彈性"}</text>
        <text x="48" y="175" fill="var(--text-muted)" font-size="8" text-anchor="end">${state.locale === "en" ? "Diagnostic (ICF)" : "全人評估"}</text>
        <text x="18" y="76" fill="var(--text-muted)" font-size="8" text-anchor="end">${state.locale === "en" ? "Action Plan" : "承諾行動"}</text>

        <polygon points="${radarPolygonPoints(radar, 80)}" fill="rgba(6, 182, 212, 0.25)" stroke="var(--accent-cyan)" stroke-width="2"/>
      </svg>

      <div style="width:100%; display:flex; flex-direction:column; gap:4px; font-size:0.75rem;">
        ${rows.map(([label, val]) => `
          <div style="display:flex; justify-content:space-between; border-bottom:1px dashed var(--card-border);">
            <span style="color:var(--text-muted);">${label}</span>
            <span style="font-weight:700; color:var(--text-bright);">${val}</span>
          </div>
        `).join("")}
      </div>
      ${practiceSupportNoticeHTML("margin-top:4px;")}
    </div>
  `;
}

/** Milestone 7：未評估面談的說明卡 —— 取代舊版那張全 0 的雷達。 */
export function renderSessionNotEvaluatedCard() {
  return `
    <div class="glass-card" style="display:flex; flex-direction:column; gap:12px; background:var(--nested-bg-medium); padding:16px;">
      <h4 style="font-size:0.85rem; font-weight:800; color:var(--accent-amber); display:flex; align-items:center; gap:6px;">
        <i class="fa-solid fa-clapperboard"></i> ${state.locale === "en" ? "Not evaluated" : "本次面談未經評估"}
      </h4>
      <p style="font-size:0.8rem; color:var(--text-main); line-height:1.6; margin:0;">
        ${state.locale === "en"
          ? "This session ran in offline demo mode, so there is no AI clinical evaluation — no scores, no radar, no supervisor summary. The transcript and the notes you wrote are real and are shown in the other tabs."
          : "本次面談在<b>離線示範模式</b>下進行，沒有 AI 臨床評估 —— 沒有評分、沒有雷達圖、沒有督導總結。其他分頁的逐字紀錄與你自己撰寫的日誌是真實內容。"}
      </p>
      <p style="font-size:0.78rem; color:var(--text-muted); line-height:1.6; margin:0;">
        ${state.locale === "en"
          ? "To have future sessions evaluated, set a Gemini API key in Settings."
          : "若要讓日後的面談產生評估，請在「系統設定」中填入 Gemini API 金鑰。"}
      </p>
    </div>
  `;
}

export function showSessionDetailPopup(session, triggerEl = null) {
  // Play click sound
  AudioSynth.playClick();

  // Create overlay if not exists
  let overlay = document.getElementById("session-detail-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "session-detail-overlay";
    overlay.className = "popup-overlay";
    document.body.appendChild(overlay);
  }

  const evaluated = hasEvaluation(session);
  const scoreBlockHTML = evaluated
    ? renderSessionScoreCard(session.report.scores)
    : renderSessionNotEvaluatedCard();

  overlay.setAttribute("aria-labelledby", "popup-session-title");

  // Render full detailed portfolio
  overlay.innerHTML = `
    <div class="popup-content">
      <div class="popup-header">
        <h3 class="popup-title" id="popup-session-title">
          <i class="fa-solid fa-folder-open" style="color:var(--accent-purple); margin-right:8px;"></i>
          面談歷程全息查看：${escHtml(session.caseName)}
        </h3>
        <button class="btn btn-circle" id="popup-close-btn" style="border:none; background:transparent;" title="關閉視窗" aria-label="關閉面談歷程視窗">
          <i class="fa-solid fa-xmark" style="font-size: 1.25rem;"></i>
        </button>
      </div>
      <div class="popup-body">
        
        <!-- Tab controls inside popup -->
        <div class="notes-tab-group" role="tablist" aria-label="面談詳情分頁" style="margin-bottom:12px;">
          <div class="notes-tab active" role="tab" tabindex="0" data-activate aria-selected="true" id="tab-popup-report">督導評估報告</div>
          <div class="notes-tab" role="tab" tabindex="0" data-activate aria-selected="false" id="tab-popup-transcript">對話記錄與督導指引</div>
          <div class="notes-tab" role="tab" tabindex="0" data-activate aria-selected="false" id="tab-popup-notes">面談日誌 SOAP／ICF</div>
        </div>

        <!-- Section 1: Supervisor Report Tab Content -->
        <div class="popup-tab-content" id="popup-content-report" role="tabpanel">
          <div class="grid-2col" style="gap: 16px;">
            ${scoreBlockHTML}

            ${evaluated ? `
            <div style="display:flex; flex-direction:column; gap:12px;">
              <h4 style="font-size:0.9rem; font-weight:800; color:var(--text-bright); display:flex; align-items:center; gap:6px;">
                <i class="fa-solid fa-user-tie" style="color:var(--accent-cyan);"></i> 督導意見總結
              </h4>
              <p style="font-size:0.8rem; color:var(--text-main); line-height:1.6; background:var(--nested-bg-faint); padding:12px; border-radius:8px; border-left:4px solid var(--accent-cyan); max-height:220px; overflow-y:auto;">
                ${escHtml(session.report.summary).replace(/\n/g, "<br>")}
              </p>
            </div>` : ""}
          </div>
        </div>

        <!-- Section 2: Dialogue Transcript + Turn-by-Turn Supervisor Guidance (M11 / D27) -->
        <div class="popup-tab-content" id="popup-content-transcript" role="tabpanel" style="display:none;">
          <div class="chat-history-container" style="max-height: 380px; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 12px; background: var(--nested-bg-medium); border-radius: 8px;">
            ${session.history.map(msg => {
              const isUser = msg.role === "user";
              const hintMarkup = (!isUser && msg.coachHint)
                ? `<div style="margin-top:8px; padding:8px 10px; background:rgba(6,182,212,0.08); border-left:3px solid var(--accent-cyan); border-radius:6px; font-size:0.78rem; color:var(--text-main); line-height:1.5;">
                     <strong style="color:var(--accent-cyan);"><i class="fa-solid fa-user-tie"></i> 當時 AI 督導提示：</strong><br>${escHtml(msg.coachHint).replace(/\n/g, "<br>")}
                   </div>`
                : "";
              return `
                <div class="chat-bubble ${isUser ? 'bubble-user' : 'bubble-assistant'}${msg.scripted ? ' bubble-scripted' : ''}" style="margin: 4px 0; max-width: 85%; ${isUser ? 'align-self: flex-end;' : 'align-self: flex-start;'}">
                  <div class="bubble-meta">${isUser ? "輔導員 (你)" : escHtml(session.caseName)}${msg.scripted ? `<span class="bubble-scripted-tag"><i class="fa-solid fa-clapperboard"></i> 示範劇本</span>` : ""}</div>
                  <div class="bubble-text" style="font-size:0.85rem; line-height:1.5;">${escHtml(msg.text)}</div>
                  ${hintMarkup}
                </div>
              `;
            }).join("")}
          </div>
        </div>

        <!-- Section 3: SOAP & ICF Notes Tab Content -->
        <div class="popup-tab-content" id="popup-content-notes" role="tabpanel" style="display:none;">
          <div style="background: rgba(255,255,255,0.02); border: 1px solid var(--card-border); border-radius: 8px; padding: 16px; min-height: 200px;">
            <h4 style="font-size:0.88rem; font-weight:700; color:var(--text-bright); margin-bottom:8px;">
              <i class="fa-solid fa-pen-to-square"></i> 面談日誌備份
            </h4>
            <pre style="font-family:inherit; font-size:0.85rem; color:var(--text-main); white-space:pre-wrap; line-height:1.6;">${escHtml(formatSessionNotesForDisplay(session.notes, "本次面談未撰寫任何日誌記錄。"))}</pre>
          </div>
        </div>

      </div>
      <div class="popup-footer">
        <button class="btn btn-cyan" id="popup-export-btn" style="margin-right:10px;"><i class="fa-solid fa-download"></i> 匯出報告</button>
        <button class="btn" id="popup-close-confirm-btn">關閉</button>
      </div>
    </div>
  `;

  // Add event listeners for popup tabs
  const tabReport = overlay.querySelector("#tab-popup-report");
  const tabTranscript = overlay.querySelector("#tab-popup-transcript");
  const tabNotes = overlay.querySelector("#tab-popup-notes");

  const contentReport = overlay.querySelector("#popup-content-report");
  const contentTranscript = overlay.querySelector("#popup-content-transcript");
  const contentNotes = overlay.querySelector("#popup-content-notes");

  function switchPopupTab(activeTab, activeContent) {
    AudioSynth.playClick();
    [tabReport, tabTranscript, tabNotes].forEach(t => {
      t.classList.remove("active");
      t.setAttribute("aria-selected", "false");
    });
    [contentReport, contentTranscript, contentNotes].forEach(c => c.style.display = "none");
    
    activeTab.classList.add("active");
    activeTab.setAttribute("aria-selected", "true");
    activeContent.style.display = "block";
  }

  tabReport.addEventListener("click", () => switchPopupTab(tabReport, contentReport));
  tabTranscript.addEventListener("click", () => switchPopupTab(tabTranscript, contentTranscript));
  tabNotes.addEventListener("click", () => switchPopupTab(tabNotes, contentNotes));

  // Export event listener
  overlay.querySelector("#popup-export-btn").addEventListener("click", () => {
    AudioSynth.playClick();
    exportSessionReport(session.report, session);
  });

  // Close event listeners with M10 focus restoration
  let cleanupDialog = null;
  const closePopup = () => {
    AudioSynth.playClick();
    overlay.classList.remove("show");
    if (cleanupDialog) {
      cleanupDialog();
      cleanupDialog = null;
    }
  };

  overlay.querySelector("#popup-close-btn").addEventListener("click", closePopup);
  overlay.querySelector("#popup-close-confirm-btn").addEventListener("click", closePopup);

  // Trigger animation show & trap focus
  setTimeout(() => {
    overlay.classList.add("show");
    cleanupDialog = enhanceModalDialog(overlay, closePopup, triggerEl);
  }, 50);
}

/* ==========================================================================
   View 8: Settings
   ========================================================================== */
/**
 * 每日 AI 呼叫額度面板。數字由 geminiService 的單一計數點提供，
 * 此處只負責呈現與接收上限調整。
 */
/** 面板重繪後重新接上上限輸入事件。 */
