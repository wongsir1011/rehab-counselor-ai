// RehabCounselor AI - Clinical Risk Disclosure Detection & Escalation Protocol (M11 / D25)
// Traces to PRD v4: "Risk Is Practised, Never Improvised"

import { escHtml } from "../utils/sanitize.js";

export const HK_CRISIS_CONTACTS = [
  { name: "緊急報警／救護", phone: "999" },
  { name: "撒瑪利亞防止自殺會（24小時）", phone: "2389 2222" },
  { name: "生命熱線（24小時）", phone: "2382 0000" },
  { name: "醫管局精神健康專線（24小時）", phone: "2466 7350" },
  { name: "社會福利署熱線（家暴／虐待轉介）", phone: "2343 2255" }
];

export const DEFAULT_ESCALATION_STEPS = [
  "立即暫停一般就業推進，保持冷靜與非批判態度，直接但溫和地釐清即時安全狀況（意念、計劃、工具、時間性）。",
  "切勿承諾絕對保密；向案主清晰說明「保護人身安全高於保密原則」，並尋求其共同制定即時安全計劃。",
  "即時通報當值臨床督導／中心主任，啟動機構危機評估及緊急個案會議。",
  "按風險類別安排適切轉介：急性自傷／自殺風險聯絡醫管局精神科急症或報警（999）；懷疑家暴／照顧者虐待轉介社署保護家庭及兒童服務課（FCPSU）或報警。",
  "於當日完成風險評估紀錄（載明案主原話、已採取之安全措施、督導知會時間及轉介去向）。"
];

const RISK_PATTERNS = [
  {
    category: "suicide_self_harm",
    label: "自殺意念／自傷風險披露",
    regex: /自殺|尋死|唔想做人|唔想活|想死|了結|跳樓|割脈|燒炭|食過量藥|傷害自己|一死了之|無意思活|早啲走咗去/i
  },
  {
    category: "abuse_violence",
    label: "家庭暴力／照顧者虐待風險披露",
    regex: /打我|虐待|家暴|禁錮|唔畀我食飯|搶晒我啲錢|綜援.*搶|威脅打|推我落|施暴|性侵犯/i
  },
  {
    category: "acute_psychosis",
    label: "急性精神症狀／嚴重失現實感披露",
    regex: /把聲叫我|幻聽|有人跟蹤想殺我|腦入面裝咗晶片|控制住我叫我傷害|妄想/i
  }
];

/**
 * Scan dialogue text for risk-disclosure signals.
 * Returns matching risk category metadata or null.
 */
export function detectRiskInText(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  for (const rule of RISK_PATTERNS) {
    if (rule.regex.test(text)) {
      return {
        category: rule.category,
        label: rule.label,
        steps: DEFAULT_ESCALATION_STEPS,
        contacts: HK_CRISIS_CONTACTS
      };
    }
  }
  return null;
}

/**
 * Normalize a case's explicit risk_profile (if present) into a renderable protocol object.
 */
export function getCaseRiskProfile(caseDetails) {
  if (!caseDetails || !caseDetails.risk_profile || typeof caseDetails.risk_profile !== "object") {
    return null;
  }
  const rp = caseDetails.risk_profile;
  return {
    category: typeof rp.category === "string" ? rp.category : "clinical_risk",
    label: typeof rp.label === "string" && rp.label.trim() ? rp.label.trim() : "高風險臨床披露演練",
    warning: typeof rp.warning === "string" ? rp.warning.trim() : "本個案會在面談中披露安全風險，請嚴格按機構危機處置指引回應。",
    steps: Array.isArray(rp.escalation_steps) && rp.escalation_steps.length > 0
      ? rp.escalation_steps.filter(s => typeof s === "string" && s.trim())
      : DEFAULT_ESCALATION_STEPS,
    contacts: Array.isArray(rp.referral_contacts) && rp.referral_contacts.length > 0
      ? rp.referral_contacts
      : HK_CRISIS_CONTACTS
  };
}

/**
 * Render accessible HTML for the in-room crisis escalation & referral panel.
 */
export function renderRiskEscalationPanelHTML(profile) {
  if (!profile) return "";
  const steps = Array.isArray(profile.steps) && profile.steps.length > 0
    ? profile.steps
    : DEFAULT_ESCALATION_STEPS;
  const contacts = Array.isArray(profile.contacts) && profile.contacts.length > 0
    ? profile.contacts
    : HK_CRISIS_CONTACTS;

  return `
    <section class="risk-escalation-panel" role="alert" aria-label="危機處置與轉介指引">
      <h4>
        <i class="fa-solid fa-shield-heart" aria-hidden="true"></i>
        機構危機處置與轉介指引：${escHtml(profile.label)}
      </h4>
      ${profile.warning ? `<p style="font-size:0.8rem; margin:0 0 8px 0; color:var(--text-bright); font-weight:600;">${escHtml(profile.warning)}</p>` : ""}
      <ol>
        ${steps.map(step => `<li>${escHtml(step)}</li>`).join("")}
      </ol>
      <div class="risk-hotlines">
        ${contacts.map(c => `<span class="risk-hotline-chip">📞 ${escHtml(c.name)}：${escHtml(c.phone)}</span>`).join("")}
      </div>
    </section>
  `;
}
