// RehabCounselor AI - ICF Case Biopsychosocial Assessment Board
import { escHtml } from "../utils/sanitize.js";
import { state } from "../core/state.js";
import { AudioSynth } from "../core/audioSynth.js";
import { checkAndUnlockAchievements } from "../core/achievements.js";
import { switchView } from "../core/router.js";
import { startRoleplaySession } from "./roleplayView.js";

export function startICFAssessment(selectedCase) {
  state.activeCase = selectedCase;
  state.activeView = "icf_board";

  const title = document.getElementById("view-title");
  const subtitle = document.getElementById("view-subtitle");
  title.textContent = `ICF 個案全人分析：${selectedCase.name}`;
  subtitle.textContent = `請小組或同工個人，將左側案主背景特徵，分類拖放到右側正確的 ICF 五大評估維度中。`;

  const mount = document.getElementById("content-view-mount");
  
  // Prepare dynamic list of factor tags in random order
  const factors = [...selectedCase.icf_factors].sort(() => Math.random() - 0.5);

  mount.innerHTML = `
    <div class="icf-interactive-board">
      
      <!-- Left: Factors Pool -->
      <div class="glass-card" style="display:flex; flex-direction:column; gap:12px;">
        <h4 style="font-size:0.95rem; font-weight:800; color:var(--text-bright); border-bottom:1px solid var(--card-border); padding-bottom:8px;">
          案主特徵因子池 (${factors.length} 個)
        </h4>
        <p style="font-size:0.75rem; color:var(--text-muted);">請點擊或拖放特徵到右側對應的 ICF 維度。小組共同研討效果更佳！</p>
        
        <div id="icf-factor-pool" style="display:flex; flex-direction:column; gap:8px; overflow-y:auto; max-height:450px;">
          ${factors.map((f, idx) => `
            <div class="icf-source-factor" draggable="true" id="icf-factor-${idx}" data-type="${escHtml(f.type)}" data-text="${escHtml(f.text)}">
              <i class="fa-solid fa-grip-vertical" style="color:var(--text-muted); margin-right:6px;"></i> ${escHtml(f.text)}
            </div>
          `).join("")}
        </div>
      </div>

      <!-- Right: ICF 5-category Board -->
      <div style="display:flex; flex-direction:column; gap:16px;">
        
        <!-- ICF Matrix Layout Grid -->
        <div class="icf-matrix-grid">
          <!-- 1. Health Condition (Occupies top-left or separate box) -->
          <div class="glass-card icf-drop-zone" id="icf-zone-health_condition" data-zone="health_condition">
            <h4><i class="fa-solid fa-notes-medical" style="color:var(--accent-rose);"></i> 健康狀況</h4>
            <div class="zone-mount-point" style="margin-top:8px; display:flex; flex-direction:column; gap:6px;"></div>
          </div>

          <!-- 2. Body Functions & Structures -->
          <div class="glass-card icf-drop-zone" id="icf-zone-body_functions" data-zone="body_functions">
            <h4><i class="fa-solid fa-stethoscope" style="color:var(--accent-purple);"></i> 身體功能結構</h4>
            <div class="zone-mount-point" style="margin-top:8px; display:flex; flex-direction:column; gap:6px;"></div>
          </div>

          <!-- 3. Activities -->
          <div class="glass-card icf-drop-zone" id="icf-zone-activities" data-zone="activities">
            <h4><i class="fa-solid fa-wheelchair" style="color:var(--accent-cyan);"></i> 個人活動 (Capacity)</h4>
            <div class="zone-mount-point" style="margin-top:8px; display:flex; flex-direction:column; gap:6px;"></div>
          </div>

          <!-- 4. Participation -->
          <div class="glass-card icf-drop-zone" id="icf-zone-participation" data-zone="participation">
            <h4><i class="fa-solid fa-briefcase" style="color:var(--accent-green);"></i> 社會參與 (Performance)</h4>
            <div class="zone-mount-point" style="margin-top:8px; display:flex; flex-direction:column; gap:6px;"></div>
          </div>

          <!-- 5. Environmental Factors -->
          <div class="glass-card icf-drop-zone" id="icf-zone-environmental_factors" data-zone="environmental_factors">
            <h4><i class="fa-solid fa-building-columns" style="color:var(--accent-amber);"></i> 環境因素</h4>
            <div class="zone-mount-point" style="margin-top:8px; display:flex; flex-direction:column; gap:6px;"></div>
          </div>

          <!-- 6. Personal Factors -->
          <div class="glass-card icf-drop-zone" id="icf-zone-personal_factors" data-zone="personal_factors">
            <h4><i class="fa-solid fa-user" style="color:var(--text-muted);"></i> 個人因素</h4>
            <div class="zone-mount-point" style="margin-top:8px; display:flex; flex-direction:column; gap:6px;"></div>
          </div>
        </div>

        <!-- Submit Evaluation bar -->
        <div style="display:flex; justify-content:flex-end; gap:12px;">
          <button class="btn btn-primary" id="icf-submit-analysis-btn">提交 AI 診斷評估</button>
          <button class="btn" id="icf-cancel-btn">取消返回</button>
        </div>

      </div>

    </div>
  `;

  // Initialize Drag & Drop Events
  initICFDragAndDrop();

  // Cancel trigger
  document.getElementById("icf-cancel-btn").addEventListener("click", () => {
    switchView("arena");
  });

  // Submit trigger
  document.getElementById("icf-submit-analysis-btn").addEventListener("click", () => evaluateICFMapping());
}

