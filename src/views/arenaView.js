// RehabCounselor AI - Case Catalog Lobby & Bio-Psychosocial Case Generator
import { generateCustomCase } from "../services/geminiService.js";
import { escHtml, sanitizeImportedCase } from "../utils/sanitize.js";
import { state, BUILTIN_CASE_IDS } from "../core/state.js";
import { AudioSynth, triggerConfetti } from "../core/audioSynth.js";
import { prefersReducedMotion } from "../core/a11y.js";
import { getCaseRiskProfile } from "../core/riskProtocol.js";
import { persistCustomCases, persistPracticeAttempt } from "../core/vaultController.js";
import { checkAndUnlockAchievements } from "../core/achievements.js";
import { startRoleplaySession } from "./roleplayView.js";
import { startICFAssessment } from "./icfAssessmentView.js";

export function renderCaseArena(container) {
  container.innerHTML = `
    <!-- Top Selector Tabs -->
    <div class="arena-mode-switcher" style="display:grid; grid-template-columns: 1fr 1fr; gap:16px; margin-bottom:24px;">
      <button class="btn btn-primary" id="view-cases-catalog-btn" style="justify-content:center; padding:14px;"><i class="fa-solid fa-folder-open"></i> ${state.locale === "en" ? "Browse Case Catalog (Dossier Lobby)" : "瀏覽經典復康個案庫 (Dossier Lobby)"}</button>
      <button class="btn" id="view-case-generator-btn" style="justify-content:center; padding:14px;"><i class="fa-solid fa-wand-magic-sparkles"></i> ${state.locale === "en" ? "AI Case Synthesizer (Bio-Gen Pod)" : "AI 智能個案產生器 (Bio-Gen Pod)"}</button>
    </div>

    <!-- Arena Mount Point -->
    <div id="arena-stage-mount"></div>
  `;

  // Attach button triggers
  const catalogBtn = document.getElementById("view-cases-catalog-btn");
  const generatorBtn = document.getElementById("view-case-generator-btn");
  const stageMount = document.getElementById("arena-stage-mount");

  catalogBtn.addEventListener("click", () => {
    catalogBtn.className = "btn btn-primary";
    generatorBtn.className = "btn";
    renderCaseCatalog(stageMount);
  });

  generatorBtn.addEventListener("click", () => {
    catalogBtn.className = "btn";
    generatorBtn.className = "btn btn-primary";
    renderCaseGenerator(stageMount);
  });

  // Default to catalog
  renderCaseCatalog(stageMount);
}

