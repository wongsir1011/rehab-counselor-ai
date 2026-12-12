// RehabCounselor AI - Clinical Supervision Report Exporter (Markdown + Print-Ready Standalone HTML/PDF)
import { escHtml } from "./sanitize.js";
import { state } from "../core/state.js";
import { hasEvaluation, radarPolygonPoints, PRACTICE_SUPPORT_NOTICE } from "../core/record.js";
import { formatAudioDuration, sanitizeVocalFeedback } from "../core/multimodalAudio.js";
import { sanitizeBranchMeta, buildBranchComparison } from "../core/branchRetry.js";

/**
 * Pure Markdown builder (unit-testable).
 * M11 / D27: carries turn-by-turn AI supervisor guidance (`coachHint`) alongside
 * each client turn so the human Clinical Supervisor can audit every piece of AI feedback.
 */
export function buildSessionReportMarkdown(report, sessionData) {
  const caseName = sessionData.caseName || "未知個案";
  const historyData = Array.isArray(sessionData.history) ? sessionData.history : [];
  const hasScripted = historyData.some(h => h && h.scripted);
  const hasCoachHints = historyData.some(h => h && typeof h.coachHint === "string" && h.coachHint.trim());

  const historyText = historyData.map((h, idx) => {
    const isUser = h && h.role === "user";
    const who = isUser ? "輔導員" : "案主";
    const scriptedTag = h && h.scripted ? "［示範劇本］" : "";
    const audioTag = (isUser && h && h.inputMode === "audio")
      ? `［原音輸入${Number.isFinite(h.audioDurationSec) && h.audioDurationSec > 0 ? " " + formatAudioDuration(h.audioDurationSec * 1000) : ""}］`
      : "";
    let line = `${idx + 1}. **${who}${scriptedTag}${audioTag}**：${h.text}`;
    if (!isUser && typeof h.coachHint === "string" && h.coachHint.trim()) {
      const indentedHint = h.coachHint.trim().replace(/\n/g, "\n   > ");
      line += `\n   > **[AI 臨床督導當時提示]** ${indentedHint}`;
    }
    const vf = !isUser ? sanitizeVocalFeedback(h && h.vocalFeedback) : null;
    if (vf) {
      const metrics = [
        vf.tone ? `語氣：${vf.tone}` : "",
        vf.pace ? `語速停頓：${vf.pace}` : "",
        vf.empathyWarmth ? `同理溫度：${vf.empathyWarmth}` : ""
      ].filter(Boolean).join(" ｜ ");
      const detail = [metrics, vf.observation].filter(Boolean).join(" — ");
      line += `\n   > **[AI 聲學語氣評核]** ${detail}`;
    }
    return line;
  }).join("\n\n");

  const notesObj = sessionData.notes || {};
  const soapNotes = (notesObj.soap || "").trim() || "（未填寫 SOAP 記錄）";
  const icfNotes = (notesObj.icf || "").trim() || "（未填寫 ICF 評估）";
  const diagnostic = sessionData.diagnostic || "未知診斷";
  const dateStr = sessionData.date || new Date().toLocaleString("zh-HK");

  const branchComparison = sessionData.branchMeta
    ? buildBranchComparison(sessionData.branchMeta, historyData)
    : null;
  const branchSectionMarkdown = (branchComparison && branchComparison.status === "ready" && branchComparison.retried)
    ? `## 🌿 刻意練習：關鍵回合分支對比（第 ${branchComparison.turnNumber} 回合）\n` +
      `- **原版輔導員回應**：${branchComparison.original.userText}\n` +
      `- **原版案主反應**：${branchComparison.original.clientReply || "（無記錄）"}\n` +
      `- **分支重試回應**：${branchComparison.retried.userText}\n` +
      `- **分支案主新反應**：${branchComparison.retried.clientReply}\n\n`
    : "";

  return `# RehabCounselor AI - 復康輔導與督導評核報告\n\n` +
    `案主姓名：${caseName}\n` +
    `就業診斷：${diagnostic}\n` +
    `評估日期：${dateStr}\n\n` +
    (hasEvaluation({ report })
      ? `## 📊 督導評估成績\n` +
        `- 同理心與反映式傾聽 (MI OARS)：${report.scores.empathy} 分\n` +
        `- 激發改變性談話 (MI Change Talk)：${report.scores.changeTalk} 分\n` +
        `- 心理彈性引導 (ACT Hexaflex)：${report.scores.actFlexibility} 分\n` +
        `- 全人障礙與環境評估 (ICF Matrix)：${report.scores.icfAccuracy} 分\n` +
        `- 承諾行動計劃可行性：${report.scores.actionPlanning} 分\n\n` +
        `## 💬 臨床督導總結 (Supervisor Feedback)\n` +
        `${report.summary}\n\n` +
        `> ${PRACTICE_SUPPORT_NOTICE}\n\n`
      : `## 📊 督導評估成績\n` +
        `本次面談在**離線示範模式**下進行，沒有 AI 臨床評估，因此沒有評分與督導總結。\n` +
        `以下的逐字紀錄與面談日誌為真實內容。\n\n`) +
    branchSectionMarkdown +
    `## 📝 同工面談日誌記錄\n` +
    `### SOAP 日誌：\n${soapNotes}\n\n` +
    `### ICF 臨床評估表：\n${icfNotes}\n\n` +
    `## 🗣️ 面談歷史對話回顧（含逐回合督導指引）\n` +
    (hasScripted ? `> ⚠️ 本次面談部分或全部回合來自「離線示範劇本」，並非真實 AI 生成的案主回應，標記為［示範劇本］。\n\n` : "") +
    (hasCoachHints ? `> ℹ️ 以下已逐回合附上 AI 當時給予同工的臨床督導提示，供真人督導審閱。${PRACTICE_SUPPORT_NOTICE}\n\n` : "") +
    `${historyText}\n`;
}

