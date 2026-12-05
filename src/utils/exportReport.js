// RehabCounselor AI - Markdown Clinical Supervision Report Exporter
import { state } from "../core/state.js";
import { hasEvaluation, PRACTICE_SUPPORT_NOTICE } from "../core/record.js";

export function exportSessionReport(report, historicalSession = null) {
  const caseName = historicalSession ? historicalSession.caseName : (state.activeCase ? state.activeCase.name : "未知個案");
  const historyData = historicalSession ? historicalSession.history : (state.activeSession ? state.activeSession.history : []);
  // M6：示範劇本回合逐行標記，避免督導把離線示範誤讀為真實練習紀錄。
  const historyText = historyData.map(h => {
    const who = h.role === "user" ? "輔導員" : "案主";
    const tag = h.scripted ? "［示範劇本］" : "";
    return `${who}${tag}: ${h.text}`;
  }).join("\n");
  const hasScripted = historyData.some(h => h.scripted);
  
  const notesObj = historicalSession ? historicalSession.notes : (state.activeSession ? state.activeSession.notes : {});
  const soapNotes = (notesObj && notesObj.soap) || "（未填寫 SOAP 記錄）";
  const icfNotes = (notesObj && notesObj.icf) || "（未填寫 ICF 評估）";
  
  const diagnostic = historicalSession ? (historicalSession.caseDiagnostic || "未知診斷") : (state.activeCase ? state.activeCase.health_condition : "未知診斷");
  const dateStr = historicalSession ? historicalSession.date : new Date().toLocaleString();
  
  const content = `# RehabCounselor AI - 復康輔導與督導評核報告\n\n` +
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
    `## 🗣️ 面談歷史對話回顧\n` +
    (hasScripted ? `> ⚠️ 本次面談部分或全部回合來自「離線示範劇本」，並非真實 AI 生成的案主回應，標記為［示範劇本］。\n\n` : "") +
    `${historyText}\n`;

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

// ==========================================================================
// Phase 6: Dynamic Real-time Audio FFT Wave Visualizer
// ==========================================================================