export function initICFDragAndDrop() {
  const pool = document.getElementById("icf-factor-pool");
  const factors = pool.querySelectorAll(".icf-source-factor");
  const zones = document.querySelectorAll(".icf-drop-zone");

  factors.forEach(factor => {
    factor.addEventListener("dragstart", (e) => {
      e.dataTransfer.setData("text/plain", factor.id);
    });

    // Mobile fallback click-to-select
    factor.addEventListener("click", () => {
      const activeZone = document.querySelector(".icf-drop-zone.dragover");
      if (activeZone) {
        moveFactorToZone(factor, activeZone);
      } else {
        // Find first empty zone or ask user
        const targetZone = prompt("請輸入你要分類到的區域（1:健康, 2:身體功能, 3:活動, 4:參與, 5:環境, 6:個人）");
        const zonesList = ["health_condition", "body_functions", "activities", "participation", "environmental_factors", "personal_factors"];
        const matchedType = zonesList[parseInt(targetZone) - 1];
        if (matchedType) {
          const matchingZone = document.getElementById(`icf-zone-${matchedType}`);
          moveFactorToZone(factor, matchingZone);
        }
      }
    });
  });

  zones.forEach(zone => {
    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      zone.classList.add("dragover");
    });

    zone.addEventListener("dragleave", () => {
      zone.classList.remove("dragover");
    });

    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      zone.classList.remove("dragover");
      const factorId = e.dataTransfer.getData("text/plain");
      const factor = document.getElementById(factorId);
      if (factor) {
        moveFactorToZone(factor, zone);
      }
    });
  });
}

export function moveFactorToZone(factorEl, zoneEl) {
  const mountPoint = zoneEl.querySelector(".zone-mount-point");
  const text = factorEl.getAttribute("data-text");   // 個案資料 —— 下方進 innerHTML 前必須 escape
  const targetType = zoneEl.getAttribute("data-zone");
  const correctType = factorEl.getAttribute("data-type");

  const tag = document.createElement("div");
  tag.className = "factor-tag";
  tag.setAttribute("data-correct", correctType);
  tag.setAttribute("data-placed", targetType);
  tag.innerHTML = `
    <span>${escHtml(text)}</span>
    <span class="remove-btn" title="移回特徵池"><i class="fa-solid fa-xmark"></i></span>
  `;

  // Remove tag handler
  tag.querySelector(".remove-btn").addEventListener("click", () => {
    tag.remove();
    factorEl.style.display = "block"; // Restore to pool
  });

  mountPoint.appendChild(tag);
  factorEl.style.display = "none"; // Hide in pool
}