function resolveExportContext(historicalSession) {
  const rawBranch = historicalSession ? historicalSession.branchMeta : (state.activeSession ? state.activeSession.branchMeta : null);
  return {
    caseName: historicalSession ? historicalSession.caseName : (state.activeCase ? state.activeCase.name : "未知個案"),
    history: historicalSession ? historicalSession.history : (state.activeSession ? state.activeSession.history : []),
    notes: historicalSession ? historicalSession.notes : (state.activeSession ? state.activeSession.notes : {}),
    diagnostic: historicalSession
      ? (historicalSession.caseDiagnostic || "未知診斷")
      : (state.activeCase ? (state.activeCase.health_condition || state.activeCase.diagnostic || "未知診斷") : "未知診斷"),
    date: historicalSession ? historicalSession.date : new Date().toLocaleString("zh-HK"),
    counselorName: (state.userName || "").trim() || "職業復康輔導同工",
    branchMeta: sanitizeBranchMeta(rawBranch)
  };
}

function triggerFileDownload(content, mimeType, filename) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Pure standalone print-ready HTML supervision report builder (Part B, zero <script> tags, A4 @media print).
 */
export function buildSessionReportHTML(report, sessionData) {
  const caseName = sessionData.caseName || "未知個案";
  const diagnostic = sessionData.diagnostic || "未知診斷";
  const dateStr = sessionData.date || new Date().toLocaleString("zh-HK");
  const counselorName = sessionData.counselorName || "職業復康輔導同工";
  const historyData = Array.isArray(sessionData.history) ? sessionData.history : [];
  const notesObj = sessionData.notes || {};
  const soapNotes = (notesObj.soap || "").trim() || "（未填寫 SOAP 記錄）";
  const icfNotes = (notesObj.icf || "").trim() || "（未填寫 ICF 評估）";
  const evaluated = hasEvaluation({ report });
  const hasScripted = historyData.some(h => h && h.scripted);

  let evaluationSection = `
    <section class="card notice-offline">
      <h2>臨床督導評估狀態</h2>
      <p>本次面談於<strong>離線示範模式</strong>進行，沒有 AI 臨床評估與評分（雷達圖刻意留白，避免虛構評分）。以下對話逐字紀錄與 SOAP／ICF 日誌均為真實練習紀錄。</p>
    </section>
  `;

  if (evaluated) {
    const s = report.scores;
    const pts = radarPolygonPoints({
      empathy: s.empathy,
      changeTalk: s.changeTalk,
      defusion: s.actFlexibility,
      icf: s.icfAccuracy,
      action: s.actionPlanning
    }, 80);
    const avg = Math.round((s.empathy + s.changeTalk + s.actFlexibility + s.icfAccuracy + s.actionPlanning) / 5);
    evaluationSection = `
      <section class="card eval-grid">
        <div class="radar-box">
          <h2>五維臨床練習表現（平均 ${avg} 分）</h2>
          <svg viewBox="0 0 200 200" width="210" height="210" role="img" aria-label="五維臨床表現雷達圖">
            <circle cx="100" cy="100" r="80" fill="none" stroke="#cbd5e1" stroke-width="1"/>
            <circle cx="100" cy="100" r="60" fill="none" stroke="#cbd5e1" stroke-width="1"/>
            <circle cx="100" cy="100" r="40" fill="none" stroke="#cbd5e1" stroke-width="1"/>
            <circle cx="100" cy="100" r="20" fill="none" stroke="#cbd5e1" stroke-width="1"/>
            <line x1="100" y1="20" x2="100" y2="180" stroke="#e2e8f0" stroke-width="1"/>
            <line x1="24" y1="75" x2="176" y2="125" stroke="#e2e8f0" stroke-width="1"/>
            <line x1="53" y1="165" x2="147" y2="35" stroke="#e2e8f0" stroke-width="1"/>
            ${pts ? `<polygon points="${pts}" fill="rgba(14, 116, 144, 0.22)" stroke="#0e7490" stroke-width="2.2"/>` : ""}
            <text x="100" y="13" text-anchor="middle" font-size="9" fill="#0f172a">同理 ${s.empathy}</text>
            <text x="172" y="70" text-anchor="middle" font-size="9" fill="#0f172a">改變談話 ${s.changeTalk}</text>
            <text x="150" y="192" text-anchor="middle" font-size="9" fill="#0f172a">ACT ${s.actFlexibility}</text>
            <text x="50" y="192" text-anchor="middle" font-size="9" fill="#0f172a">ICF ${s.icfAccuracy}</text>
            <text x="28" y="70" text-anchor="middle" font-size="9" fill="#0f172a">行動 ${s.actionPlanning}</text>
          </svg>
        </div>
        <div>
          <h2>督導評分明細與總結</h2>
          <table class="score-table">
            <tr><th>同理心與反映式傾聽 (MI OARS)</th><td>${s.empathy} 分</td></tr>
            <tr><th>激發改變性談話 (MI Change Talk)</th><td>${s.changeTalk} 分</td></tr>
            <tr><th>心理彈性引導 (ACT Hexaflex)</th><td>${s.actFlexibility} 分</td></tr>
            <tr><th>全人障礙與環境評估 (ICF Matrix)</th><td>${s.icfAccuracy} 分</td></tr>
            <tr><th>承諾行動計劃可行性</th><td>${s.actionPlanning} 分</td></tr>
          </table>
          <p class="summary-text">${escHtml(report.summary || "").replace(/\n/g, "<br>")}</p>
        </div>
      </section>
    `;
  }

  const rowsHtml = historyData.map((h, idx) => {
    const isUser = h && h.role === "user";
    const who = isUser ? "輔導員" : "案主";
    const scriptedTag = h && h.scripted ? `<span class="badge-demo">示範劇本</span>` : "";
    const audioTag = (isUser && h && h.inputMode === "audio")
      ? `<span class="badge-audio">原音${Number.isFinite(h.audioDurationSec) && h.audioDurationSec > 0 ? " " + escHtml(formatAudioDuration(h.audioDurationSec * 1000)) : ""}</span>`
      : "";
    const hintText = (!isUser && typeof h?.coachHint === "string" && h.coachHint.trim())
      ? escHtml(h.coachHint.trim()).replace(/\n/g, "<br>")
      : "";
    const vf = !isUser ? sanitizeVocalFeedback(h && h.vocalFeedback) : null;
    const vocalMarkup = vf ? `
      <div class="vocal-note">
        <strong>AI 聲學語氣評核：</strong>
        ${vf.tone ? `語氣：${escHtml(vf.tone)}` : ""}${vf.pace ? ` ｜ 語速停頓：${escHtml(vf.pace)}` : ""}${vf.empathyWarmth ? ` ｜ 同理溫度：${escHtml(vf.empathyWarmth)}` : ""}
        ${vf.observation ? `<div class="vocal-note-obs">${escHtml(vf.observation)}</div>` : ""}
      </div>
    ` : "";
    const hintCell = (hintText || vocalMarkup)
      ? `${hintText || `<span class="muted">—</span>`}${vocalMarkup}`
      : `<span class="muted">—</span>`;
    return `
      <tr>
        <td class="col-idx">${idx + 1}</td>
        <td class="col-turn">
          <div class="speaker ${isUser ? "speaker-user" : "speaker-client"}">${who}${scriptedTag}${audioTag}</div>
          <div>${escHtml(h?.text || "").replace(/\n/g, "<br>")}</div>
        </td>
        <td class="col-hint">${hintCell}</td>
      </tr>
    `;
  }).join("");

  return `<!DOCTYPE html>
<html lang="zh-Hant-HK">
<head>
  <meta charset="UTF-8">
  <title>RehabCounselor AI 臨床督導審閱報告 — ${escHtml(caseName)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: "PingFang HK", "Noto Sans TC", "Microsoft JhengHei", sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 24px; line-height: 1.55; }
    .container { max-width: 920px; margin: 0 auto; background: #ffffff; padding: 28px; border: 1px solid #cbd5e1; border-radius: 10px; }
    .print-tip { background: #eff6ff; border: 1px solid #93c5fd; color: #1e3a8a; padding: 10px 14px; border-radius: 8px; font-size: 13px; margin-bottom: 18px; }
    header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 18px; }
    h1 { font-size: 20px; margin: 0 0 8px 0; }
    h2 { font-size: 15px; margin: 0 0 10px 0; color: #0e7490; }
    h3 { font-size: 13.5px; margin: 0 0 6px 0; }
    .meta-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px 16px; font-size: 13px; color: #334155; }
    .notice-box { background: #fefce8; border-left: 4px solid #ca8a04; padding: 10px 14px; font-size: 12.5px; margin: 14px 0; color: #713f12; }
    .card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; margin-bottom: 16px; break-inside: avoid; }
    .eval-grid { display: grid; grid-template-columns: 240px 1fr; gap: 18px; align-items: start; }
    .score-table { width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 10px; }
    .score-table th, .score-table td { border-bottom: 1px solid #e2e8f0; padding: 5px 6px; text-align: left; }
    .score-table td { text-align: right; font-weight: 700; }
    .summary-text { font-size: 13px; color: #1e293b; background: #f8fafc; padding: 10px; border-radius: 6px; margin: 0; }
    .notes-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 16px; break-inside: avoid; }
    pre { font-family: inherit; white-space: pre-wrap; font-size: 12.5px; margin: 0; color: #1e293b; background: #f8fafc; padding: 10px; border-radius: 6px; border: 1px solid #e2e8f0; }
    .audit-table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin-top: 8px; }
    .audit-table th, .audit-table td { border: 1px solid #cbd5e1; padding: 8px 10px; vertical-align: top; text-align: left; }
    .audit-table thead th { background: #f1f5f9; font-weight: 700; }
    .col-idx { width: 34px; text-align: center !important; color: #64748b; }
    .col-turn { width: 54%; }
    .speaker { font-weight: 700; font-size: 12px; margin-bottom: 3px; }
    .speaker-user { color: #6d28d9; }
    .speaker-client { color: #0e7490; }
    .badge-demo { display: inline-block; margin-left: 6px; font-size: 10.5px; padding: 1px 5px; border-radius: 4px; background: #fef3c7; color: #92400e; border: 1px solid #f59e0b; }
    .badge-audio { display: inline-block; margin-left: 6px; font-size: 10.5px; padding: 1px 5px; border-radius: 4px; background: #ecfeff; color: #0e7490; border: 1px solid #06b6d4; }
    .vocal-note { margin-top: 8px; padding: 6px 8px; border-radius: 6px; background: #f5f3ff; border-left: 3px solid #6d28d9; font-size: 11.5px; color: #3b0764; }
    .vocal-note-obs { margin-top: 3px; color: #1e293b; }
    .branch-compare-card { border: 1.5px solid #06b6d4; background: #f0fdfa; }
    .branch-compare-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 8px; }
    .branch-compare-col { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; font-size: 12.5px; }
    .branch-compare-col h3 { font-size: 13px; margin: 0 0 6px 0; color: #0f172a; }
    .branch-compare-col p { margin: 4px 0; color: #1e293b; }
    .muted { color: #94a3b8; }
    .signoff { border: 1.5px dashed #94a3b8; border-radius: 8px; padding: 14px 16px; margin-top: 18px; break-inside: avoid; }
    .signoff-lines { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-top: 28px; font-size: 13px; color: #334155; }
    .signoff-lines div { border-top: 1px solid #64748b; padding-top: 6px; }
    @media print {
      body { background: #ffffff; padding: 0; }
      .container { border: none; padding: 0; }
      .print-tip { display: none; }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="print-tip">💡 列印或存檔提示：在瀏覽器開啟本檔後按 <strong>Cmd+P (Mac)</strong> 或 <strong>Ctrl+P (Windows)</strong> 即可直接列印或另存為 <strong>PDF</strong> 督導紀錄。</div>
    <header>
      <h1>RehabCounselor AI — 職業復康輔導臨床督導審閱報告</h1>
      <div class="meta-grid">
        <div><strong>案主姓名：</strong>${escHtml(caseName)}</div>
        <div><strong>輔導員：</strong>${escHtml(counselorName)}</div>
        <div><strong>復康診斷：</strong>${escHtml(diagnostic)}</div>
        <div><strong>評估日期：</strong>${escHtml(dateStr)}</div>
      </div>
    </header>
    <div class="notice-box">ℹ️ ${escHtml(PRACTICE_SUPPORT_NOTICE)}${hasScripted ? " 本次對話含［示範劇本］回合。" : ""}</div>
    ${(() => {
      const cmp = sessionData.branchMeta ? buildBranchComparison(sessionData.branchMeta, historyData) : null;
      if (!cmp || cmp.status !== "ready" || !cmp.retried) return "";
      return `
        <section class="card branch-compare-card">
          <h2>刻意練習：關鍵回合分支對比（第 ${escHtml(cmp.turnNumber)} 回合）</h2>
          <div class="branch-compare-grid">
            <div class="branch-compare-col">
              <h3>原版介入</h3>
              <p><strong>輔導員原回應：</strong>${escHtml(cmp.original.userText)}</p>
              <p><strong>案主原反應：</strong>${escHtml(cmp.original.clientReply || "（無記錄）")}</p>
            </div>
            <div class="branch-compare-col">
              <h3>分支重試</h3>
              <p><strong>調整後回應：</strong>${escHtml(cmp.retried.userText)}</p>
              <p><strong>案主新反應：</strong>${escHtml(cmp.retried.clientReply)}</p>
            </div>
          </div>
        </section>
      `;
    })()}
    ${evaluationSection}
    <section class="notes-grid">
      <div class="card" style="margin-bottom:0;">
        <h3>SOAP 輔導日誌</h3>
        <pre>${escHtml(soapNotes)}</pre>
      </div>
      <div class="card" style="margin-bottom:0;">
        <h3>ICF 臨床評估表</h3>
        <pre>${escHtml(icfNotes)}</pre>
      </div>
    </section>
    <section class="card">
      <h2>面談逐字紀錄與逐回合 AI 督導指引對照</h2>
      <table class="audit-table">
        <thead>
          <tr><th>#</th><th>發言者與逐字對白</th><th>當時 AI 臨床督導提示</th></tr>
        </thead>
        <tbody>${rowsHtml || `<tr><td colspan="3" class="muted">（無對話紀錄）</td></tr>`}</tbody>
      </table>
    </section>
    <section class="signoff">
      <h2>真人臨床督導審閱意見</h2>
      <div class="signoff-lines">
        <div>臨床督導簽署</div>
        <div>審閱日期</div>
      </div>
    </section>
  </div>
</body>
</html>`;
}

export function exportSessionReport(report, historicalSession = null) {
  const ctx = resolveExportContext(historicalSession);
  const content = buildSessionReportMarkdown(report, {
    caseName: ctx.caseName,
    history: ctx.history,
    notes: ctx.notes,
    diagnostic: ctx.diagnostic,
    date: ctx.date,
    branchMeta: ctx.branchMeta
  });
  const cleanDate = ctx.date.replace(/[\/\s:]/g, "-");
  triggerFileDownload(content, "text/markdown;charset=utf-8", `RehabCounselor_Report_${ctx.caseName}_${cleanDate}.md`);
}

export function exportSessionReportHTML(report, historicalSession = null) {
  const ctx = resolveExportContext(historicalSession);
  const html = buildSessionReportHTML(report, ctx);
  const cleanDate = ctx.date.replace(/[\/\s:]/g, "-");
  triggerFileDownload(html, "text/html;charset=utf-8", `RehabCounselor_Supervision_${ctx.caseName}_${cleanDate}.html`);
}