export function renderCaseCatalog(container) {
  let selectedFilter = "all";
  let searchText = "";
  
  // Advanced filter parameters
  let filterAge = "all";
  let filterMotivation = "all";
  let filterOrigin = "all";

  container.innerHTML = `
    <!-- High-Tech Dossier Lobby Controls -->
    <div class="dossier-search-wrapper" style="display:flex; flex-direction:column; gap:12px;">
      <div class="dossier-search-row" style="display:flex; gap:16px; align-items:center; width:100%; flex-wrap:wrap;">
        <div class="dossier-search-inner" style="flex-grow:1; min-width:280px;">
          <i class="fa-solid fa-magnifying-glass"></i>
          <input type="text" class="dossier-search-input" id="dossier-search-box" placeholder="${state.locale === 'en' ? 'Search case name, job, or condition...' : '搜尋個案姓名、前職或疾病診斷特徵...'}" />
        </div>
        
        <button class="cyber-filters-toggle" id="cyber-filters-toggle-btn">
          <i class="fa-solid fa-sliders"></i> ${state.locale === 'en' ? 'Advanced Filter Console' : '高級基因篩選控制台'} <i class="fa-solid fa-chevron-down" id="filters-chevron-icon" style="transition:transform 0.3s ease;"></i>
        </button>
      </div>

      <!-- Collapsible Advanced Filters Drawer -->
      <div class="cyber-filters-panel" id="cyber-filters-drawer">
        <div class="cyber-filter-row">
          <!-- 1. Age life stage -->
          <div class="cyber-filter-item">
            <label><i class="fa-solid fa-calendar-day" style="color:var(--accent-cyan);"></i> ${state.locale === 'en' ? 'Life Stage' : '生命階段'}</label>
            <select class="cyber-filter-select" id="filter-age-select">
              <option value="all">${state.locale === 'en' ? 'All Ages' : '全部年齡'}</option>
              <option value="youth">${state.locale === 'en' ? 'Youth (20-29 years old)' : '青年待業期 (20-29 歲)'}</option>
              <option value="middle">${state.locale === 'en' ? 'Middle-aged Transition (30-49 years old)' : '中年轉型期 (30-49 歲)'}</option>
              <option value="elderly">${state.locale === 'en' ? 'Senior (50+ years old)' : '高齡致殘期 (50 歲以上)'}</option>
            </select>
          </div>

          <!-- 2. Motivation Level -->
          <div class="cyber-filter-item">
            <label><i class="fa-solid fa-gauge-simple-high" style="color:var(--accent-purple);"></i> ${state.locale === 'en' ? 'Work Motivation' : '就業與內在動機'}</label>
            <select class="cyber-filter-select" id="filter-motivation-select">
              <option value="all">${state.locale === 'en' ? 'All Motivations' : '全部動機'}</option>
              <option value="low">${state.locale === 'en' ? 'Low Motivation (Resistance)' : '極低動機 (抗拒與逃避期)'}</option>
              <option value="medium">${state.locale === 'en' ? 'Medium Motivation (Ambivalence)' : '中等動機 (糾結與矛盾期)'}</option>
              <option value="good">${state.locale === 'en' ? 'Good Motivation (Action)' : '良好動機 (準備與行動期)'}</option>
            </select>
          </div>

          <!-- 3. Case Origin -->
          <div class="cyber-filter-item">
            <label><i class="fa-solid fa-circle-nodes" style="color:var(--accent-amber);"></i> ${state.locale === 'en' ? 'Case Source' : '檔案來源'}</label>
            <select class="cyber-filter-select" id="filter-origin-select">
              <option value="all">${state.locale === 'en' ? 'All Sources' : '全部來源'}</option>
              <option value="prebuilt">${state.locale === 'en' ? 'Official Cases' : '官方經典案例'}</option>
              <option value="custom">${state.locale === 'en' ? 'AI Generated Cases' : 'AI 智能合成案主'}</option>
            </select>
          </div>
        </div>
      </div>
      
      <!-- Primary Category Pills -->
      <div class="dossier-filter-tabs" role="group" aria-label="個案分類篩選" style="margin-top:8px;">
        <div class="dossier-filter-badge active" role="button" tabindex="0" data-activate data-filter="all" style="--accent-color: var(--accent-purple); --accent-rgb: 124, 58, 237">
          <i class="fa-solid fa-box-archive"></i> 全部個案
        </div>
        <div class="dossier-filter-badge" role="button" tabindex="0" data-activate data-filter="risk" style="--accent-color: var(--accent-rose); --accent-rgb: 244, 63, 94">
          <i class="fa-solid fa-shield-heart"></i> 風險披露演練
        </div>
        <div class="dossier-filter-badge" role="button" tabindex="0" data-activate data-filter="physical" style="--accent-color: var(--accent-green); --accent-rgb: 16, 185, 129">
          <i class="fa-solid fa-wheelchair"></i> 肢體偏癱
        </div>
        <div class="dossier-filter-badge" role="button" tabindex="0" data-activate data-filter="brain" style="--accent-color: var(--accent-rose); --accent-rgb: 244, 63, 94">
          <i class="fa-solid fa-brain"></i> 腦部中風
        </div>
        <div class="dossier-filter-badge" role="button" tabindex="0" data-activate data-filter="mental" style="--accent-color: var(--accent-purple); --accent-rgb: 124, 58, 237">
          <i class="fa-solid fa-hand-holding-heart"></i> 精神康復
        </div>
        <div class="dossier-filter-badge" role="button" tabindex="0" data-activate data-filter="asd" style="--accent-color: var(--accent-purple); --accent-rgb: 124, 58, 237">
          <i class="fa-solid fa-child-reaching"></i> 自閉與發展
        </div>
        <div class="dossier-filter-badge" role="button" tabindex="0" data-activate data-filter="chronic" style="--accent-color: var(--accent-amber); --accent-rgb: 245, 158, 11">
          <i class="fa-solid fa-kit-medical"></i> 慢性痛症
        </div>
        <div class="dossier-filter-badge" role="button" tabindex="0" data-activate data-filter="sensory" style="--accent-color: var(--accent-cyan); --accent-rgb: 6, 182, 212">
          <i class="fa-solid fa-ear-deaf"></i> 感官聽障
        </div>
      </div>
    </div>
    
    <!-- Holographic Cards Grid -->
    <div class="dossier-grid" id="dossier-cards-grid" style="margin-top: 24px;"></div>
  `;

  const cardsGrid = document.getElementById("dossier-cards-grid");
  const searchBox = document.getElementById("dossier-search-box");
  const filterBadges = container.querySelectorAll(".dossier-filter-badge");
  const toggleFiltersBtn = document.getElementById("cyber-filters-toggle-btn");
  const filtersDrawer = document.getElementById("cyber-filters-drawer");
  const chevronIcon = document.getElementById("filters-chevron-icon");

  // Advanced filter selectors
  const ageSelect = document.getElementById("filter-age-select");
  const motivationSelect = document.getElementById("filter-motivation-select");
  const originSelect = document.getElementById("filter-origin-select");

  // Toggle advanced filter drawer
  toggleFiltersBtn.addEventListener("click", () => {
    const isOpen = filtersDrawer.classList.toggle("open");
    chevronIcon.style.transform = isOpen ? "rotate(180deg)" : "rotate(0deg)";
  });

  function getFilteredCases() {
    return state.cases.filter(c => {
      // 1. Filter by category badge
      if (selectedFilter !== "all") {
        const cat = (c.category || "").toLowerCase();
        const condition = (c.health_condition || "").toLowerCase();
        
        if (selectedFilter === "physical" && !cat.includes("肢體") && !condition.includes("偏癱") && !condition.includes("肢體")) return false;
        if (selectedFilter === "brain" && !cat.includes("腦部") && !condition.includes("中風") && !condition.includes("腦")) return false;
        if (selectedFilter === "mental" && !cat.includes("精神") && !condition.includes("抑鬱") && !condition.includes("精神")) return false;
        if (selectedFilter === "asd" && !cat.includes("發展") && !cat.includes("自閉") && !condition.includes("自閉") && !condition.includes("asd")) return false;
        if (selectedFilter === "chronic" && !cat.includes("慢性") && !condition.includes("痛") && !condition.includes("慢性")) return false;
        if (selectedFilter === "sensory" && !cat.includes("感官") && !condition.includes("聽力") && !condition.includes("聽障") && !condition.includes("視障") && !condition.includes("視力")) return false;
        if (selectedFilter === "risk" && !getCaseRiskProfile(c)) return false;
      }
      
      // 2. Filter by search text
      if (searchText) {
        const q = searchText.toLowerCase();
        const name = (c.name || "").toLowerCase();
        const prevJob = (c.previous_job || "").toLowerCase();
        const health = (c.health_condition || "").toLowerCase();
        
        if (!name.includes(q) && !prevJob.includes(q) && !health.includes(q)) return false;
      }

      // 3. Filter by Age range
      if (filterAge !== "all") {
        const age = c.age;
        if (filterAge === "youth" && age >= 30) return false;
        if (filterAge === "middle" && (age < 30 || age > 49)) return false;
        if (filterAge === "elderly" && age < 50) return false;
      }

      // 4. Filter by Motivation Stage / Level
      if (filterMotivation !== "all") {
        const mState = (c.emotional_state || "").toLowerCase();
        const flow = JSON.stringify(c.roleplay_flow || []).toLowerCase();
        
        if (filterMotivation === "low") {
          // pre-contemplation / low motivation indicators
          if (!mState.includes("極低") && !mState.includes("抗拒") && !mState.includes("融合") && !flow.includes("極低")) return false;
        } else if (filterMotivation === "medium") {
          // contemplation / mixed anxiety
          if (!mState.includes("中等") && !mState.includes("矛盾") && !mState.includes("糾結") && !flow.includes("矛盾")) return false;
        } else if (filterMotivation === "good") {
          // preparation or high motivation
          if (!mState.includes("良好") && !mState.includes("行動") && !flow.includes("行動")) return false;
        }
      }

      // 5. Filter by Origin
      if (filterOrigin !== "all") {
        const isPrebuilt = BUILTIN_CASE_IDS.has(c.id);
        if (filterOrigin === "prebuilt" && !isPrebuilt) return false;
        if (filterOrigin === "custom" && isPrebuilt) return false;
      }
      
      return true;
    });
  }

  function getCaseThemeClass(c) {
    const cat = (c.category || "").toLowerCase();
    const condition = (c.health_condition || "").toLowerCase();
    if (cat.includes("腦部") || condition.includes("中風") || condition.includes("腦")) return "dossier-neon-rose";
    if (cat.includes("發展") || cat.includes("自閉") || condition.includes("自閉") || condition.includes("asd")) return "dossier-neon-purple";
    if (cat.includes("慢性") || condition.includes("痛") || condition.includes("慢性")) return "dossier-neon-amber";
    if (cat.includes("感官") || condition.includes("聽力") || condition.includes("聽障") || condition.includes("視力") || condition.includes("視障")) return "dossier-neon-cyan";
    if (cat.includes("肢體") || condition.includes("肢體") || condition.includes("偏癱")) return "dossier-neon-green";
    return "dossier-neon-green";
  }

  function renderFilteredCards() {
    const filtered = getFilteredCases();
    if (filtered.length === 0) {
      cardsGrid.innerHTML = `
        <div class="glass-card" style="grid-column: 1 / -1; text-align: center; padding: 48px; border: 1px dashed var(--card-border);">
          <i class="fa-solid fa-folder-open" style="font-size: 3rem; color: var(--text-muted); margin-bottom: 12px; opacity: 0.5;"></i>
          <h4 style="color: var(--text-bright); font-weight: 700; margin-bottom: 6px;">未尋找到匹配個案檔案</h4>
          <p style="color: var(--text-muted); font-size: 0.85rem;">建議縮短關鍵字，或使用頂部「AI 智能個案產生器」即時合成新個案！</p>
        </div>
      `;
      return;
    }

    cardsGrid.innerHTML = filtered.map(c => {
      const themeClass = getCaseThemeClass(c);
      const isCustom = !BUILTIN_CASE_IDS.has(c.id);
      const riskProfile = getCaseRiskProfile(c);
      
      return `
        <div class="dossier-card ${themeClass}" style="transform-style: preserve-3d;">
          ${isCustom ? `<div class="dossier-tag-custom"><i class="fa-solid fa-sparkles"></i> AI 基因合成</div>` : ""}
          <div style="transform-style: preserve-3d;">
            <div class="dossier-header" style="transform-style: preserve-3d;">
              <div class="dossier-avatar-container">${escHtml(c.avatar || "👤")}</div>
              <span class="dossier-badge-glow">${escHtml(c.age)}歲 / ${escHtml(c.gender)}</span>
            </div>
            ${riskProfile ? `<div style="margin:6px 0 4px 0;"><span class="risk-disclosure-badge"><i class="fa-solid fa-triangle-exclamation"></i> 含風險披露演練：${escHtml(riskProfile.label)}</span></div>` : ""}
            
            <h3 class="dossier-title">${escHtml(c.name)}</h3>
            <p class="dossier-diag"><i class="fa-solid fa-dna"></i> 診斷：${escHtml(c.health_condition)}</p>
            
            <table class="dossier-tech-table" style="transform-style: preserve-3d;">
              <tr style="transform-style: preserve-3d;">
                <td class="label-cell">過往前職</td>
                <td class="val-cell">${escHtml(c.previous_job || "無資料")}</td>
              </tr>
              <tr style="transform-style: preserve-3d;">
                <td class="label-cell">家庭福利</td>
                <td class="val-cell">${escHtml(c.family || "無資料")}</td>
              </tr>
              <tr style="transform-style: preserve-3d;">
                <td class="label-cell">心理特徵</td>
                <td class="val-cell" style="text-overflow: ellipsis; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; max-height: 40px; line-height: 1.3;">
                  ${escHtml(c.emotional_state || "無資料")}
                </td>
              </tr>
            </table>
          </div>

          <div class="dossier-card-actions" style="display:grid; grid-template-columns: 1.1fr 0.9fr; gap:10px; margin-top:8px; transform-style: preserve-3d;">
            <button class="btn btn-primary start-roleplay-trigger" data-case="${c.id}" style="padding: 10px 4px; justify-content: center; font-size: 0.8rem;">
              <i class="fa-solid fa-comments"></i> 語音對話模擬
            </button>
            <button class="btn start-icf-trigger" data-case="${c.id}" style="padding: 10px 4px; justify-content: center; font-size: 0.8rem;">
              <i class="fa-solid fa-chart-simple"></i> ICF 全人分析
            </button>
          </div>
          <button class="btn btn-share-case" data-case="${c.id}" style="width:100%; justify-content:center; font-size:0.75rem; padding:6px 0; margin-top:8px; border:1px dashed rgba(255,255,255,0.06); background:transparent; color:var(--text-muted);">
            <i class="fa-solid fa-share-nodes"></i> 複製分享基因碼
          </button>
        </div>
      `;
    }).join("");

    // Initialize 3D Mouse Card Tilt animation
    const isDesktop = window.innerWidth > 768;
    const cards = cardsGrid.querySelectorAll(".dossier-card");
    
    cards.forEach(card => {
      if (isDesktop) {
        card.addEventListener("mousemove", (e) => {
          const rect = card.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          const xc = rect.width / 2;
          const yc = rect.height / 2;
          const dx = x - xc;
          const dy = y - yc;
          
          // Calculate rotation degrees relative to dimensions
          const rotateX = -(dy / yc) * 7; // max 7 deg rotation
          const rotateY = (dx / xc) * 7; // max 7 deg rotation
          
          card.style.transform = `perspective(1200px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale3d(1.025, 1.025, 1.025)`;
        });
        
        card.addEventListener("mouseleave", () => {
          card.style.transform = "perspective(1200px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)";
        });
      } else {
        // Mobile fallback touch response
        card.addEventListener("touchstart", () => {
          card.classList.add("mobile-touch-hover");
        }, { passive: true });
        
        card.addEventListener("touchend", () => {
          setTimeout(() => card.classList.remove("mobile-touch-hover"), 250);
        }, { passive: true });
      }
    });

    // Attach dynamic card triggers
    cardsGrid.querySelectorAll(".start-roleplay-trigger").forEach(btn => {
      btn.addEventListener("click", () => {
        const caseId = btn.getAttribute("data-case");
        const matched = state.cases.find(c => c.id === caseId);
        if (matched) startRoleplaySession(matched);
      });
    });

    cardsGrid.querySelectorAll(".start-icf-trigger").forEach(btn => {
      btn.addEventListener("click", () => {
        const caseId = btn.getAttribute("data-case");
        const matched = state.cases.find(c => c.id === caseId);
        if (matched) startICFAssessment(matched);
      });
    });

    cardsGrid.querySelectorAll(".btn-share-case").forEach(btn => {
      btn.addEventListener("click", () => {
        const caseId = btn.getAttribute("data-case");
        const matched = state.cases.find(c => c.id === caseId);
        if (matched) {
          const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(matched))));
          navigator.clipboard.writeText(encoded)
            .then(() => alert("✅ 複製個案基因碼成功！可以分享此代碼供其他同工導入。"))
            .catch(() => alert("📋 複製失敗，請手動複製控制台輸出：" + encoded));
        }
      });
    });
  }

  // Bind Search events
  searchBox.addEventListener("input", (e) => {
    searchText = e.target.value;
    renderFilteredCards();
  });

  // Bind advanced filter events
  ageSelect.addEventListener("change", (e) => {
    filterAge = e.target.value;
    renderFilteredCards();
  });

  motivationSelect.addEventListener("change", (e) => {
    filterMotivation = e.target.value;
    renderFilteredCards();
  });

  originSelect.addEventListener("change", (e) => {
    filterOrigin = e.target.value;
    renderFilteredCards();
  });

  // Bind Filter tabs events
  filterBadges.forEach(badge => {
    badge.addEventListener("click", () => {
      filterBadges.forEach(b => b.classList.remove("active"));
      badge.classList.add("active");
      selectedFilter = badge.getAttribute("data-filter");
      renderFilteredCards();
    });
  });

  // Initial Render
  renderFilteredCards();
}

