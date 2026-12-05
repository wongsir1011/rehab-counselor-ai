// RehabCounselor AI - Markdown Clinical Supervision Report Exporter (M6 / M7 / M11 D27)
import { state } from "../core/state.js";
import { hasEvaluation, PRACTICE_SUPPORT_NOTICE } from "../core/record.js";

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
    const who = h.role === "user" ? "輔導員" : "案主";
    const tag = h.scripted ? "［示範劇本］" : "";
    let line = `${idx + 1}. **${who}${tag}**：${h.text}`;
    if (h.role !== "user" && typeof h.coachHint === "string" && h.coachHint.trim()) {
      const indentedHint = h.coachHint.trim().replace(/\n/g, "\n   > ");
      line += `\n   > **[AI 臨床督導當時提示]** ${indentedHint}`;
    }
    return line;
  }).join("\n\n");

  const notesObj = sessionData.notes || {};
  const soapNotes = (notesObj.soap || "").trim() || "（未填寫 SOAP 記錄）";
  const icfNotes = (notesObj.icf || "").trim() || "（未填寫 ICF 評估）";
  const diagnostic = sessionData.diagnostic || "未知診斷";
  const dateStr = sessionData.date || new Date().toLocaleString("zh-HK");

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
    `## 📝 同工面談日誌記錄\n` +
    `### SOAP 日誌：\n${soapNotes}\n\n` +
    `### ICF 臨床評估表：\n${icfNotes}\n\n` +
    `## 🗣️ 面談歷史對話回顧（含逐回合督導指引）\n` +
    (hasScripted ? `> ⚠️ 本次面談部分或全部回合來自「離線示範劇本」，並非真實 AI 生成的案主回應，標記為［示範劇本］。\n\n` : "") +
    (hasCoachHints ? `> ℹ️ 以下已逐回合附上 AI 當時給予同工的臨床督導提示，供真人督導審閱。${PRACTICE_SUPPORT_NOTICE}\n\n` : "") +
    `${historyText}\n`;
}

export function exportSessionReport(report, historicalSession = null) {
  const caseName = historicalSession ? historicalSession.caseName : (state.activeCase ? state.activeCase.name : "未知個案");
  const historyData = historicalSession ? historicalSession.history : (state.activeSession ? state.activeSession.history : []);
  const notesObj = historicalSession ? historicalSession.notes : (state.activeSession ? state.activeSession.notes : {});
  const diagnostic = historicalSession
    ? (historicalSession.caseDiagnostic || "未知診斷")
    : (state.activeCase ? (state.activeCase.health_condition || state.activeCase.diagnostic || "未知診斷") : "未知診斷");
  const dateStr = historicalSession ? historicalSession.date : new Date().toLocaleString("zh-HK");

  const content = buildSessionReportMarkdown(report, {
    caseName,
    history: historyData,
    notes: notesObj,
    diagnostic,
    date: dateStr
  });

  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;

  const cleanDate = dateStr.replace(/[\/\s:]/g, "-");
  a.download = `RehabCounselor_Report_${caseName}_${cleanDate}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