export function evaluateICFMapping() {
  const zones = document.querySelectorAll(".icf-drop-zone");
  let totalPlaced = 0;
  let correctCount = 0;
  let incorrectList = [];

  zones.forEach(zone => {
    const tags = zone.querySelectorAll(".factor-tag");
    tags.forEach(tag => {
      totalPlaced++;
      const correct = tag.getAttribute("data-correct");
      const placed = tag.getAttribute("data-placed");
      
      if (correct === placed) {
        correctCount++;
      } else {
        incorrectList.push({
          text: tag.querySelector("span").textContent,
          correct: correct,
          placed: placed
        });
      }
    });
  });

  const pool = document.getElementById("icf-factor-pool");
  const unplaced = Array.from(pool.querySelectorAll(".icf-source-factor")).filter(f => f.style.display !== "none");

  if (totalPlaced === 0) {
    alert("請先將案主特徵因子分類放入右側的 ICF 框格中。");
    return;
  }

  // Render evaluation report
  const scorePercent = Math.round((correctCount / totalPlaced) * 100);
  
  let evaluationHtml = `
    <div class="glass-card" style="max-width: 650px; margin: 20px auto; display:flex; flex-direction:column; gap:20px;">
      <div style="text-align:center;">
        <span style="font-size:4rem;">📊</span>
        <h3 style="font-size:1.4rem; font-weight:800; color:var(--text-bright); margin-top:8px;">小組/個人 ICF 分類診斷完成！</h3>
        <p style="font-size:1.8rem; font-weight:900; color:${scorePercent >= 80 ? 'var(--accent-green)' : scorePercent >= 60 ? 'var(--accent-amber)' : 'var(--accent-rose)'}; margin-top:6px;">
          準確率：${scorePercent}% (${correctCount}/${totalPlaced})
        </p>
      </div>

      <div style="border-top:1px solid var(--card-border); padding-top:16px;">
        <h4 style="color:var(--text-bright); margin-bottom:8px;"><i class="fa-solid fa-circle-info" style="color:var(--accent-cyan);"></i> ICF 專家臨床剖析反饋：</h4>
  `;

  if (incorrectList.length === 0 && unplaced.length === 0) {
    // Unlock ICF assessment expert achievement
    checkAndUnlockAchievements("icf_expert");

    evaluationHtml += `
      <p style="color:var(--accent-green); font-size:0.9rem; font-weight:600; line-height:1.6;">
        【堪稱完美！】小組非常精準地辨識了阿強所有的 ICF 維度！這反映了同工極佳的全人評估眼界，能清晰將阿強中風疾病本身（身體功能損傷）與他想養家但面臨小巴環境抗拒（活動與社會參與障礙）完美區分開來。這為後續制定精準的職業復康計劃打下了無比堅實的基礎！
      </p>
    `;
  } else {
    evaluationHtml += `
      <p style="font-size:0.88rem; color:var(--text-main); margin-bottom:12px;">分類反思指引：</p>
      <ul style="list-style:none; display:flex; flex-direction:column; gap:10px; font-size:0.82rem;">
        ${incorrectList.map(item => `
          <li style="background:rgba(244,63,94,0.06); padding:8px 12px; border-radius:6px; border-left:3px solid var(--accent-rose);">
            <strong>「${escHtml(item.text)}」</strong><br>
            <span style="color:var(--text-muted);">你放入了：</span><span style="color:var(--accent-rose); font-weight:700;">${getICFName(item.placed)}</span> | 
            <span style="color:var(--text-muted);">專家建議放入：</span><span style="color:var(--accent-green); font-weight:700;">${getICFName(item.correct)}</span>
          </li>
        `).join("")}
        ${unplaced.map(item => `
          <li style="background:rgba(245,158,11,0.06); padding:8px 12px; border-radius:6px; border-left:3px solid var(--accent-amber);">
            <strong>「${item.getAttribute("data-text")}」</strong> 未被分類放入，建議小組深入探討該因子對職業復康的實務影響。
          </li>
        `).join("")}
      </ul>
    `;
  }

  evaluationHtml += `
      </div>
      <div style="display:flex; justify-content:flex-end; gap:12px; border-top:1px solid var(--card-border); padding-top:16px;">
        <button class="btn btn-primary" id="icf-eval-close-btn">重新挑戰 / 返回</button>
      </div>
    </div>
  `;

  const mount = document.getElementById("content-view-mount");
  mount.innerHTML = evaluationHtml;

  document.getElementById("icf-eval-close-btn").addEventListener("click", () => {
    switchView("arena");
  });
}

export function getICFName(type) {
  const map = {
    health_condition: "健康狀況",
    body_functions: "身體功能與結構",
    activities: "個人活動 (Capacity)",
    participation: "社會參與 (Performance)",
    environmental_factors: "環境因素 (促進/阻礙)",
    personal_factors: "個人因素"
  };
  return map[type] || type;
}

/* ==========================================================================
   View 6: Co-Learning Studio (Group learning branch sandboxes)
   ========================================================================== */