// Futuristic character scrambling decrypter typewriter animation
export function runDecryptionAnimation(elementId, finalStr, delayMs = 12) {
  const el = document.getElementById(elementId);
  if (!el) return Promise.resolve();
  if (prefersReducedMotion()) {
    el.textContent = finalStr;
    return Promise.resolve();
  }
  
  const chars = "XYZ019864275$%&#@§*+=?[]{}<>";
  const len = finalStr.length;
  el.innerHTML = "";
  
  const spans = [];
  for (let i = 0; i < len; i++) {
    const s = document.createElement("span");
    s.className = "decrypted-char decrypting-active";
    s.textContent = chars[Math.floor(Math.random() * chars.length)];
    el.appendChild(s);
    spans.push(s);
  }
  
  const cursor = document.createElement("span");
  cursor.className = "decryption-cursor";
  el.appendChild(cursor);

  return new Promise((resolve) => {
    let index = 0;
    
    function decryptNextChar() {
      if (index >= len) {
        if (cursor.parentNode) cursor.remove();
        resolve();
        return;
      }
      
      spans[index].textContent = finalStr[index];
      spans[index].classList.remove("decrypting-active");
      
      for (let j = index + 1; j < len; j++) {
        if (Math.random() > 0.45) {
          spans[j].textContent = chars[Math.floor(Math.random() * chars.length)];
        }
      }
      
      index++;
      setTimeout(decryptNextChar, delayMs);
    }
    
    decryptNextChar();
  });
}

