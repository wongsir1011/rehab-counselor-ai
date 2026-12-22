// RehabCounselor AI - ICF Case Biopsychosocial Assessment Board
import { escHtml } from "../utils/sanitize.js";
import { state } from "../core/state.js";
import { AudioSynth } from "../core/audioSynth.js";
import { bindRovingNavigation, updateZoneAccessibleName } from "../core/a11y.js";
import { persistPracticeAttempt } from "../core/vaultController.js";
import { checkAndUnlockAchievements } from "../core/achievements.js";
import { switchView } from "../core/router.js";
import { startRoleplaySession } from "./roleplayView.js";

export function startICFAssessment(selectedCase) {
  state.activeCase = selectedCase;
  state.activeView = "icf_board";

  const title = document.getElementById("view-title");
  const subtitle = document.getElementById("view-subtitle");
  const safeName = (selectedCase && typeof selectedCase.name === "string" && selectedCase.name.trim()) ? selectedCase.name.trim() : "未命名個案";
  title.textContent = `ICF 個案全人分析：${safeName}`;
  subtitle.textContent = `請小組或同工個人，將左側案主背景特徵，分類拖放到右側正確的 ICF 六大評估維度中。`;

  const mount = document.getElementById("content-view-mount");
  const rawFactors = Array.isArray(selectedCase?.icf_factors) ? selectedCase.icf_factors.filter(f => f && typeof f.text === "string" && f.text.trim()) : [];
  if (rawFactors.length === 0) {
    mount.innerHTML = `
      <div class="glass-card" style="max-width:560px; margin:40px auto; padding:28px; text-align:center; display:flex; flex-direction:column; gap:14px; align-items:center;">
        <i class="fa-solid fa-layer-group" style="font-size:2rem; color:var(--accent-cyan);"></i>
        <h3 style="font-size:1.05rem; font-weight:800; color:var(--text-bright);">「${escHtml(safeName)}」尚未配置 ICF 特徵因子</h3>
        <p style="font-size:0.84rem; color:var(--text-muted); line-height:1.6;">
          此個案未帶有可分類的 <code>icf_factors</code> 清單（常見於自定義精簡匯入個案），因此暫不提供 ICF 矩陣分類練習。
        </p>
        <button type="button" class="btn btn-primary" id="icf-empty-back-btn"><i class="fa-solid fa-arrow-left"></i> 返回個案大廳</button>
      </div>
    `;
    const backBtn = document.getElementById("icf-empty-back-btn");
    if (backBtn) backBtn.addEventListener("click", () => switchView("arena", { skipUnsavedGuard: true }));
    return;
  }

  // Prepare dynamic list of factor tags in random order
  const factors = [...rawFactors].sort(() => Math.random() - 0.5);

  mount.innerHTML = `
    <div class="icf-interactive-board">
      
      <!-- Left: Factors Pool -->
      <div class="glass-card" style="display:flex; flex-direction:column; gap:12px;">
        <h4 style="font-size:0.95rem; font-weight:800; color:var(--text-bright); border-bottom:1px solid var(--card-border); padding-bottom:8px;">
          案主特徵因子池 (${factors.length} 個)
        </h4>
        <p style="font-size:0.75rem; color:var(--text-muted);">
          滑鼠拖放，或用鍵盤／點擊選取左側因子（Enter／Space），再用方向鍵切換右側維度標題並按 Enter／Space 放入（Escape 取消選取）。
        </p>
        
        <div id="icf-factor-pool" role="listbox" aria-label="待分類特徵因子" style="display:flex; flex-direction:column; gap:8px; overflow-y:auto; max-height:450px;">
          ${factors.map((f, idx) => `
            <div class="icf-source-factor" role="option" aria-selected="false" tabindex="${idx === 0 ? '0' : '-1'}" data-activate draggable="true" id="icf-factor-${idx}" data-type="${escHtml(f.type)}" data-text="${escHtml(f.text)}">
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
          <div class="glass-card icf-drop-zone" id="icf-zone-health_condition" data-zone="health_condition" data-zone-label="健康狀況">
            <h4 class="icf-zone-header-btn" role="button" tabindex="0" data-activate aria-label="放入「健康狀況」，目前 0 項"><i class="fa-solid fa-notes-medical" style="color:var(--accent-rose);"></i> 健康狀況</h4>
            <div class="zone-mount-point" style="margin-top:8px; display:flex; flex-direction:column; gap:6px;"></div>
          </div>

          <!-- 2. Body Functions & Structures -->
          <div class="glass-card icf-drop-zone" id="icf-zone-body_functions" data-zone="body_functions" data-zone-label="身體功能結構">
            <h4 class="icf-zone-header-btn" role="button" tabindex="-1" data-activate aria-label="放入「身體功能結構」，目前 0 項"><i class="fa-solid fa-stethoscope" style="color:var(--accent-purple);"></i> 身體功能結構</h4>
            <div class="zone-mount-point" style="margin-top:8px; display:flex; flex-direction:column; gap:6px;"></div>
          </div>

          <!-- 3. Activities -->
          <div class="glass-card icf-drop-zone" id="icf-zone-activities" data-zone="activities" data-zone-label="個人活動 (Capacity)">
            <h4 class="icf-zone-header-btn" role="button" tabindex="-1" data-activate aria-label="放入「個人活動 (Capacity)」，目前 0 項"><i class="fa-solid fa-wheelchair" style="color:var(--accent-cyan);"></i> 個人活動 (Capacity)</h4>
            <div class="zone-mount-point" style="margin-top:8px; display:flex; flex-direction:column; gap:6px;"></div>
          </div>

          <!-- 4. Participation -->
          <div class="glass-card icf-drop-zone" id="icf-zone-participation" data-zone="participation" data-zone-label="社會參與 (Performance)">
            <h4 class="icf-zone-header-btn" role="button" tabindex="-1" data-activate aria-label="放入「社會參與 (Performance)」，目前 0 項"><i class="fa-solid fa-briefcase" style="color:var(--accent-green);"></i> 社會參與 (Performance)</h4>
            <div class="zone-mount-point" style="margin-top:8px; display:flex; flex-direction:column; gap:6px;"></div>
          </div>

          <!-- 5. Environmental Factors -->
          <div class="glass-card icf-drop-zone" id="icf-zone-environmental_factors" data-zone="environmental_factors" data-zone-label="環境因素">
            <h4 class="icf-zone-header-btn" role="button" tabindex="-1" data-activate aria-label="放入「環境因素」，目前 0 項"><i class="fa-solid fa-building-columns" style="color:var(--accent-amber);"></i> 環境因素</h4>
            <div class="zone-mount-point" style="margin-top:8px; display:flex; flex-direction:column; gap:6px;"></div>
          </div>

          <!-- 6. Personal Factors -->
          <div class="glass-card icf-drop-zone" id="icf-zone-personal_factors" data-zone="personal_factors" data-zone-label="個人因素">
            <h4 class="icf-zone-header-btn" role="button" tabindex="-1" data-activate aria-label="放入「個人因素」，目前 0 項"><i class="fa-solid fa-user" style="color:var(--text-muted);"></i> 個人因素</h4>
            <div class="zone-mount-point" style="margin-top:8px; display:flex; flex-direction:column; gap:6px;"></div>
          </div>
        </div>
        <div id="icf-board-live-status" role="status" aria-live="polite" style="font-size:0.78rem; color:var(--accent-cyan); min-height:1.2em;"></div>

        <!-- Submit Evaluation bar -->
        <div style="display:flex; justify-content:flex-end; gap:12px;">
          <button class="btn btn-primary" id="icf-submit-analysis-btn">核對 ICF 分類結果</button>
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
  const factors = Array.from(pool.querySelectorAll(".icf-source-factor"));
  const zones = Array.from(document.querySelectorAll(".icf-drop-zone"));
  const zoneHeaders = zones.map(z => z.querySelector("h4")).filter(Boolean);
  const liveStatus = document.getElementById("icf-board-live-status");

  // 暫態選取狀態只存在於閉包內（不寫進 state，遵守 plan/10 §4.2）
  let selectedFactorEl = null;

  const announce = (msg) => {
    if (liveStatus) liveStatus.textContent = msg;
  };

  const clearSelection = () => {
    if (selectedFactorEl) {
      selectedFactorEl.classList.remove("selected-keyboard");
      selectedFactorEl.setAttribute("aria-selected", "false");
      selectedFactorEl = null;
    }
  };

  bindRovingNavigation(factors, "vertical");
  bindRovingNavigation(zoneHeaders, "horizontal");

  factors.forEach(factor => {
    factor.addEventListener("dragstart", (e) => {
      clearSelection();
      e.dataTransfer.setData("text/plain", factor.id);
    });

    // 統一選取 → 放入模型（鍵盤 Enter/Space 與滑鼠／觸控點選共用，已移除原生 prompt()）
    factor.addEventListener("click", () => {
      if (selectedFactorEl === factor) {
        clearSelection();
        announce("已取消選取因子。");
        return;
      }
      clearSelection();
      selectedFactorEl = factor;
      factor.classList.add("selected-keyboard");
      factor.setAttribute("aria-selected", "true");
      announce(`已選取「${factor.getAttribute("data-text")}」，請按方向鍵選擇右側 ICF 維度並按 Enter 放入，或按 Escape 取消。`);
      if (zoneHeaders[0]) {
        zoneHeaders.forEach((h, i) => h.setAttribute("tabindex", i === 0 ? "0" : "-1"));
        zoneHeaders[0].focus();
      }
    });

    factor.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && selectedFactorEl) {
        e.preventDefault();
        clearSelection();
        announce("已取消選取。");
      }
    });
  });

  zones.forEach(zone => {
    const header = zone.querySelector("h4");
    const zoneLabel = zone.getAttribute("data-zone-label") || zone.getAttribute("data-zone");

    const placeSelected = () => {
      if (!selectedFactorEl) return;
      const placedFactor = selectedFactorEl;
      clearSelection();
      moveFactorToZone(placedFactor, zone);
      announce(`已將「${placedFactor.getAttribute("data-text")}」放入「${zoneLabel}」。`);

      // 焦點回到下一個未分類因子，或池空時移至提交鈕
      const remaining = factors.filter(f => f.style.display !== "none");
      if (remaining.length > 0) {
        remaining.forEach((f, i) => f.setAttribute("tabindex", i === 0 ? "0" : "-1"));
        remaining[0].focus();
      } else {
        const submitBtn = document.getElementById("icf-submit-analysis-btn");
        if (submitBtn) submitBtn.focus();
      }
    };

    if (header) {
      header.addEventListener("click", placeSelected);
      header.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && selectedFactorEl) {
          e.preventDefault();
          const prev = selectedFactorEl;
          clearSelection();
          announce("已取消選取，焦點返回原因子。");
          prev.focus();
        }
      });
    }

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
  const zoneLabel = zoneEl.getAttribute("data-zone-label") || getICFName(targetType);
  const correctType = factorEl.getAttribute("data-type");

  const tag = document.createElement("div");
  tag.className = "factor-tag";
  tag.setAttribute("data-correct", correctType);
  tag.setAttribute("data-placed", targetType);
  tag.innerHTML = `
    <span>${escHtml(text)}</span>
    <span class="remove-btn" role="button" tabindex="0" data-activate title="移回特徵池" aria-label="將「${escHtml(text)}」移回特徵池"><i class="fa-solid fa-xmark" aria-hidden="true"></i></span>
  `;

  // Remove tag handler
  tag.querySelector(".remove-btn").addEventListener("click", () => {
    tag.remove();
    factorEl.style.display = "block"; // Restore to pool
    updateZoneAccessibleName(zoneEl, zoneLabel);
    factorEl.focus();
  });

  mountPoint.appendChild(tag);
  factorEl.style.display = "none"; // Hide in pool
  updateZoneAccessibleName(zoneEl, zoneLabel);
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
    // M12 / D26：寫入保險箱練習紀錄，再判定並解鎖「全人評估官」徽章
    persistPracticeAttempt({
      kind: "icf_sandbox",
      itemId: (state.activeCase && state.activeCase.id) || "icf_board",
      correct: true,
      score: correctCount,
      maxScore: totalPlaced
    }).then(() => checkAndUnlockAchievements("icf_expert"));

    const activeCaseName = escHtml((state.activeCase && state.activeCase.name) || "案主");
    evaluationHtml += `
      <p style="color:var(--accent-green); font-size:0.9rem; font-weight:600; line-height:1.6;">
        【堪稱完美！】你非常精準地辨識了「${activeCaseName}」的所有 ICF 維度，清晰區分健康狀況、身體功能結構、個人活動與社會參與、以及環境與個人因素，為後續制定職業復康計劃打下堅實基礎！
      </p>
    `;
  } else {
    persistPracticeAttempt({
      kind: "icf_sandbox",
      itemId: (state.activeCase && state.activeCase.id) || "icf_board",
      correct: false,
      score: correctCount,
      maxScore: totalPlaced + unplaced.length
    });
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
            <strong>「${escHtml(item.getAttribute("data-text"))}」</strong> 未被分類放入，建議小組深入探討該因子對職業復康的實務影響。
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