export function renderCaseGenerator(container) {
  container.innerHTML = `
    <div class="synthesis-pod-layout">
      
      <!-- Left Column: Gene Configuration Dials -->
      <div class="synthesis-column">
        <div class="glass-card" style="padding: 24px; position:relative; overflow:hidden;">
          <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--card-border); padding-bottom:10px; margin-bottom:16px;">
            <h3 style="font-size:1.15rem; font-weight:800; color:var(--text-bright); margin:0;">
              <i class="fa-solid fa-microchip" style="color:var(--accent-purple); margin-right:6px;"></i> 自定義個案合成基因艙 (Bio-Gen Pod)
            </h3>
            <span class="lcd-digital-badge" style="font-size:0.7rem;">POD.v2.5</span>
          </div>
          
          <p style="font-size:0.82rem; color:var(--text-muted); line-height:1.4; margin-bottom:20px;">
            配置底層核心參數，結合 Google Gemini 智慧引擎，在數秒內模擬注入地道香港社會變量，合成包含全套 ICF 分類及港式抗拒對白之就業個案。
          </p>

          <!-- Import external gene code -->
          <div style="background:var(--nested-bg-faint); border:1px dashed var(--card-border); border-radius:10px; padding:12px; margin-bottom:20px;">
            <label style="font-size:0.7rem; font-weight:800; color:var(--text-muted); text-transform:uppercase; display:block; margin-bottom:6px;"><i class="fa-solid fa-file-import"></i> 導入同工分享的基因碼</label>
            <div style="display:flex; gap:8px;">
              <input type="text" id="synthesis-import-code" placeholder="貼上複製的基因防偽碼..." style="flex-grow:1; background:var(--nested-bg-dark); border:1px solid var(--card-border); border-radius:6px; padding:6px 10px; font-size:0.78rem; color:var(--text-bright); outline:none;" />
              <button class="btn btn-cyan" id="synthesis-import-btn" style="padding:6px 12px; font-size:0.75rem; white-space:nowrap;"><i class="fa-solid fa-arrow-down-left-from-top"></i> 導入寫入</button>
            </div>
          </div>

          <form id="case-gen-form" class="synthesis-form" style="gap:18px;">
            
            <!-- 1. Disability Category Gene Slots -->
            <div class="synthesis-group">
              <label><i class="fa-solid fa-dna"></i> 1. 疾病與障礙基因插槽 (Disability Chip)</label>
              
              <div class="gene-slots-grid" role="radiogroup" aria-label="傷殘與疾病類別選擇">
                <div class="gene-slot-card active" role="radio" aria-checked="true" tabindex="0" data-activate data-value="肢體傷殘 (如肢體偏癱或脊髓損傷)">
                  <i class="fa-solid fa-wheelchair"></i>
                  <div>
                    <div class="gene-slot-title">肢體傷殘</div>
                    <div class="gene-slot-subtitle">肢體偏癱或結構受損</div>
                  </div>
                </div>

                <div class="gene-slot-card" role="radio" aria-checked="false" tabindex="0" data-activate data-value="腦部損傷康復 (如中風、創傷性腦受損)">
                  <i class="fa-solid fa-brain"></i>
                  <div>
                    <div class="gene-slot-title">中風腦損</div>
                    <div class="gene-slot-subtitle">缺血性中風/認知受損</div>
                  </div>
                </div>

                <div class="gene-slot-card" role="radio" aria-checked="false" tabindex="0" data-activate data-value="精神康復 (如重度抑鬱、精神分裂康復者)">
                  <i class="fa-solid fa-hand-holding-heart"></i>
                  <div>
                    <div class="gene-slot-title">精神康復</div>
                    <div class="gene-slot-subtitle">情緒障礙/精神症適應</div>
                  </div>
                </div>

                <div class="gene-slot-card" role="radio" aria-checked="false" tabindex="0" data-activate data-value="神經發展障礙 (如自閉症 ASD、過動症 ADHD)">
                  <i class="fa-solid fa-child-reaching"></i>
                  <div>
                    <div class="gene-slot-title">自閉譜系</div>
                    <div class="gene-slot-subtitle">ASD社交障礙青年</div>
                  </div>
                </div>

                <div class="gene-slot-card" role="radio" aria-checked="false" tabindex="0" data-activate data-value="慢性疾病 (如慢性疼痛、糖尿病或心臟病)">
                  <i class="fa-solid fa-kit-medical"></i>
                  <div>
                    <div class="gene-slot-title">慢性疾病</div>
                    <div class="gene-slot-subtitle">纖維肌痛症/慢性痛症</div>
                  </div>
                </div>

                <div class="gene-slot-card" role="radio" aria-checked="false" tabindex="0" data-activate data-value="感官障礙 (如聽力損失、視力受損)">
                  <i class="fa-solid fa-ear-deaf"></i>
                  <div>
                    <div class="gene-slot-title">感官障礙</div>
                    <div class="gene-slot-subtitle">聽覺障礙/助聽器適應</div>
                  </div>
                </div>
              </div>
            </div>

            <!-- 2. Age group custom Neon Slider -->
            <div class="synthesis-group">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <label><i class="fa-solid fa-calendar-days"></i> 2. 案主生命階段參數 (Age Stage)</label>
                <span class="lcd-digital-badge" id="lcd-age-text">青年待業期 (20-29 歲)</span>
              </div>
              <input type="range" class="cyber-slider" id="gen-age-slider" min="1" max="3" value="1" />
            </div>

            <!-- 3. Motivation custom Neon Slider -->
            <div class="synthesis-group">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <label><i class="fa-solid fa-shield-halved"></i> 3. 心理逃避與動機強度 (ACT Motivation)</label>
                <span class="lcd-digital-badge" id="lcd-motivation-text">極低動機 (抗拒與嚴重逃避期)</span>
              </div>
              <input type="range" class="cyber-slider" id="gen-motivation-slider" min="1" max="3" value="1" />
            </div>

            <!-- 4. Motivation Stage custom Neon Slider -->
            <div class="synthesis-group">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <label><i class="fa-solid fa-gauge-simple-high"></i> 4. 改變動機階段分期 (MI Stage)</label>
                <span class="lcd-digital-badge" id="lcd-stage-text">意圖準備前階段 (拒絕就業)</span>
              </div>
              <input type="range" class="cyber-slider" id="gen-stage-slider" min="1" max="3" value="1" />
            </div>

            <div id="gen-error" style="display:none; color:var(--accent-rose); font-size:0.82rem; font-weight:600; background:rgba(244,63,94,0.06); padding:10px; border-radius:8px; border-left:3px solid var(--accent-rose); margin-top:8px;"></div>

            <button type="submit" class="synthesis-btn-run" style="width:100%;">
              <i class="fa-solid fa-wand-magic-sparkles"></i> 啟動生命特徵合成艙 (Begin Synthesis)
            </button>
          </form>
        </div>
      </div>

      <!-- Right Column: Holographic Preview Screen & Output Terminal -->
      <div class="synthesis-column">
        <div class="hologram-preview-screen" id="synthesis-preview-bay">
          <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid rgba(6, 182, 212, 0.15); padding-bottom:8px;">
            <span style="font-size:0.75rem; font-weight:800; color:var(--accent-cyan); letter-spacing:0.5px;">
              <i class="fa-solid fa-circle-dot fa-fade" style="color:var(--accent-cyan)"></i> 數據合成全息艙
            </span>
            <span class="lcd-digital-badge" id="preview-status-lcd">SYS.STANDBY</span>
          </div>

          <!-- Rotating DNA helix vector graphic -->
          <div style="flex-grow:1; display:flex; align-items:center; justify-content:center; padding:12px; min-height:180px;">
            <svg class="dna-helix-svg" width="90" height="180" viewBox="0 0 100 200">
              <g fill="none" stroke-width="2.5">
                <!-- Strand A (Cyan) -->
                <path class="dna-strand" d="M25,10 C50,40 50,60 25,90 C0,120 0,140 25,170 C50,200 50,220 25,250" stroke="var(--accent-cyan)" />
                <!-- Strand B (Purple) -->
                <path class="dna-strand" d="M75,10 C50,40 50,60 75,90 C100,120 100,140 75,170 C50,200 50,220 75,250" stroke="var(--accent-purple)" style="animation-delay: -1s;" />
                <!-- Connectors -->
                <line x1="25" y1="20" x2="75" y2="20" stroke="var(--illustration-line)" stroke-dasharray="2 2" />
                <line x1="37" y1="50" x2="63" y2="50" stroke="var(--illustration-line)" stroke-dasharray="2 2" />
                <line x1="75" y1="90" x2="25" y2="90" stroke="var(--illustration-line)" stroke-dasharray="2 2" />
                <line x1="63" y1="130" x2="37" y2="130" stroke="var(--illustration-line)" stroke-dasharray="2 2" />
                <line x1="25" y1="170" x2="75" y2="170" stroke="var(--illustration-line)" stroke-dasharray="2 2" />
              </g>
              <circle cx="25" cy="10" r="3.5" fill="var(--accent-cyan)" />
              <circle cx="75" cy="10" r="3.5" fill="var(--accent-purple)" />
              <circle cx="37" cy="50" r="3.5" fill="var(--accent-cyan)" />
              <circle cx="63" cy="50" r="3.5" fill="var(--accent-purple)" />
              <circle cx="75" cy="90" r="3.5" fill="var(--accent-cyan)" />
              <circle cx="25" cy="90" r="3.5" fill="var(--accent-purple)" />
            </svg>
          </div>

          <!-- Futuristic Log console stream -->
          <div class="hud-log-stream" id="hud-log-stream" style="overflow-y:auto;">
            <p><i class="fa-solid fa-terminal" style="color:var(--accent-cyan);"></i> 生命特徵合成艙載入完畢。系統就緒。</p>
            <p style="color:var(--text-muted);"><i class="fa-solid fa-angle-right"></i> 請點擊左側「啟動生命特徵合成艙」以注入神經參數。</p>
          </div>
        </div>
      </div>

    </div>
  `;

  const form = document.getElementById("case-gen-form");
  const previewBay = document.getElementById("synthesis-preview-bay");
  const logStream = document.getElementById("hud-log-stream");
  const statusLcd = document.getElementById("preview-status-lcd");

  // Neon range slider inputs and LCD labels
  const ageSlider = document.getElementById("gen-age-slider");
  const ageLcd = document.getElementById("lcd-age-text");
  const ageLabels = {
    1: "青年待業期 (20-29 歲)",
    2: "中年轉型期 (30-49 歲)",
    3: "高齡致殘期 (50-62 歲)"
  };
  ageSlider.addEventListener("input", (e) => {
    ageLcd.textContent = ageLabels[e.target.value];
  });

  const motSlider = document.getElementById("gen-motivation-slider");
  const motLcd = document.getElementById("lcd-motivation-text");
  const motLabels = {
    1: "極低動機 (抗拒與嚴重逃避期)",
    2: "中等動機 (糾結與矛盾想求變)",
    3: "良好動機 (準備求職與接受訓練)"
  };
  motSlider.addEventListener("input", (e) => {
    motLcd.textContent = motLabels[e.target.value];
  });

  const stageSlider = document.getElementById("gen-stage-slider");
  const stageLcd = document.getElementById("lcd-stage-text");
  const stageLabels = {
    1: "意圖準備前階段 (拒絕考慮就業)",
    2: "意圖階段 (想改變但重度焦慮)",
    3: "準備與行動階段 (已面試或培訓)"
  };
  stageSlider.addEventListener("input", (e) => {
    stageLcd.textContent = stageLabels[e.target.value];
  });

  // Disability hex gene slots click toggling
  const geneChips = container.querySelectorAll(".gene-slot-card");
  let selectedDisability = "肢體傷殘 (如肢體偏癱或脊髓損傷)";
  
  geneChips.forEach(chip => {
    chip.addEventListener("click", () => {
      geneChips.forEach(c => c.classList.remove("active"));
      chip.classList.add("active");
      selectedDisability = chip.getAttribute("data-value");
      
      const briefName = chip.querySelector(".gene-slot-title").textContent;
      addLog(`🧬 切換主板診斷晶片：<b>${briefName}</b>`);
    });
  });

  function addLog(text) {
    const p = document.createElement("p");
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    p.innerHTML = `<span style="color:var(--text-muted)">[${timeStr}]</span> ${text}`;
    logStream.appendChild(p);
    logStream.scrollTop = logStream.scrollHeight;
  }

  // Bind case import logic
  document.getElementById("synthesis-import-btn").addEventListener("click", async () => {
    const code = document.getElementById("synthesis-import-code").value.trim();
    if (!code) {
      alert("請先貼上有效的個案基因碼！");
      return;
    }
    try {
      const raw = JSON.parse(decodeURIComponent(escape(atob(code))));
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new Error("個案數據格式不正確！");
      }
      if (!raw.id || !raw.name || !raw.health_condition) {
        throw new Error("個案數據格式不完整！");
      }

      // Milestone 9：以**白名單重建**個案物件，而不是原樣採用解碼結果。
      // 舊版只檢查三個欄位存在，其餘任意欄位（含 __proto__、onclick、腳本片段）
      // 直接進入 state.cases 並由 persistCustomCases() 永久寫入保險箱。
      // 這是縱深防禦的第一層：白名單擋未知欄位，escHtml() 擋已知欄位裡的惡意內容。
      const decodedData = sanitizeImportedCase(raw);
      decodedData.id = `imported_${Date.now()}`;
      state.cases.unshift(decodedData);
      
      // ADR-0005：寫入 IndexedDB 保險箱（自定義個案判定改用 BUILTIN_CASE_IDS，
      // 舊版硬編碼 case_01~04 會把三個較新的內建個案誤存為自定義個案並造成重複顯示）。
      await persistCustomCases();
      await persistPracticeAttempt({ kind: "case_created", itemId: decodedData.id, correct: true, score: 1, maxScore: 1 });
      
      checkAndUnlockAchievements("case_creator");
      // 據實告知白名單丟棄了什麼。只數頂層欄位不夠 —— 劇本回合被丟時
      // roleplay_flow 仍以空陣列存在，同工會以為個案完整匯入，
      // 直到離線點進去才發現「此個案未附示範劇本」。
      const notes = [];
      const droppedFields = Object.keys(raw).filter(k => !(k in decodedData));
      if (droppedFields.length > 0) {
        notes.push(`${droppedFields.length} 個未知欄位未被採用（僅匯入本平台已知的個案欄位）。`);
      }
      const rawFlowCount = Array.isArray(raw.roleplay_flow) ? raw.roleplay_flow.length : 0;
      const keptFlowCount = (decodedData.roleplay_flow || []).length;
      if (rawFlowCount > keptFlowCount) {
        notes.push(
          `示範劇本有 ${rawFlowCount - keptFlowCount} 個回合格式不完整（需同時具備案主回應與督導提示），已略過；` +
          (keptFlowCount > 0
            ? `保留 ${keptFlowCount} 個回合。`
            : `此個案因此在離線模式下無法對話，需要 API 金鑰。`)
        );
      }
      alert(`🎉 成功導入個案：${decodedData.name} (${decodedData.health_condition})！已存入大廳。`
        + (notes.length > 0 ? `\n\n⚠️ ${notes.join("\n")}` : ""));
      
      const catalogBtn = document.getElementById("view-cases-catalog-btn");
      if (catalogBtn) catalogBtn.click();
    } catch (err) {
      alert(`導入個案失敗！請檢查金鑰碼是否完整。錯誤訊息：${err.message}`);
    }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    
    // Read from custom sliders and gene slots
    const disabilityType = selectedDisability;
    const ageGroup = ageLabels[ageSlider.value];
    const motivationLevel = motLabels[motSlider.value];
    const motivationStage = stageLabels[stageSlider.value];

    const errorDiv = document.getElementById("gen-error");

    if (!state.apiKey) {
      errorDiv.style.display = "block";
      errorDiv.textContent = "請先在「系統設定」中輸入您的 Gemini API 金鑰 (API Key)，才能開啟自定義 AI 個案生成功能。離線版僅支持內建的經典個案庫。";
      return;
    }

    // High tech Loading scanline dashboard replace
    statusLcd.textContent = "GEN.SYNTHESIZING";
    previewBay.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid rgba(6, 182, 212, 0.15); padding-bottom:8px;">
        <span style="font-size:0.75rem; font-weight:800; color:var(--accent-cyan); letter-spacing:0.5px;">
          <i class="fa-solid fa-circle-dot fa-fade" style="color:var(--accent-cyan)"></i> 數據合成全息艙
        </span>
        <span class="lcd-digital-badge" style="color:var(--accent-rose); border-color:rgba(244,63,94,0.3); background:rgba(244,63,94,0.05);">GEN.SCANNING</span>
      </div>

      <div class="synthesis-loading-hud" style="padding: 20px 0; gap: 20px;">
        <div class="loader-scanning-portal" style="width:100px; height:100px;">
          <div class="portal-outer-ring"></div>
          <div class="portal-inner-ring"></div>
          <div class="portal-scanner-dot"></div>
          <i class="fa-solid fa-dna portal-core-icon" style="font-size:1.6rem;"></i>
        </div>
        
        <div class="hud-progress-container">
          <div class="hud-progress-title" id="hud-progress-title" style="font-size:0.95rem;">正在初始化神經電路拓撲...</div>
          <div class="hud-progress-percentage" id="hud-percentage" style="font-size:1.4rem;">0%</div>
          <div class="hud-bar-wrapper" style="width:90%;">
            <div class="hud-bar-fill" id="hud-bar-fill" style="width: 0%; height:100%; background:linear-gradient(90deg, var(--accent-purple), var(--accent-cyan));"></div>
          </div>
        </div>
        
        <div class="hud-log-stream" id="hud-log-stream" style="flex-grow:1; width:100%;">
          <p><i class="fa-solid fa-terminal" style="color:var(--accent-cyan);"></i> Handshaking with Google Gemini API core...</p>
        </div>
      </div>
    `;

    const barFill = document.getElementById("hud-bar-fill");
    const percentageText = document.getElementById("hud-percentage");
    const progressTitle = document.getElementById("hud-progress-title");
    const newLogStream = document.getElementById("hud-log-stream");

    function addInnerLog(text) {
      const p = document.createElement("p");
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
      p.innerHTML = `<span style="color:var(--text-muted)">[${timeStr}]</span> ${text}`;
      newLogStream.appendChild(p);
      newLogStream.scrollTop = newLogStream.scrollHeight;
    }

    const options = { disabilityType, ageGroup, motivationLevel, motivationStage };
    let geminiPromise = generateCustomCase(state.apiKey, state.selectedModel, options);
    let geminiResult = null;
    let geminiError = null;

    geminiPromise.then(res => {
      geminiResult = res;
    }).catch(err => {
      geminiError = err;
    });

    let progress = 0;
    const steps = [
      { p: 12, log: `🧬 解構參數晶片：<b>${disabilityType.split(' ')[0]}</b>`, title: "初始化個案基本參數..." },
      { p: 28, log: `🧠 注入年齡參數與心理防禦係數...`, title: "載入心理防衛指標..." },
      { p: 48, log: `🌐 合成地道香港社會關係網與環境福利...`, title: "編排香港本土環境因素..." },
      { p: 68, log: `📊 計算全套 ICF 全人評估六維矩陣...`, title: "生成 ICF 生物心理社會矩陣..." },
      { p: 85, log: `💬 轉譯地道廣東話抗拒心理對話串流...`, title: "編寫港式對白與口訣..." },
      { p: 95, log: `⚙️ API 對話通道與 UI 渲染線程對接...`, title: "建立就業對話系統通道..." },
      { p: 99, log: `⏳ 等待 Gemini 智慧核准基因確認訊號...`, title: "等待 API 最終響應..." }
    ];

    let currentStepIdx = 0;
    
    if (state.generatorIntervalId) {
      clearInterval(state.generatorIntervalId);
      state.generatorIntervalId = null;
    }

    const timer = setInterval(() => {
      if (!previewBay.isConnected) {
        clearInterval(timer);
        if (state.generatorIntervalId === timer) state.generatorIntervalId = null;
        return;
      }
      if (geminiError) {
        clearInterval(timer);
        if (state.generatorIntervalId === timer) state.generatorIntervalId = null;
        renderError(geminiError.message);
        return;
      }

      if (progress < 99) {
        progress += 1;
        barFill.style.width = `${progress}%`;
        percentageText.textContent = `${progress}%`;
        
        if (currentStepIdx < steps.length && progress >= steps[currentStepIdx].p) {
          const step = steps[currentStepIdx];
          progressTitle.textContent = step.title;
          addInnerLog(step.log);
          currentStepIdx++;
        }
      } else {
        if (geminiResult) {
          clearInterval(timer);
          if (state.generatorIntervalId === timer) state.generatorIntervalId = null;
          progress = 100;
          barFill.style.width = `100%`;
          percentageText.textContent = `100%`;
          progressTitle.textContent = "個案基因特徵合成成功！";
          addInnerLog(`⚡ 合成成功！基因序列已完全就緒。`);
          
          setTimeout(async () => {
            if (!previewBay.isConnected) return;
            geminiResult.category = disabilityType;
            
            // Preview container with Matrix scrambling decryption effects
            previewBay.innerHTML = `
              <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid rgba(6, 182, 212, 0.15); padding-bottom:8px; margin-bottom:12px;">
                <span style="font-size:0.75rem; font-weight:800; color:var(--accent-green); letter-spacing:0.5px;">
                  <i class="fa-solid fa-circle-check" style="color:var(--accent-green)"></i> 合成核准防偽預覽 (Gen Preview)
                </span>
                <span class="lcd-digital-badge" style="color:var(--accent-green); border-color:rgba(16,185,129,0.3); background:rgba(16,185,129,0.05);">GEN.APPROVED</span>
              </div>

              <!-- Premium custom card visual layout preview -->
              <div class="gen-preview-badge" style="flex-grow:1; display:flex; flex-direction:column; justify-content:space-between; padding:12px 16px; margin:0; background:var(--nested-bg-darkest);">
                <div>
                  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <span style="font-size:1.8rem; background:rgba(6,182,212,0.1); border:1px solid rgba(6,182,212,0.2); width:40px; height:40px; border-radius:8px; display:inline-flex; align-items:center; justify-content:center;">
                      ${escHtml(geminiResult.avatar || "👤")}
                    </span>
                    <span class="lcd-digital-badge" id="decrypted-age" style="font-size:0.72rem; padding:1px 6px;">[解碼中]</span>
                  </div>

                  <h4 style="font-size:1.15rem; font-weight:900; color:var(--text-bright); margin:0 0 6px 0;" id="decrypted-name">[解碼中]</h4>
                  <p style="font-size:0.78rem; color:var(--accent-cyan); margin:0 0 10px 0; line-height:1.3;" id="decrypted-diag">[解碼中]</p>
                  
                  <div style="border-top:1px dashed rgba(255,255,255,0.08); padding-top:8px; font-size:0.75rem; line-height:1.4; color:var(--text-main); font-style:italic;" id="decrypted-quote">
                    [解碼中]
                  </div>
                </div>

                <div style="display:grid; grid-template-columns: 1.15fr 0.85fr; gap:10px; margin-top:14px;">
                  <button class="btn btn-primary" id="btn-write-to-lobby" style="font-size:0.78rem; padding:8px 0; justify-content:center; display:none;"><i class="fa-solid fa-clipboard-check"></i> 寫入大廳</button>
                  <button class="btn btn-share-case" id="btn-gen-preview-enter" style="font-size:0.78rem; padding:8px 0; justify-content:center; display:none; background:transparent; border-color:rgba(255,255,255,0.15);"><i class="fa-solid fa-comments"></i> 進入輔導</button>
                </div>
              </div>
            `;

            // Run decrypting typewriter scrambling effects on newly created data
            await runDecryptionAnimation("decrypted-name", geminiResult.name);
            await runDecryptionAnimation("decrypted-age", `${geminiResult.age}歲 / ${geminiResult.gender}`);
            await runDecryptionAnimation("decrypted-diag", `🧬 診斷：${geminiResult.health_condition}`);
            await runDecryptionAnimation("decrypted-quote", `🗣️ 地道抗拒對白：\n"${geminiResult.initial_dialogue}"`);

            // Reveal action buttons
            const writeBtn = document.getElementById("btn-write-to-lobby");
            const enterBtn = document.getElementById("btn-gen-preview-enter");
            
            writeBtn.style.display = "inline-flex";
            enterBtn.style.display = "inline-flex";

            // Trigger click particles burst
            writeBtn.addEventListener("click", async (e) => {
              const rect = e.target.getBoundingClientRect();
              triggerConfetti(rect.left + 40, rect.top + window.scrollY);

              if (!state.cases.some(c => c.id === geminiResult.id)) {
                state.cases.unshift(geminiResult);
              }
              await persistCustomCases(); // ADR-0005
              await persistPracticeAttempt({ kind: "case_created", itemId: geminiResult.id, correct: true, score: 1, maxScore: 1 });
              checkAndUnlockAchievements("case_creator");

              alert(`🎉 個案「${geminiResult.name}」已順利寫入大廳首位！`);
              
              // Redirect
              const catalogBtn = document.getElementById("view-cases-catalog-btn");
              if (catalogBtn) catalogBtn.click();
            });

            enterBtn.addEventListener("click", async (e) => {
              const rect = e.target.getBoundingClientRect();
              triggerConfetti(rect.left + 40, rect.top + window.scrollY);

              if (!state.cases.some(c => c.id === geminiResult.id)) {
                state.cases.unshift(geminiResult);
              }
              await persistCustomCases(); // ADR-0005
              await persistPracticeAttempt({ kind: "case_created", itemId: geminiResult.id, correct: true, score: 1, maxScore: 1 });
              checkAndUnlockAchievements("case_creator");
              
              // Direct roleplay enter
              startRoleplaySession(geminiResult);
            });

          }, 800);
        }
      }
    }, 75);
    state.generatorIntervalId = timer;

    function renderError(errMsg) {
      statusLcd.textContent = "GEN.ERROR";
      previewBay.innerHTML = `
        <h3 style="color:var(--accent-rose); font-size:1.15rem; font-weight:800; border-bottom:1px solid rgba(244,63,94,0.15); padding-bottom:8px;"><i class="fa-solid fa-triangle-exclamation"></i> 個案合成失敗</h3>
        <p style="color:var(--text-muted); font-size:0.8rem; margin:10px 0;">生命艙出現系統性拒絕或 API 連線中斷：</p>
        <div style="background:rgba(244,63,94,0.06); padding:12px; border-radius:10px; border-left:4px solid var(--accent-rose); color:var(--text-bright); font-family:monospace; font-size:0.78rem; margin-bottom:20px; white-space:pre-wrap; max-height:160px; overflow-y:auto; line-height:1.4;">${escHtml(errMsg)}</div>
        <button class="btn btn-primary" id="btn-synthesis-retry" style="width:100%; justify-content:center;"><i class="fa-solid fa-rotate-left"></i> 重新進入生命艙</button>
      `;
      
      document.getElementById("btn-synthesis-retry").addEventListener("click", () => {
        renderCaseGenerator(container);
      });
    }
  });
}

/* ==========================================================================
   View 4: LIVE 廣東話模擬輔導室 (Roleplay Simulator)
   ========================================================================== */
/**
 * M6：無金鑰且個案沒有預設劇本時，取代面談室的說明狀態。
 * 這是常態情況而非錯誤，因此以正式的介面狀態呈現，不用 alert。
 */
