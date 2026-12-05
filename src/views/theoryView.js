// RehabCounselor AI - ACT, MI & ICF Theory Learning Hub
import { MOCK_THEORY_DATA } from "../data/mockData.js";
import { escHtml } from "../utils/sanitize.js";
import { state, saveTheoryProgress } from "../core/state.js";
import { AudioSynth, triggerConfetti } from "../core/audioSynth.js";
import { bindRovingNavigation, updateZoneAccessibleName } from "../core/a11y.js";
import { miDrillMaxScore, computePracticeSummary } from "../core/record.js";
import { persistPracticeAttempt } from "../core/vaultController.js";
import { checkAndUnlockAchievements } from "../core/achievements.js";

export function renderTheoryHub(container) {
  // Track self-study progress
  if (state.theoryProgress && state.theoryProgress[state.activeTheoryTab]) {
    if (state.activeTheorySubTab === "info" || state.activeTheorySubTab === "flashcards") {
      state.theoryProgress[state.activeTheoryTab][state.activeTheorySubTab] = true;
      saveTheoryProgress();
    }
  }

  const actLabel = state.locale === "en" ? "Acceptance & Commitment (ACT)" : state.locale === "zh-CN" ? "接纳承诺療法 (ACT)" : "接納承諾療法 (ACT)";
  const miLabel = state.locale === "en" ? "Motivational Interviewing (MI)" : state.locale === "zh-CN" ? "动机式访谈法 (MI)" : "動機式訪談法 (MI)";
  const icfLabel = state.locale === "en" ? "Functioning & Disability (ICF)" : state.locale === "zh-CN" ? "国际功能残疾分类 (ICF)" : "國際功能殘疾分類 (ICF)";

  container.innerHTML = `
    <!-- Main Theory Navigation Tabs -->
    <div class="glass-card" style="margin-bottom: 20px; padding: 12px;">
      <div class="notes-tab-group" role="tablist" aria-label="理論模組選擇" style="border-radius: 10px;">
        <div class="notes-tab ${state.activeTheoryTab === 'act' ? 'active' : ''}" role="tab" tabindex="0" data-activate aria-selected="${state.activeTheoryTab === 'act'}" id="tab-btn-act" style="font-size: 0.9rem; padding: 10px;">${actLabel}</div>
        <div class="notes-tab ${state.activeTheoryTab === 'mi' ? 'active' : ''}" role="tab" tabindex="0" data-activate aria-selected="${state.activeTheoryTab === 'mi'}" id="tab-btn-mi" style="font-size: 0.9rem; padding: 10px;">${miLabel}</div>
        <div class="notes-tab ${state.activeTheoryTab === 'icf' ? 'active' : ''}" role="tab" tabindex="0" data-activate aria-selected="${state.activeTheoryTab === 'icf'}" id="tab-btn-icf" style="font-size: 0.9rem; padding: 10px;">${icfLabel}</div>
      </div>
    </div>

    <!-- Nested Premium Sub-Tabs -->
    <div class="theory-sub-tab-group" role="tablist" aria-label="學習模式選擇">
      <div class="theory-sub-tab ${state.activeTheorySubTab === 'info' ? 'active' : ''}" role="tab" tabindex="0" data-activate aria-selected="${state.activeTheorySubTab === 'info'}" id="sub-tab-info">
        <i class="fa-solid fa-book-open"></i> 深度自學理論
      </div>
      <div class="theory-sub-tab ${state.activeTheorySubTab === 'flashcards' ? 'active' : ''}" role="tab" tabindex="0" data-activate aria-selected="${state.activeTheorySubTab === 'flashcards'}" id="sub-tab-flashcards">
        <i class="fa-solid fa-clone"></i> 3D 知識閃卡
      </div>
      <div class="theory-sub-tab ${state.activeTheorySubTab === 'test' ? 'active' : ''}" role="tab" tabindex="0" data-activate aria-selected="${state.activeTheorySubTab === 'test'}" id="sub-tab-test">
        <i class="fa-solid fa-vial"></i> 實務鞏固測驗
      </div>
    </div>

    <div id="theory-content-viewport"></div>
  `;

  // Attach main tabs events (resets activeTheorySubTab to "info" to prevent bleeding layout)
  document.getElementById("tab-btn-act").addEventListener("click", () => {
    state.activeTheoryTab = "act";
    state.activeTheorySubTab = "info";
    renderTheoryHub(container);
  });
  document.getElementById("tab-btn-mi").addEventListener("click", () => {
    state.activeTheoryTab = "mi";
    state.activeTheorySubTab = "info";
    renderTheoryHub(container);
  });
  document.getElementById("tab-btn-icf").addEventListener("click", () => {
    state.activeTheoryTab = "icf";
    state.activeTheorySubTab = "info";
    renderTheoryHub(container);
  });

  // Attach sub tabs events
  document.getElementById("sub-tab-info").addEventListener("click", () => {
    state.activeTheorySubTab = "info";
    renderTheoryHub(container);
  });
  document.getElementById("sub-tab-flashcards").addEventListener("click", () => {
    state.activeTheorySubTab = "flashcards";
    renderTheoryHub(container);
  });
  document.getElementById("sub-tab-test").addEventListener("click", () => {
    state.activeTheorySubTab = "test";
    // Reset sandbox states when navigating to sandbox test
    if (state.activeTheoryTab === "icf") {
      state.icfSandboxFactors = null;
    }
    renderTheoryHub(container);
  });

  const theoryViewport = document.getElementById("theory-content-viewport");
  if (state.activeTheoryTab === "act") {
    renderACTTab(theoryViewport);
  } else if (state.activeTheoryTab === "mi") {
    renderMITab(theoryViewport);
  } else if (state.activeTheoryTab === "icf") {
    renderICFTab(theoryViewport);
  }
}

// 2A. ACT Hexaflex View
export function renderACTTab(container) {
  const data = MOCK_THEORY_DATA.act;
  
  if (state.activeTheorySubTab === "info") {
    container.innerHTML = `
      <div class="glass-card theory-layout">
        <!-- Left: Animated SVG Hexaflex -->
        <div class="hexaflex-svg-container">
          <div class="hexaflex-center-text">心理彈性<br><span style="font-size:0.7rem; color:var(--accent-cyan); font-weight:600;">ACT Core</span></div>
          <svg width="340" height="340" viewBox="0 0 340 340">
            <!-- Background lines connecting the nodes -->
            <polygon points="170,30 290,100 290,240 170,310 50,240 50,100" fill="none" stroke="var(--illustration-line)" stroke-width="2"/>
            <line x1="170" y1="30" x2="170" y2="310" stroke="var(--illustration-line)" stroke-width="1.5" />
            <line x1="50" y1="100" x2="290" y2="240" stroke="var(--illustration-line)" stroke-width="1.5" />
            <line x1="50" y1="240" x2="290" y2="100" stroke="var(--illustration-line)" stroke-width="1.5" />
            
            <!-- Acceptance (Top) -->
            <g class="hexa-node ${state.activeHexaNode === 'acceptance' ? 'active' : ''}" role="button" tabindex="0" data-activate aria-label="接納 (Acceptance)" data-node="acceptance" style="--glow-color: #ff6b6b">
              <circle cx="170" cy="30" r="22" fill="var(--illustration-bg)" stroke="#ff6b6b" stroke-width="2"/>
              <text x="170" y="34" fill="var(--text-bright)" font-family="FontAwesome" font-size="14" text-anchor="middle">&#xf004;</text>
            </g>
            
            <!-- Present Moment (Top Right) -->
            <g class="hexa-node ${state.activeHexaNode === 'present_moment' ? 'active' : ''}" role="button" tabindex="0" data-activate aria-label="關注當下 (Present Moment)" data-node="present_moment" style="--glow-color: #51cf66">
              <circle cx="290" cy="100" r="22" fill="var(--illustration-bg)" stroke="#51cf66" stroke-width="2"/>
              <text x="290" y="104" fill="var(--text-bright)" font-family="FontAwesome" font-size="14" text-anchor="middle">&#xf14e;</text>
            </g>
            
            <!-- Values (Bottom Right) -->
            <g class="hexa-node ${state.activeHexaNode === 'values' ? 'active' : ''}" role="button" tabindex="0" data-activate aria-label="價值澄清 (Values)" data-node="values" style="--glow-color: #ae3ec9">
              <circle cx="290" cy="240" r="22" fill="var(--illustration-bg)" stroke="#ae3ec9" stroke-width="2"/>
              <text x="290" y="244" fill="var(--text-bright)" font-family="FontAwesome" font-size="14" text-anchor="middle">&#xf005;</text>
            </g>
            
            <!-- Committed Action (Bottom) -->
            <g class="hexa-node ${state.activeHexaNode === 'committed_action' ? 'active' : ''}" role="button" tabindex="0" data-activate aria-label="承諾行動 (Committed Action)" data-node="committed_action" style="--glow-color: #20c997">
              <circle cx="170" cy="310" r="22" fill="var(--illustration-bg)" stroke="#20c997" stroke-width="2"/>
              <text x="170" y="314" fill="var(--text-bright)" font-family="FontAwesome" font-size="14" text-anchor="middle">&#xf70c;</text>
            </g>
            
            <!-- Self as Context (Bottom Left) -->
            <g class="hexa-node ${state.activeHexaNode === 'self_as_context' ? 'active' : ''}" role="button" tabindex="0" data-activate aria-label="以己為景 (Self-as-Context)" data-node="self_as_context" style="--glow-color: #fcc419">
              <circle cx="50" cy="240" r="22" fill="var(--illustration-bg)" stroke="#fcc419" stroke-width="2"/>
              <text x="50" y="244" fill="var(--text-bright)" font-family="FontAwesome" font-size="14" text-anchor="middle">&#xf2bd;</text>
            </g>
            
            <!-- Defusion (Top Left) -->
            <g class="hexa-node ${state.activeHexaNode === 'defusion' ? 'active' : ''}" role="button" tabindex="0" data-activate aria-label="認知解離 (Defusion)" data-node="defusion" style="--glow-color: #4dadf7">
              <circle cx="50" cy="100" r="22" fill="var(--illustration-bg)" stroke="#4dadf7" stroke-width="2"/>
              <text x="50" y="104" fill="var(--text-bright)" font-family="FontAwesome" font-size="14" text-anchor="middle">&#xf127;</text>
            </g>
          </svg>
        </div>

        <!-- Right: Detailed Node Info Panel with Sliding Popover Style -->
        <div id="hexa-detail-mount"></div>
      </div>

      <!-- Detailed clinical framework explanation section -->
      <div class="glass-card" style="margin-top: 20px; padding: 20px;">
        <h4 style="color: var(--accent-purple); font-weight: 800; font-size: 1.05rem; margin-bottom: 8px;">
          <i class="fa-solid fa-graduation-cap"></i> ${state.locale === "en" ? "ACT Clinical Application Framework: Three Pillars (Open, Aware, Active)" : "ACT 臨床應用深度解析：三大核心支柱 (Open, Aware, Active)"}
        </h4>
        <p style="font-size: 0.85rem; color: var(--text-main); line-height: 1.6; margin-bottom: 12px;">
          ${state.locale === "en" 
            ? "Acceptance & Commitment Therapy (ACT) works through the Hexaflex. These six processes are integrated into three key pillars to help clients build 'Psychological Flexibility':" 
            : "接納承諾療法 (ACT) 透過六角形架構 (Hexaflex) 運作，這六大歷程並非獨立運作，而是互相交織，統合成三大核心支柱，協助面臨嚴重身體功能受損或創傷的案主重塑「心理彈性」："}
        </p>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-top: 8px;">
          <div style="background: rgba(255,255,255,0.02); border: 1px solid var(--card-border); border-radius: 8px; padding: 12px;">
            <h5 style="color: #ff6b6b; font-weight: 700; font-size: 0.88rem; margin-bottom: 4px;">
              ${state.locale === "en" ? "1. Open - Acceptance & Defusion" : "1. 開放 (Open) - 接納與解離"}
            </h5>
            <p style="font-size: 0.78rem; color: var(--text-muted); line-height: 1.4;">
              ${state.locale === "en"
                ? "<b>Acceptance</b> and <b>Cognitive Defusion</b> form the 'Open' pillar. In vocational rehab, clients often fuse with self-defeating thoughts (e.g. 'I am useless after stroke'). Defusion helps them distance from these thoughts, creating space for choice."
                : "<b>接納 (Acceptance)</b> 與 <b>認知解離 (Defusion)</b> 構成「開放」支柱。在職業復康中，案主常經歷「我跛左就係廢人」的認知融合，或試圖以不外出工作來逃避尷尬（經驗性逃避）。同工須引導案主容許痛楚或障礙想法存在，並與這些挫敗想法拉開距離，為下一步創造彈性空間。"}
            </p>
          </div>
          <div style="background: rgba(255,255,255,0.02); border: 1px solid var(--card-border); border-radius: 8px; padding: 12px;">
            <h5 style="color: #fcc419; font-weight: 700; font-size: 0.88rem; margin-bottom: 4px;">
              ${state.locale === "en" ? "2. Aware - Present Moment & Self-as-Context" : "2. 覺察 (Aware) - 關注當下與觀察自我"}
            </h5>
            <p style="font-size: 0.78rem; color: var(--text-muted); line-height: 1.4;">
              ${state.locale === "en"
                ? "<b>Present Moment Awareness</b> and <b>Self-as-Context</b> form the 'Aware' pillar. Clients often fixate on their past glory or dread the future. Bringing them back to the sensory here-and-now helps establish a wider perspective of the self beyond physical disability."
                : "<b>關注當下 (Present Moment)</b> 與 <b>觀察自我 (Self as Context)</b> 構成「覺察」支柱。創傷案主常反覆回想「中風前的輝煌」，或災難化「未來的面試被笑」。同工須將案主拉回此時此刻的感官覺察，並建立一個更寬廣的觀察者平台，理解「我的身體有缺損，但我仍然是那個能容納所有經驗的完整生命」。"}
            </p>
          </div>
          <div style="background: rgba(255,255,255,0.02); border: 1px solid var(--card-border); border-radius: 8px; padding: 12px;">
            <h5 style="color: #20c997; font-weight: 700; font-size: 0.88rem; margin-bottom: 4px;">
              ${state.locale === "en" ? "3. Active - Values & Committed Action" : "3. 主動 (Active) - 價值觀與承諾行動"}
            </h5>
            <p style="font-size: 0.78rem; color: var(--text-muted); line-height: 1.4;">
              ${state.locale === "en"
                ? "<b>Values</b> and <b>Committed Action</b> form the 'Active' pillar. This is the ultimate goal of rehab. We clarify the client's values (e.g. responsibility for family) and translate them into tiny, gradual, committed steps, carrying their pain forward."
                : "<b>價值觀 (Values)</b> 與 <b>承諾行動 (Committed Action)</b> 構成「主動」支柱。這是復康的終點。同工須協助案主澄清其深層的核心價值（如「對家庭的責任」），並將這些價值轉化為微小、漸進、可量化的行動計劃（如「下週去登記 ERB 體驗課程」），帶著殘疾或痛楚繼續前行。"}
            </p>
          </div>
        </div>
      </div>
    `;

    // Attach SVG node click events
    const nodes = container.querySelectorAll(".hexa-node");
    nodes.forEach(node => {
      node.addEventListener("click", () => {
        state.activeHexaNode = node.getAttribute("data-node");
        nodes.forEach(n => n.classList.remove("active"));
        node.classList.add("active");
        renderACTNodeDetail();
      });
    });

    renderACTNodeDetail();
    
  } else if (state.activeTheorySubTab === "flashcards") {
    container.innerHTML = `
      <div class="glass-card" style="display:flex; flex-direction:column; gap:16px;">
        <h3 style="font-size:1.2rem; font-weight:800; color:var(--text-bright);"><i class="fa-solid fa-clone" style="color:var(--accent-purple);"></i> ACT 心理彈性核心 3D 閃卡 deck</h3>
        <p style="font-size:0.9rem; color:var(--text-muted);">點擊以下磨砂卡牌可 3D 立體翻轉，查看香港職業復康現場的引導話術及臨床實踐小練習。</p>
        
        <div class="flashcard-deck">
          ${data.hexaflex.map(node => {
            let quest = "";
            if (node.id === "acceptance") quest = "「阿強，我哋試下唔好同呢份痛苦格鬥，而係容許佢暫時存在，好嗎？」";
            else if (node.id === "defusion") quest = "「『我係一個廢人』只是一個大腦產生的諗法，定是絕對的事實？」";
            else if (node.id === "present_moment") quest = "「此時此刻，除了對未來的擔心，你雙腳感覺到地面的支撐嗎？」";
            else if (node.id === "self_as_context") quest = "「想像你的人生成為一個舞台，中風是演員，而你是容納他們的舞台...」";
            else if (node.id === "values") quest = "「拋開所有的限制，你最希望自己成為一個怎樣的爸爸和丈夫？」";
            else if (node.id === "committed_action") quest = "「我們能承諾下週跨出一小步，去登記報讀適合的培訓班嗎？」";

            return `
              <div class="card-3d-wrapper" role="button" tabindex="0" data-activate aria-expanded="false">
                <div class="card-3d">
                  <!-- Front Side -->
                  <div class="card-front">
                    <div class="card-front-title">
                      <span style="background:${node.color}; color:white; width:28px; height:28px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; font-size:0.85rem;">
                        <i class="fa-solid ${node.icon}"></i>
                      </span>
                      ${node.name}
                    </div>
                    <p style="font-size:0.82rem; color:var(--text-muted); line-height:1.4; margin-top:8px;">${node.desc}</p>
                    <div class="card-prompt-question">
                      <strong>覺察提問：</strong><br>${quest}
                    </div>
                    <div class="card-tap-hint">
                      <i class="fa-solid fa-arrows-rotate"></i> 點擊翻看實務策略
                    </div>
                  </div>
                  <!-- Back Side -->
                  <div class="card-back" style="border-top: 3px solid ${node.color};">
                    <div class="card-back-title" style="color:${node.color};">
                      <i class="fa-solid fa-graduation-cap"></i> ${node.name} · 實務引導
                    </div>
                    <div style="font-size:0.82rem; margin-bottom:8px; line-height:1.4; overflow-y:auto; flex-grow:1;">
                      <strong style="color:var(--accent-cyan);"><i class="fa-solid fa-comment-dots"></i> 港式引導口訣：</strong>
                      <p style="color:var(--text-bright); font-style:italic; margin:4px 0 8px 0;">${node.hk_example}</p>
                      
                      <strong style="color:var(--accent-amber);"><i class="fa-solid fa-compass"></i> 臨床小練習：</strong>
                      <p style="color:var(--text-main); margin-top:4px;">${node.exercise}</p>
                    </div>
                    <div class="card-tap-hint">
                      <i class="fa-solid fa-arrows-rotate"></i> 點擊返回正面
                    </div>
                  </div>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
    
  } else if (state.activeTheorySubTab === "test") {
    // Cognitive Defusion Sandbox
    const challenges = [
      {
        id: 0,
        fused: "「我跛左，報名讀 ERB 都係浪費政府錢，去到實俾人笑我慢！」",
        case: "阿強 (52歲，中風偏癱前司機)",
        hint: "認知解離的精髓在於『拉開自我與想法的距離』。請引導案主在想法前加入『我留意到我有一個諗法，話我...』之類的防禦解離句式，將極端想法客觀化。"
      },
      {
        id: 1,
        fused: "「我成世人淨係識揸小巴，依家手腳唔靈活，我就係一個廢人，返唔到轉頭。」",
        case: "阿強 (52歲，中風偏癱前司機)",
        hint: "引導案主與『廢人』這個自我挫敗的標籤解離。可以引導他改寫為：『我留意到我腦海浮現一個標籤話我自己係廢人...』，而不是將自我的全部定義為這具殘疾身體。"
      },
      {
        id: 2,
        fused: "「痛到咁，我連企都企唔穩，根本無公司會請我，去面試都係獻醜。」",
        case: "雅婷 (38歲，慢性痛症媽媽)",
        hint: "案主將『痛楚』與『沒有公司會請我』這項主觀擔憂進行了融合。請引導她使用『我留意到大腦正浮現一個想法，話我...』，停止與痛楚爭辯，騰出心理空間。"
      },
      {
        id: 3,
        fused: "「我戴住助聽器去面試，人地一見到我個眼神就變左，我肯定佢地心裡笑緊我殘廢，我點講都無用。」",
        case: "偉杰 (29歲，聽力損失青年)",
        hint: "案主將『別人的眼神』與『笑我殘廢/點講都無用』的想法百分之百融合。請引導他改寫為：『我注意到我腦海裡浮現一個想法，話其他人笑緊我殘廢...』，拉開大腦想法與事實的差距。"
      },
      {
        id: 4,
        fused: "「我以前做開文職經理，依家叫我去庇護工場或者做包裝，真係好無面子，我不如匿喺屋企算。」",
        case: "阿樂 (45歲，中度腦傷前經理)",
        hint: "案主與『無面子』的標籤及『匿喺屋企算』的避開策略高度融合。引導他改寫為：『我留意到我腦頁正浮現一個想法，話去做包裝好無面子...』，接納尷尬並容許這想法存在，從而關關注重投社會的價值。"
      },
      {
        id: 5,
        fused: "「我個仔有自閉症，出去返工肯定會同同事吵架，佢遲早都會俾人開除，我地做乜要受呢份氣？」",
        case: "家長 (自閉症青年偉明之母)",
        hint: "家長將未發生的災難化想法（吵架、被開除）等同於現實。請引導家長改寫為：『我留意到我腦海中浮現一個對未來的擔心，話阿仔去返工會俾人開除...』，將恐懼客觀化，創造嘗試的彈性空間。"
      }
    ];

    state.actDefusionChallengeIdx = state.actDefusionChallengeIdx || 0;
    const challenge = challenges[state.actDefusionChallengeIdx];

    container.innerHTML = `
      <div class="glass-card" style="display:flex; flex-direction:column; gap:20px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <h3 style="font-size:1.2rem; font-weight:800; color:var(--text-bright);"><i class="fa-solid fa-vial" style="color:var(--accent-purple);"></i> ACT 認知解離實踐沙盒 (Cognitive Defusion)</h3>
          <div style="display:flex; gap:8px;">
            <button class="btn btn-circle" id="prev-defusion-btn" style="width:32px; height:32px;"><i class="fa-solid fa-arrow-left"></i></button>
            <span style="font-size:0.85rem; display:inline-flex; align-items:center; font-weight:700;">情境 ${state.actDefusionChallengeIdx + 1} / ${challenges.length}</span>
            <button class="btn btn-circle" id="next-defusion-btn" style="width:32px; height:32px;"><i class="fa-solid fa-arrow-right"></i></button>
          </div>
        </div>

        <p style="font-size:0.9rem; color:var(--text-muted);">案主此時常深陷「認知融合」中，把腦袋裡的恐懼完全等同於事實。同工請在右側將其重塑為帶著心理空間的<b>「解離話術」</b>。</p>

        <div class="defusion-container">
          <!-- Left: Challenge Bubble -->
          <div class="defusion-challenge-box">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span class="tag tag-rose" style="font-size:0.72rem;">融合想法 (Cognitive Fusion)</span>
              <span style="font-size:0.75rem; color:var(--text-muted); font-weight:600;"><i class="fa-solid fa-user"></i> 案主：${challenge.case}</span>
            </div>
            <p style="font-size:1.05rem; font-style:italic; font-weight:700; color:var(--text-bright); margin:12px 0;">"${challenge.fused}"</p>
            <div style="background:var(--nested-bg-medium); border-radius:8px; padding:10px; border:1px dashed rgba(244,63,94,0.3);">
              <h5 style="color:var(--accent-cyan); font-size:0.8rem; font-weight:700; margin-bottom:4px;"><i class="fa-solid fa-lightbulb"></i> 督導戰術提示：</h5>
              <p style="font-size:0.78rem; color:var(--text-muted); line-height:1.4;">${challenge.hint}</p>
            </div>
          </div>

          <!-- Right: Interactive Reframe Area -->
          <div class="defusion-reframe-box">
            <h4 style="font-size:0.92rem; font-weight:800; color:var(--text-bright); display:flex; align-items:center; gap:6px;">
              <i class="fa-solid fa-pen-nib" style="color:var(--accent-cyan);"></i> 請輸入你的臨床解離引導話術：
            </h4>
            <textarea class="defusion-textarea" id="defusion-input" placeholder="例如：『阿強，我留意到你腦袋入面有一個諗法，話我哋...』，試下引導他建立觀察者的空間。"></textarea>
            
            <div id="defusion-feedback-mount"></div>

            <div style="display:flex; justify-content:flex-end;">
              <button class="btn btn-primary" id="defusion-submit-btn"><i class="fa-solid fa-sparkles"></i> 驗證解離語句</button>
            </div>
          </div>
        </div>
      </div>
    `;

    // Attach challenge switch events
    document.getElementById("prev-defusion-btn").addEventListener("click", () => {
      state.actDefusionChallengeIdx = (state.actDefusionChallengeIdx - 1 + challenges.length) % challenges.length;
      renderACTTab(container);
    });
    document.getElementById("next-defusion-btn").addEventListener("click", () => {
      state.actDefusionChallengeIdx = (state.actDefusionChallengeIdx + 1) % challenges.length;
      renderACTTab(container);
    });

    // Verification Logic
    document.getElementById("defusion-submit-btn").addEventListener("click", (e) => {
      const input = document.getElementById("defusion-input").value.trim();
      const fb = document.getElementById("defusion-feedback-mount");

      if (input.length < 10) {
        fb.innerHTML = `
          <div class="defusion-feedback-badge" style="background:rgba(244,63,94,0.08); border-color:rgba(244,63,94,0.2); color:var(--accent-rose);">
            <strong>⚠️ 語句過短</strong>
            <span>請輸入一個完整的港式廣東話臨床引導話術，至少包含 10 個字。</span>
          </div>
        `;
        return;
      }

      // Check for Cognitive Defusion grammar keywords
      const passKeywords = ["我留意到", "我注意到", "我醒覺到", "我觀察到", "我發現我", "諗法", "想法", "個諗法", "個想法", "有一個諗法", "有一個想法"];
      const containsKeyword = passKeywords.some(kw => input.includes(kw));

      if (containsKeyword) {
        // Confetti trigger
        const rect = e.target.getBoundingClientRect();
        triggerConfetti(rect.left + 50, rect.top + window.scrollY);

        // Record progress
        if (state.theoryProgress) {
          state.theoryProgress.act.test = true;
          saveTheoryProgress();
        }

        fb.innerHTML = `
          <div class="defusion-feedback-badge">
            <strong style="font-size:0.9rem;"><i class="fa-solid fa-circle-check"></i> 🏆 答對了！認知解離引導非常成功！</strong>
            <p style="font-size:0.8rem; color:var(--text-bright); margin:4px 0;">你的話術：『${input}』</p>
            <span style="font-size:0.78rem; color:var(--text-muted); line-height:1.4;">
              <b>AI Supervisor 評語：</b>精準使用了「我留意到我有一個想法...」的語式結構！這句話極具同理共情深度，且成功拉開了案主與其大腦極端標籤（如「廢人」、「浪費政府錢」）的心理距離。這能阻斷大腦的想法自動等於客觀事實，進而建立觀察者的自我，有效降低案主的心理負衛！
            </span>
          </div>
        `;
      } else {
        fb.innerHTML = `
          <div class="defusion-feedback-badge" style="background:rgba(245,158,11,0.08); border-color:rgba(245,158,11,0.25); color:var(--accent-amber);">
            <strong>⚠️ 語式校正提示</strong>
            <span style="font-size:0.78rem; line-height:1.4;">
              目前的話術缺乏拉開距離的「解離暗示」。在認知融合中，若直接否定案主（如「你唔好咁悲觀」、「你唔係廢人」），只會增加他的抗拒。
              <b>建議重構：</b>請嘗試在語句中加入<b>「我留意到你腦海浮現一個諗法，話...」</b>或<b>「我哋試下將『我係廢人』，改為：我留意到我有一個諗法，話自己係廢人」</b>。請再試一次！
            </span>
          </div>
        `;
      }
    });
  }
}

export function renderACTNodeDetail() {
  const mount = document.getElementById("hexa-detail-mount");
  if (!mount) return;
  
  const data = MOCK_THEORY_DATA.act;
  const nodeInfo = data.hexaflex.find(n => n.id === state.activeHexaNode);
  if (!nodeInfo) return;

  mount.style.setProperty("--accent-color", nodeInfo.color);
  mount.innerHTML = `
    <div class="theory-detail-panel" style="animation: fadeIn 0.4s ease;">
      <div style="display:flex; align-items:center; gap:12px; margin-bottom:8px;">
        <span class="metric-icon" style="background:${nodeInfo.color}; width:36px; height:36px; font-size:1rem; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; color:white;">
          <i class="fa-solid ${nodeInfo.icon}"></i>
        </span>
        <h3 style="font-size:1.3rem; font-weight:800; color:var(--text-bright);">${nodeInfo.name}</h3>
      </div>
      <p style="font-size:0.92rem; color:var(--text-main); line-height:1.5;">${nodeInfo.desc}</p>
      
      <div style="background:rgba(255,255,255,0.03); border-radius:8px; padding:12px; border-left:3px solid ${nodeInfo.color}; margin-bottom:10px;">
        <h5 style="color:${nodeInfo.color}; font-size:0.8rem; font-weight:700; text-transform:uppercase; margin-bottom:4px;"><i class="fa-solid fa-comment"></i> 香港職業復康對話範例：</h5>
        <p style="font-size:0.85rem; font-style:italic; color:var(--text-bright); line-height:1.4;">${nodeInfo.hk_example}</p>
      </div>

      <div style="background:rgba(124,58,237,0.06); border-radius:8px; padding:12px; border:1px dashed rgba(124,58,237,0.3);">
        <h5 style="color:var(--accent-cyan); font-size:0.8rem; font-weight:700; text-transform:uppercase; margin-bottom:4px;"><i class="fa-solid fa-compass"></i> 推薦臨床小練習：</h5>
        <p style="font-size:0.85rem; color:var(--text-main); line-height:1.4;">${nodeInfo.exercise}</p>
      </div>
    </div>
  `;
}

// 2B. MI OARS Card Game View
export function renderMITab(container) {
  const data = MOCK_THEORY_DATA.mi;
  
  if (state.activeTheorySubTab === "info") {
    container.innerHTML = `
      <div class="glass-card" style="display:flex; flex-direction:column; gap:20px;">
        <h3 style="font-size:1.25rem; font-weight:800; color:var(--text-bright);"><i class="fa-solid fa-comments" style="color:var(--accent-amber);"></i> 動機式訪談法 (MI) 四大核心歷程與漏斗模型</h3>
        <p style="font-size:0.9rem; color:var(--text-muted); line-height:1.5;">動機式訪談法的核心在於引發案主內在的改變動機。同工需克服急著糾正的「警報糾正反射 (Righting Reflex)」，透過 OARS 技巧（開放式提問、肯定、反映式傾聽、總結）促使案主自己說出想要改變的理由。</p>
        
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap:16px; margin-top:8px;">
          <div class="study-item">
            <h4 style="color:var(--accent-cyan); font-weight:800; font-size:1rem; margin-bottom:6px;"><i class="fa-solid fa-handshake"></i> 1. 建立關係 (Engaging)</h4>
            <p style="font-size:0.8rem; color:var(--text-muted); line-height:1.4;">這是所有諮商的起點。與案主建立真誠、信任的專業合作關係，不帶任何評判地去聆聽他的困境與恐懼。</p>
          </div>
          <div class="study-item">
            <h4 style="color:var(--accent-purple); font-weight:800; font-size:1rem; margin-bottom:6px;"><i class="fa-solid fa-crosshairs"></i> 2. 確定方向 (Focusing)</h4>
            <p style="font-size:0.8rem; color:var(--text-muted); line-height:1.4;">與案主一同澄清輔導的焦點（例如：這週我們要解決的是「尋找適合的工作方向」，而不是強迫他立刻面試）。</p>
          </div>
          <div class="study-item">
            <h4 style="color:var(--accent-amber); font-weight:800; font-size:1rem; margin-bottom:6px;"><i class="fa-solid fa-fire"></i> 3. 引發動機 (Evoking)</h4>
            <p style="font-size:0.8rem; color:var(--text-muted); line-height:1.4;">最關鍵的階段！透過 OARS 引發案主的「改變性談話 (Change Talk)」（例如：案主主動說出『其實我都想自己賺錢養家』）。</p>
          </div>
          <div class="study-item">
            <h4 style="color:var(--accent-green); font-weight:800; font-size:1rem; margin-bottom:6px;"><i class="fa-solid fa-map"></i> 4. 制定計劃 (Planning)</h4>
            <p style="font-size:0.8rem; color:var(--text-muted); line-height:1.4;">當案主表現出足夠的準備度時，協商具體可行、可拆解的復康或求職行動，並為可能出現的阻礙做準備。</p>
          </div>
        </div>

        <div style="background:rgba(245,158,11,0.05); border-left:4px solid var(--accent-amber); padding:16px; border-radius:8px; margin-top:8px;">
          <h4 style="color:var(--accent-amber); font-weight:800; font-size:0.95rem; margin-bottom:6px;"><i class="fa-solid fa-triangle-exclamation"></i> 避開「警報糾正反射 (Righting Reflex)」</h4>
          <p style="font-size:0.82rem; color:var(--text-main); line-height:1.5;">當我們看見案主有不良行為或消極心態時（例如不想去復康、不想找工作），專業人員的本能往往是**說教、給建議、甚至指責**（如：*『你唔去上堂，以後點搵工？』*）。MI 理論證實：這只會激發案主為「不改變」進行辯護，產生強烈「阻抗」，令諮商陷入僵局。OARS 的目的，就是透過**傾聽、反映、共情**來鬆動這份阻抗。</p>
        </div>

        <!-- Additional Deep Clinical Theory for MI -->
        <div class="glass-card" style="margin-top: 20px; padding: 20px;">
          <h4 style="color: var(--accent-amber); font-weight: 800; font-size: 1.05rem; margin-bottom: 8px;">
            <i class="fa-solid fa-graduation-cap"></i> ${state.locale === "en" ? "MI Clinical Framework: Eliciting Change Talk & DARN-CAT Model" : "MI 臨床應用深度解析：引發改變談話與 DARN-CAT 模型"}
          </h4>
          <p style="font-size: 0.85rem; color: var(--text-main); line-height: 1.6; margin-bottom: 12px;">
            ${state.locale === "en"
              ? "Motivational Interviewing focuses on moving the client from resistance to change. The core technique is to notice, elicit, and reinforce 'Change Talk'. We use the DARN-CAT classification to evaluate the client's readiness:"
              : "動機式訪談法 (MI) 的精髓在於引導案主從阻抗走向承諾。同工的核心任務是識別並引發案主的「改變談話 (Change Talk)」。臨床上可以使用 DARN-CAT 結構來評估案主改變的準備狀態："}
          </p>
          
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; margin-top: 8px;">
            <div style="background: rgba(255,255,255,0.02); border: 1px solid var(--card-border); border-radius: 8px; padding: 12px;">
              <h5 style="color: var(--accent-amber); font-weight: 700; font-size: 0.88rem; margin-bottom: 6px;">
                ${state.locale === "en" ? "DARN (Preparatory Change Talk)" : "DARN (準備性改變談話 - 蓄勢待發)"}
              </h5>
              <ul style="font-size: 0.78rem; color: var(--text-muted); padding-left: 14px; line-height: 1.5; margin: 0; list-style-type: disc;">
                <li><b>Desire (願望)</b>: ${state.locale === "en" ? "'I want to find a stable job...'" : "「我想搵到一份穩定嘅工作...」"}</li>
                <li><b>Ability (能力)</b>: ${state.locale === "en" ? "'I can use voice typing...'" : "「如果可以用廣東話語音輸入，我諗我都做到...」"}</li>
                <li><b>Reasons (理由)</b>: ${state.locale === "en" ? "'I want to support my kids...'" : "「我想供仔女讀書，盡番老豆責任...」"}</li>
                <li><b>Need (需要)</b>: ${state.locale === "en" ? "'I must leave the house...'" : "「我唔可以再匿喺房，我需要重投社會...」"}</li>
              </ul>
            </div>
            
            <div style="background: rgba(255,255,255,0.02); border: 1px solid var(--card-border); border-radius: 8px; padding: 12px;">
              <h5 style="color: var(--accent-green); font-weight: 700; font-size: 0.88rem; margin-bottom: 6px;">
                ${state.locale === "en" ? "CAT (Mobilizing Change Talk)" : "CAT (行動性改變談話 - 跨步邁出)"}
              </h5>
              <ul style="font-size: 0.78rem; color: var(--text-muted); padding-left: 14px; line-height: 1.5; margin: 0; list-style-type: disc;">
                <li><b>Commitment (承諾)</b>: ${state.locale === "en" ? "'I will register for the ERB course...'" : "「我下星期會去登記報讀 ERB 體驗課程...」"}</li>
                <li><b>Activation (啟動)</b>: ${state.locale === "en" ? "'I am ready to fill out the form today...'" : "「我今日已經準備好填妥呢張就業評估表...」"}</li>
                <li><b>Taking Steps (採取行動)</b>: ${state.locale === "en" ? "'I practiced speech input at home...'" : "「我尋日喺屋企試過用手機用語音打字，真係得...」"}</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    `;
    
  } else if (state.activeTheorySubTab === "flashcards") {
    // 8 Consulting Flashcards
    const oarsCards = [
      {
        title: "開放式提問 - 釐清阻礙",
        concept: "引導案主描述具體困難，避免用『是/否』句型堵死對話。",
        front_hint: "挑戰情境：「我根本做唔到文職，電腦我都唔識用。」",
        back_title: "開放式提問範本",
        back_voice: "「阿強，對你黎講，學電腦文職最令你感到擔心或者抗拒嘅，係邊一部分？」",
        back_desc: "這將案主的抗拒點具體化，從『完全做不到』的泛化觀念縮小到『對未知技能的擔憂』，便於隨後拆解輔導。"
      },
      {
        title: "肯定 - 強化抗逆力",
        concept: "真誠肯定案主的努力、決心與天賦，建立內在力量。",
        front_hint: "挑戰情境：「日日痛到咁，我仲堅持黎中心，我都唔知為乜。」",
        back_title: "肯定技術範本",
        back_voice: "「雅婷，面對全身劇烈嘅痛楚，你今日依然克服萬難堅持黎到中心，呢份求變嘅決心同韌性，真係好令人敬佩。」",
        back_desc: "這將案主的無奈重塑為『堅韌的意志力』，讓他感受到自己的價值和主控權。"
      },
      {
        title: "反映式傾聽 - 簡單反映",
        concept: "重複或用近義詞重申案主的字眼，表示正在專心聆聽。",
        front_hint: "挑戰情境：「我已經待業兩年，成個廢人咁，父母都對我好失望。」",
        back_title: "簡單反映範本",
        back_voice: "「你覺得呢兩年無返工，令你感覺自己好似一個廢人，亦好介意父母對你嘅看法。」",
        back_desc: "最基本的同理共情，安全且能確認案主話語的真實情感核心。"
      },
      {
        title: "反映式傾聽 - 雙重反映",
        concept: "同時反映出案主矛盾的兩面（想改變 vs 害怕改變），促使其看清糾結。",
        front_hint: "挑戰情境：「我想出去返工幫補家計，但我一見到面試官異樣嘅眼神就想縮沙。」",
        back_title: "雙重反映範本",
        back_voice: "「一方面，你心中好有責任感，好想出去搵工幫手供仔女讀書；但另一方面，面試時人哋嘅眼神同溝通障礙又帶比你極大嘅壓力同挫折感。」",
        back_desc: "經典的 MI 反映方式，將『想改變的拉力』與『退縮的推力』平鋪擺在案主面前，讓他自己去尋求平衡點。"
      },
      {
        title: "反映式傾聽 - 放大反映",
        concept: "稍微放大案主的絕對話語，引導他主動反駁或修正其極端觀點。",
        front_hint: "挑戰情境：「我呢隻手廢左，我呢世都做唔到任何工作，去邊度人都嫌棄我。」",
        back_title: "放大反映範本",
        back_voice: "「對你黎講，中風對你身體嘅打擊係百分百嘅，你覺得完全沒有任何一種崗位或者形式，可以容許你發揮任何價值。」",
        back_desc: "用溫和但放大的語氣反映極端想法，案主往往會本能反駁：『又唔係百分百，其實單手吸印送文件我都仲得嘅...』，從而誘發 Change Talk！"
      },
      {
        title: "總結 - 銜接過渡",
        concept: "將談話進行階段性整理，整理矛盾並過渡到下一步行動。",
        front_hint: "談話二十分鐘後，案主表達了對家人的愛、對電腦的抗拒以及對未來的迷茫。",
        back_title: "總結技術範本",
        back_voice: "「阿強，等我整理一下我哋頭先講過嘅野：你中風之後面對好大嘅無力感，亦擔心去學電腦會出醜。但你最珍視嘅價值依然係為家人承擔。你願意在有適當輔助嘅情況下嘗試下報名，但依然會覺得好緊張... 唔知我有無聽錯或者漏左？」",
        back_desc: "結構化的總結能給談話帶來秩序感，並以『我有無聽錯』謙遜結尾，賦權案主確認或修正。"
      },
      {
        title: "引發改變性談話 - 願望與能力",
        concept: "主動發問，誘發案主說出改變的理由（Change Talk），而非我們替他說。",
        front_hint: "引導案主自主表達想要改變的動機。",
        back_title: "引發 Change Talk 範本",
        back_voice: "「阿強，如果你下星期願意鼓起勇氣去踏出第一步上堂，你覺得這對你的仔女、或者對你和太太的關係，會帶來甚麼樣的改變？」",
        back_desc: "引導案主自己去描繪改變帶來的美好未來，自己說服自己，比社工說教一萬句更有效。"
      },
      {
        title: "避免說教 - 諮商克制",
        concept: "克制住給建議的衝動，轉為共情，讓案主成為解決自己問題的專家。",
        front_hint: "挑戰情境：「我真係唔想報名，報左名又讀唔成，咪仲出醜。」",
        back_title: "諮商克制反映範本",
        back_voice: "「你真係好驚如果報咗名但最後學唔識，會帶來更深嘅失敗感。你想百分百確認自己準備好，先行出第一步。」",
        back_desc: "不說『你唔試點知學唔識？』，而是接納他的膽怯。當恐懼被充分同理後，防衛降低，主動嘗試的機會反而大增。"
      }
    ];

    container.innerHTML = `
      <div class="glass-card" style="display:flex; flex-direction:column; gap:16px;">
        <h3 style="font-size:1.2rem; font-weight:800; color:var(--text-bright);"><i class="fa-solid fa-clone" style="color:var(--accent-purple);"></i> MI OARS 進階技術 3D 閃卡 deck (8張)</h3>
        <p style="font-size:0.9rem; color:var(--text-muted);">本卡組收錄了動機式訪談法在就業復康的黃金回應話術。點擊卡片翻轉查看話術範本與臨床機制解析。</p>
        
        <div class="flashcard-deck">
          ${oarsCards.map((card, idx) => `
            <div class="card-3d-wrapper" role="button" tabindex="0" data-activate aria-expanded="false">
              <div class="card-3d">
                <!-- Front Side -->
                <div class="card-front" style="border-left:4px solid var(--accent-amber);">
                  <div class="card-front-title" style="color:var(--accent-amber); font-size:1.05rem;">
                    <span style="background:var(--accent-amber); color:#111; width:26px; height:26px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; font-size:0.8rem; font-weight:800;">
                      ${idx + 1}
                    </span>
                    ${card.title}
                  </div>
                  <p style="font-size:0.82rem; color:var(--text-bright); font-weight:700; margin-top:8px;">${card.concept}</p>
                  <div class="card-prompt-question" style="background:rgba(245,158,11,0.06); border-color:var(--accent-amber);">
                    <strong>情境對話挑戰：</strong><br>"${card.front_hint}"
                  </div>
                  <div class="card-tap-hint">
                    <i class="fa-solid fa-arrows-rotate"></i> 點擊翻看話術範本
                  </div>
                </div>
                <!-- Back Side -->
                <div class="card-back" style="border-top: 3px solid var(--accent-amber);">
                  <div class="card-back-title" style="color:var(--accent-amber);">
                    <i class="fa-solid fa-comments"></i> ${card.back_title}
                  </div>
                  <div style="font-size:0.82rem; margin-bottom:8px; line-height:1.4; overflow-y:auto; flex-grow:1;">
                    <strong style="color:var(--accent-cyan);">🗣️ 廣東話專業示範：</strong>
                    <p style="color:var(--text-bright); font-style:italic; font-weight:600; margin:4px 0 8px 0;">${card.back_voice}</p>
                    
                    <strong style="color:var(--accent-green);">🧠 臨床機制解析：</strong>
                    <p style="color:var(--text-main); margin-top:4px;">${card.back_desc}</p>
                  </div>
                  <div class="card-tap-hint">
                    <i class="fa-solid fa-arrows-rotate"></i> 點擊返回正面
                  </div>
                </div>
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    `;
    
  } else if (state.activeTheorySubTab === "test") {
    // M12 / D26：逐題學習者模型 + 錯題重現模式
    const practiceSummary = computePracticeSummary(state.practiceAttempts);
    const wrongIdSet = new Set(practiceSummary.wrongItemIds);
    const isReviewMode = !!state.miReviewWrongOnly && wrongIdSet.size > 0;
    const activeDeck = isReviewMode
      ? data.oars_game.filter(item => wrongIdSet.has(item.id))
      : data.oars_game;

    const gameData = activeDeck[state.miGameIndex];

    if (!gameData) {
      // Record progress
      if (state.theoryProgress) {
        state.theoryProgress.mi.test = true;
        saveTheoryProgress();
      }
      checkAndUnlockAchievements("theory_explorer");

      const maxScore = miDrillMaxScore(activeDeck);
      const ratio = maxScore > 0 ? state.miGameScore / maxScore : 0;
      const questionCount = activeDeck.length;
      const remainingWrong = computePracticeSummary(state.practiceAttempts).wrongItemIds.length;

      const completedTitle = isReviewMode ? "MI 錯題強化練習完成" : "MI OARS 實戰配對挑戰完成";
      const verdict = ratio >= 1
        ? "你在每一題都選中了最貼近 OARS 精神的回應。"
        : ratio >= 0.8
        ? "大部分題目你都選中了 OARS 回應，仍有幾題落回給建議。"
        : "有幾題你選了說教／過早給建議的回應 —— 那正是「糾正反射」出現的位置。系統已記下這些題目，隨時可開啟錯題重練。";

      const completedDesc = `你完成了全部 ${questionCount} 題，得分 <strong style="color:var(--accent-green); font-size:1.2rem;">${state.miGameScore}</strong> / ${maxScore} 分。${verdict}`;

      container.innerHTML = `
        <div class="glass-card text-center" style="padding:48px 24px; text-align:center;">
          <div style="font-size:4rem; margin-bottom:16px;">${ratio >= 1 ? "🏆" : "📋"}</div>
          <h3 style="font-size:1.6rem; font-weight:800; color:var(--text-bright); margin-bottom:8px;">${completedTitle}</h3>
          <p style="color:var(--text-muted); max-width:520px; margin:0 auto 24px; line-height:1.5;">
            ${completedDesc}
          </p>
          <div style="display:flex; justify-content:center; gap:12px; flex-wrap:wrap;">
            ${remainingWrong > 0 ? `<button class="btn btn-cyan" id="review-wrong-mi-btn"><i class="fa-solid fa-bullseye"></i> 優先重練錯題（${remainingWrong} 題待加強）</button>` : ""}
            <button class="btn btn-primary" id="reset-mi-game-btn"><i class="fa-solid fa-arrows-rotate"></i> 重新挑戰全部題目</button>
            <button class="btn" id="mi-back-to-info-btn">回到自學理論</button>
          </div>
        </div>
      `;
      const reviewWrongBtn = document.getElementById("review-wrong-mi-btn");
      if (reviewWrongBtn) {
        reviewWrongBtn.addEventListener("click", () => {
          state.miReviewWrongOnly = true;
          state.miGameScore = 0;
          state.miGameIndex = 0;
          renderMITab(container);
        });
      }
      document.getElementById("reset-mi-game-btn").addEventListener("click", () => {
        state.miReviewWrongOnly = false;
        state.miGameScore = 0;
        state.miGameIndex = 0;
        renderMITab(container);
      });
      document.getElementById("mi-back-to-info-btn").addEventListener("click", () => {
        state.miReviewWrongOnly = false;
        state.activeTheorySubTab = "info";
        renderTheoryHub(container.parentNode.parentNode);
      });
      return;
    }

    container.innerHTML = `
      <div class="glass-card mi-game-container">
        ${practiceSummary.wrongItemIds.length > 0 ? `
          <div role="status" style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; padding:8px 12px; border-radius:8px; background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.35); margin-bottom:10px; font-size:0.78rem;">
            <span style="color:var(--accent-amber); font-weight:700;">
              <i class="fa-solid fa-bullseye"></i>
              ${isReviewMode
                ? `錯題強化模式進行中（待加強 ${activeDeck.length} 題）`
                : `系統紀錄顯示你有 ${practiceSummary.wrongItemIds.length} 題曾答錯，建議優先針對弱項重練。`}
            </span>
            <button type="button" class="btn" id="toggle-mi-review-mode-btn" style="padding:4px 10px; font-size:0.74rem;">
              ${isReviewMode ? "切回全部題目" : `只練錯題 (${practiceSummary.wrongItemIds.length})`}
            </button>
          </div>
        ` : ""}

        <!-- Progress and Score Bar -->
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="tag tag-amber" style="font-size:0.8rem; font-weight:800;">
              <i class="fa-solid fa-gamepad"></i> 挑戰關卡 ${state.miGameIndex + 1} / ${activeDeck.length}
            </span>
            ${gameData.stage ? `<span class="tag tag-cyan" style="font-size:0.72rem;">動機階段：${escHtml(gameData.stage)}</span>` : ""}
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <div style="width:120px; background:rgba(255,255,255,0.06); height:8px; border-radius:4px; overflow:hidden;">
              <div style="width:${(state.miGameIndex / activeDeck.length) * 100}%; background:var(--accent-green); height:100%; transition:width 0.4s ease;"></div>
            </div>
            <span style="font-size:0.9rem; font-weight:800; color:var(--accent-green);">累積積分：${state.miGameScore} 分</span>
          </div>
        </div>

        <!-- Case Statement Area -->
        <div class="case-quote-bubble">
          <div class="quote-label"><i class="fa-solid fa-user-injured"></i> 復康就業案主真實聲音：</div>
          <div class="quote-text">"${gameData.statement}"</div>
        </div>

        <p style="font-size:0.88rem; color:var(--text-muted); line-height:1.4;">
          <strong>小組共同研習挑戰：</strong>請選擇最符合 <b>動機式訪談 (MI) 的專業共情技巧</b>，並能最大化激發案主自主改變動機的回應（可用鍵盤 Tab / Enter 選擇）：
        </p>

        <!-- Options Grid -->
        <div class="oars-grid" role="radiogroup" aria-label="MI OARS 回應選項">
          ${gameData.options.map((opt, idx) => `
            <div class="oars-option-card" role="radio" aria-checked="false" tabindex="0" data-activate data-idx="${idx}" style="perspective:1000px;">
              <div style="display:flex; justify-content:space-between; align-items:flex-start;">
                <span class="oars-badge ${
                  opt.type === 'open_question' ? 'badge-open' :
                  opt.type === 'affirmation' ? 'badge-affirm' :
                  opt.type === 'reflective_listening' ? 'badge-reflect' :
                  opt.type === 'summary' ? 'badge-summary' : 'badge-advice'
                }">${
                  opt.type === 'open_question' ? '開放式提問' :
                  opt.type === 'affirmation' ? '肯定' :
                  opt.type === 'reflective_listening' ? '反映式傾聽' :
                  opt.type === 'summary' ? '總結' : '直接說教'
                }</span>
              </div>
              <p style="font-size:0.88rem; color:var(--text-bright); font-weight:600; line-height:1.4; margin-top:8px;">"${opt.text}"</p>
              <div class="feedback-mount" style="display:none; font-size:0.8rem; border-top:1px dashed var(--card-border); padding-top:8px; margin-top:8px;"></div>
            </div>
          `).join("")}
        </div>

        <div style="display:flex; justify-content:flex-end; margin-top:16px;">
          <button class="btn btn-primary" id="mi-next-btn" style="display:none;">進入下一關 <i class="fa-solid fa-arrow-right"></i></button>
        </div>
      </div>
    `;

    const toggleReviewBtn = document.getElementById("toggle-mi-review-mode-btn");
    if (toggleReviewBtn) {
      toggleReviewBtn.addEventListener("click", () => {
        state.miReviewWrongOnly = !isReviewMode;
        state.miGameScore = 0;
        state.miGameIndex = 0;
        renderMITab(container);
      });
    }

    // Attach card click handlers
    const cards = container.querySelectorAll(".oars-option-card");
    const nextBtn = document.getElementById("mi-next-btn");

    cards.forEach(card => {
      card.addEventListener("click", (e) => {
        // If already answered, ignore further clicks
        if (nextBtn.style.display === "inline-flex") return;

        const idx = parseInt(card.getAttribute("data-idx"));
        const option = gameData.options[idx];
        const maxOptionScore = Math.max(...gameData.options.map(o => o.score || 0));
        const isCorrect = option.score >= 8;

        // Calculate and add score
        state.miGameScore += option.score;

        // M12 / D26：逐題持久化作答紀錄至 IndexedDB 保險箱
        persistPracticeAttempt({
          kind: "mi_drill",
          itemId: gameData.id || `mi_q_${state.miGameIndex}`,
          correct: isCorrect,
          score: option.score,
          maxScore: maxOptionScore
        });

        // If high score (>=8), trigger premium particle confetti burst from click point!
        if (isCorrect) {
          AudioSynth.playSuccess();
          triggerConfetti(e.clientX || window.innerWidth / 2, (e.clientY || window.innerHeight / 2) + window.scrollY);
        } else {
          AudioSynth.playError();
        }
        
        // Highlight selections and reveal feedback in HSL glows
        cards.forEach((c, i) => {
          const opt = gameData.options[i];
          const fb = c.querySelector(".feedback-mount");
          fb.style.display = "block";
          fb.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
              <span style="color:${opt.score >= 8 ? 'var(--accent-green)' : 'var(--accent-rose)'}; font-weight:800;">+${opt.score} 分</span>
              <span style="font-size:0.7rem; color:var(--text-muted);">${opt.score >= 8 ? '✅ 推薦話術' : '❌ 說教警報'}</span>
            </div>
            <p style="color:var(--text-main); font-size:0.78rem; line-height:1.4;">${opt.feedback}</p>
          `;
          
          c.setAttribute("aria-checked", i === idx ? "true" : "false");
          if (i === idx) {
            c.classList.add("selected");
            c.style.borderColor = opt.score >= 8 ? "var(--accent-green)" : "var(--accent-rose)";
            c.style.boxShadow = opt.score >= 8 ? "0 0 15px rgba(16, 185, 129, 0.25)" : "0 0 15px rgba(244, 63, 94, 0.25)";
          }
        });

        // Show next button
        nextBtn.style.display = "inline-flex";
        nextBtn.focus();
      });
    });

    nextBtn.addEventListener("click", () => {
      state.miGameIndex++;
      renderMITab(container);
    });
  }
}

// 2C. ICF Biopsychosocial Matrix View
export function renderICFTab(container) {
  const data = MOCK_THEORY_DATA.icf;
  
  if (state.activeTheorySubTab === "info") {
    container.innerHTML = `
      <div class="glass-card" style="display:flex; flex-direction:column; gap:20px;">
        <h3 style="font-size:1.25rem; font-weight:800; color:var(--text-bright);"><i class="fa-solid fa-network-wired" style="color:var(--accent-cyan);"></i> ICF 生物心理社會模型互動圖</h3>
        <p style="font-size:0.9rem; color:var(--text-muted); line-height:1.5;">${data.description}</p>
        
        <div style="background:var(--nested-bg-medium); border-radius:12px; padding:20px; border:1px solid var(--card-border);">
          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap:16px;">
            ${data.matrix.map(m => `
              <div style="background:var(--nested-bg-light); border:1px solid var(--card-border); border-radius:8px; padding:16px;">
                <h4 style="font-size:0.95rem; font-weight:800; color:var(--accent-cyan); display:flex; align-items:center; gap:8px; margin-bottom:8px;">
                  <i class="fa-solid ${
                    m.category === 'health_condition' ? 'fa-notes-medical' :
                    m.category === 'body_functions' ? 'fa-stethoscope' :
                    m.category === 'activities' ? 'fa-wheelchair' :
                    m.category === 'participation' ? 'fa-briefcase' :
                    m.category === 'environmental_factors' ? 'fa-building-columns' : 'fa-user'
                  }"></i> ${m.title}
                </h4>
                <p style="font-size:0.8rem; color:var(--text-muted); margin-bottom:12px; line-height:1.4;">${m.desc}</p>
                <div style="display:flex; flex-direction:column; gap:6px;">
                  ${m.hk_examples.map(ex => `
                    <span style="font-size:0.78rem; background:rgba(6,182,212,0.06); border:1px solid rgba(6,182,212,0.15); border-radius:4px; padding:4px 8px; color:var(--text-bright);">${ex}</span>
                  `).join("")}
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      </div>

      <!-- Detailed clinical framework explanation section -->
      <div class="glass-card" style="margin-top: 20px; padding: 20px;">
        <h4 style="color: var(--accent-cyan); font-weight: 800; font-size: 1.05rem; margin-bottom: 8px;">
          <i class="fa-solid fa-graduation-cap"></i> ${state.locale === "en" ? "ICF Biopsychosocial Framework in Vocational Rehabilitation" : "ICF 全人評估模型與職業復康臨床整合"}
        </h4>
        <p style="font-size: 0.85rem; color: var(--text-main); line-height: 1.6; margin-bottom: 12px;">
          ${state.locale === "en"
            ? "The WHO ICF (International Classification of Functioning, Disability and Health) shifts focus from 'disability as a disease' to 'functioning as a biopsychosocial dynamic'. In vocational counseling, it acts as a diagnostic bridge:"
            : "世界衛生組織的 ICF (國際功能、殘疾和健康分類) 徹底改變了傳統醫學模式，不再將殘疾僅視為「個人的疾病」，而是視為「生理-心理-社會」之間的動態平衡。在職業輔導中，它是評估的核心骨架："}
        </p>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; margin-top: 8px;">
          <div style="background: rgba(255,255,255,0.02); border: 1px solid var(--card-border); border-radius: 8px; padding: 12px;">
            <h5 style="color: var(--accent-cyan); font-weight: 700; font-size: 0.88rem; margin-bottom: 4px;">
              ${state.locale === "en" ? "1. Bridging Capacity and Performance" : "1. 銜接「個人活動能力」與「社會參與表現」"}
            </h5>
            <p style="font-size: 0.78rem; color: var(--text-muted); line-height: 1.4;">
              ${state.locale === "en"
                ? "ICF distinguishes between <b>Capacity</b> (what a client can do in a standardized test room) and <b>Performance</b> (what they actually do in real life). If capacity is high but performance is low, environmental barriers (e.g. lack of ramp, employer bias) are likely the cause. Our job is to target and remove those barriers."
                : "ICF 區分了<b>個人活動能力 (Capacity)</b>（如案主在標準治療室中單手可以打字）與<b>社會參與表現 (Performance)</b>（如案主在真實辦公室的表現）。若能力高而表現低，說明環境存在阻礙（如無障礙設施不足或僱主偏見），這正是復康同工需要攻堅的焦點。"}
            </p>
          </div>
          <div style="background: rgba(255,255,255,0.02); border: 1px solid var(--card-border); border-radius: 8px; padding: 12px;">
            <h5 style="color: var(--accent-amber); font-weight: 700; font-size: 0.88rem; margin-bottom: 4px;">
              ${state.locale === "en" ? "2. Balancing Barriers and Facilitators" : "2. 評估「阻礙因子」與「促進因子」"}
            </h5>
            <p style="font-size: 0.78rem; color: var(--text-muted); line-height: 1.4;">
              ${state.locale === "en"
                ? "Environmental and personal factors can act as barriers or facilitators. E.g., a HK government subsidy of up to $40,000 for job accommodation is a major facilitator. Leveraging facilitators (e.g. assistive technology, ERB courses) helps bridge the deficit in body structures."
                : "環境與個人因素兼具雙重屬性。例如，香港在職改裝資助最高4萬港元、復康巴士等即為強大的「環境促進因子」。同工在撰寫 SOAP 計劃時，應積極調配促進因子來代償案主身體功能（如中風偏癱、聽力受損）帶來的局限。"}
            </p>
          </div>
        </div>
      </div>
    `;
    
  } else if (state.activeTheorySubTab === "flashcards") {
    // 6 ICF core cards
    const icfCards = [
      {
        code: "s / b",
        title: "身體功能與結構",
        title_en: "Body Functions & Structures",
        desc: "生理系統功能（包括心理功能）或身體結構的異常與缺損。",
        hk_examples: "右側肢體偏癱、手部精細動作障礙、耐力下降、容易疲勞、下背劇痛。",
        soap_usage: "寫入 SOAP 日誌的 Objective 部分，記錄醫療診斷之外的具體生理受損表現。"
      },
      {
        code: "d (Cap)",
        title: "個人活動能力",
        title_en: "Activities (Capacity)",
        desc: "個體在標準環境（如無壓力評估室）下執行各項基本或複雜任務的最大潛在能力。",
        hk_examples: "無法獨立書寫、無法打字、無法長時間行走、無法面對陌生人流暢回答問題。",
        soap_usage: "作為職業就業評估的基線，反映案主在不受外部外界支持時的真實個人能力上限。"
      },
      {
        code: "d (Perf)",
        title: "社會參與表現",
        title_en: "Participation (Performance)",
        desc: "個體在當前真實生活或工作情境中的投入程度與表現（受環境阻礙或促進影響）。",
        hk_examples: "無法重投小巴司機崗位、因缺乏無障礙環境而待業、因社交恐懼而過度退縮、無法順利面試。",
        soap_usage: "寫入 SOAP 的 Assessment 部分，對比『能力』與『表現』，分析為何案主有能力但真實工作表現受阻。"
      },
      {
        code: "e (Barriers)",
        title: "環境阻礙因素",
        title_en: "Environmental Barriers",
        desc: "物理、社會和態度環境中，阻礙案主融入社會與就業的消極因子。",
        hk_examples: "辦公室無斜道及洗手間、僱主對殘疾有刻板印象、小巴完全無法容納單手駕駛者。",
        soap_usage: "就業配對的攻堅焦點，同工需透過調解或合理便利（Reasonable Accommodation）來予以消除。"
      },
      {
        code: "e (Facilitators)",
        title: "環境促進因素",
        title_en: "Environmental Facilitators",
        desc: "物理、社會和態度環境中，能提升案主活動與社會參與的積極支持因子。",
        hk_examples: "復康巴士服務、政府在職改裝資助最高4萬、再培訓局 (ERB) 適合課程與津貼。",
        soap_usage: "寫入 SOAP 的 Plan 部分，積極調配這些外部政府與機構資源，為案主充權。"
      },
      {
        code: "personal",
        title: "個人背景因素",
        title_en: "Personal Factors",
        desc: "案主的個人背景特性，非健康狀況的一部份（如年齡、學歷、信念、興趣）。",
        hk_examples: "52歲、開車30年無文職經驗、非常疼愛子女極渴望賺錢養家、對電腦有焦慮感。",
        soap_usage: "輔導的出發點，可用以澄清其內在「價值觀」，並作為 MI 談話激發改變動機的抓手。"
      }
    ];

    container.innerHTML = `
      <div class="glass-card" style="display:flex; flex-direction:column; gap:16px;">
        <h3 style="font-size:1.2rem; font-weight:800; color:var(--text-bright);"><i class="fa-solid fa-clone" style="color:var(--accent-cyan);"></i> WHO ICF 六大診斷核心 3D 閃卡 deck</h3>
        <p style="font-size:0.9rem; color:var(--text-muted);">點擊以下卡牌翻轉，掌握如何將 ICF 生物心理社會模型應用於職業輔導，以及如何寫入面談紀錄的 SOAP 日誌。</p>
        
        <div class="flashcard-deck">
          ${icfCards.map((card, idx) => `
            <div class="card-3d-wrapper" role="button" tabindex="0" data-activate aria-expanded="false">
              <div class="card-3d">
                <!-- Front Side -->
                <div class="card-front" style="border-left:4px solid var(--accent-cyan);">
                  <div class="card-front-title" style="color:var(--accent-cyan);">
                    <span style="font-size:0.65rem; background:rgba(6,182,212,0.15); border:1px solid rgba(6,182,212,0.3); padding:2px 6px; border-radius:4px; font-weight:800; font-family:monospace; margin-right:6px;">
                      ${card.code}
                    </span>
                    ${card.title}
                  </div>
                  <p style="font-size:0.82rem; color:var(--text-bright); font-weight:700; margin-top:8px; line-height:1.4;">${card.desc}</p>
                  <div class="card-prompt-question" style="background:rgba(6,182,212,0.05); border-color:var(--accent-cyan);">
                    <strong>典型香港就業實例：</strong><br>${card.hk_examples.substring(0, 60)}...
                  </div>
                  <div class="card-tap-hint">
                    <i class="fa-solid fa-arrows-rotate"></i> 點擊翻看 SOAP 日誌技巧
                  </div>
                </div>
                <!-- Back Side -->
                <div class="card-back" style="border-top: 3px solid var(--accent-cyan);">
                  <div class="card-back-title" style="color:var(--accent-cyan);">
                    <i class="fa-solid fa-network-wired"></i> ${card.title} · SOAP 寫作
                  </div>
                  <div style="font-size:0.82rem; margin-bottom:8px; line-height:1.4; overflow-y:auto; flex-grow:1;">
                    <strong style="color:var(--accent-purple);"><i class="fa-solid fa-file-pen"></i> SOAP 寫作應用指引：</strong>
                    <p style="color:var(--text-bright); font-weight:600; margin:4px 0 8px 0;">${card.soap_usage}</p>
                    
                    <strong style="color:var(--accent-amber);"><i class="fa-solid fa-clipboard-list"></i> 歸類示例對照：</strong>
                    <p style="color:var(--text-main); margin-top:4px;">${card.hk_examples}</p>
                  </div>
                  <div class="card-tap-hint">
                    <i class="fa-solid fa-arrows-rotate"></i> 點擊返回正面
                  </div>
                </div>
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    `;
    
  } else if (state.activeTheorySubTab === "test") {
    // Dynamic Drag-and-Drop Diagnostic Sandbox (SSOT Compliant)
    if (!state.icfSandboxCaseId) {
      state.icfSandboxCaseId = (state.activeCase && state.activeCase.id) || state.cases[0].id;
    }
    const selectedCase = state.cases.find(c => c.id === state.icfSandboxCaseId) || state.cases[0];
    
    // Initialize stateful factors from single-source activeCase.icf_factors if not already populated
    if (!state.icfSandboxFactors || state.icfSandboxFactorsCaseId !== selectedCase.id) {
      state.icfSandboxFactors = selectedCase.icf_factors.map((f, idx) => ({
        id: `icf-factor-${idx}`,
        text: f.text,
        type: f.type,
        mappedZone: null
      })).sort(() => Math.random() - 0.5); // shuffle
      state.icfSandboxScore = 0;
      state.icfSandboxStatus = "就業研討實驗室就緒。請將左側案主因子標籤，分類拖放到右側正確的 ICF 六大格子中。";
      state.icfSandboxStatusType = "info";
      state.icfSandboxFactorsCaseId = selectedCase.id;
      state.icfSandboxSelectedTouchId = null;
    }

    const unmapped = state.icfSandboxFactors.filter(f => f.mappedZone === null);
    const isCompleted = state.icfSandboxFactors.every(f => f.mappedZone !== null);

    container.innerHTML = `
      <div class="glass-card" style="display:flex; flex-direction:column; gap:20px;">
        <!-- Header & Case selection -->
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; border-bottom: 1px solid var(--card-border); padding-bottom: 12px;">
          <div>
            <h3 style="font-size:1.25rem; font-weight:800; color:var(--text-bright); display:flex; align-items:center; gap:8px;">
              <i class="fa-solid fa-network-wired" style="color:var(--accent-cyan);"></i> ICF 職業復康診斷實戰沙盒 (Diagnostic Sandbox)
            </h3>
            <div style="display:flex; align-items:center; gap:8px; margin-top:6px;">
              <span style="font-size:0.85rem; color:var(--text-muted); font-weight:600;">選擇模擬案主：</span>
              <select id="icf-case-selector" class="glass-select" style="background: var(--nested-bg-darkest); border:1px solid var(--card-border); border-radius:6px; color:var(--text-bright); padding:4px 8px; font-size:0.82rem; cursor:pointer;">
                ${state.cases.map(c => `
                  <option value="${escHtml(c.id)}" ${c.id === selectedCase.id ? 'selected' : ''}>${escHtml(c.name)} (${escHtml(c.gender)}性，${escHtml(c.age)}歲，${escHtml(state.locale === 'en' ? c.previous_job : (c.previous_job_zh || c.previous_job))})</option>
                `).join("")}
              </select>
            </div>
            <p style="font-size:0.8rem; color:var(--text-muted); margin-top:6px;">當前案主特徵：${escHtml(selectedCase.gender)}性，${escHtml(selectedCase.age)}歲，${escHtml(state.locale === 'en' ? selectedCase.previous_job : (selectedCase.previous_job_zh || selectedCase.previous_job))}</p>
          </div>
          
          <div style="display:flex; align-items:center; gap:12px;">
            <div style="text-align:right;">
              <span style="font-size:0.9rem; font-weight:800; color:var(--accent-cyan);">診斷評估得分：${state.icfSandboxScore} 分</span>
              <div style="font-size:0.72rem; color:var(--text-muted);">答對一項 +10分</div>
            </div>
            <button class="btn btn-circle" id="reset-icf-sandbox-btn" style="width:34px; height:34px; background:rgba(255,255,255,0.04);" title="重設沙盒">
              <i class="fa-solid fa-arrows-rotate"></i>
            </button>
          </div>
        </div>

        <!-- Supervisor AI Status Banner -->
        <div role="status" aria-live="polite" style="background:${
          state.icfSandboxStatusType === 'success' ? 'rgba(16, 185, 129, 0.06)' :
          state.icfSandboxStatusType === 'error' ? 'rgba(244, 63, 94, 0.06)' : 'rgba(255,255,255,0.02)'
        }; border-left: 4px solid ${
          state.icfSandboxStatusType === 'success' ? 'var(--accent-green)' :
          state.icfSandboxStatusType === 'error' ? 'var(--accent-rose)' : 'var(--accent-cyan)'
        }; border-radius: 8px; padding: 12px 16px; font-size: 0.85rem; line-height: 1.4; transition: all 0.3s ease;">
          <strong style="color:${
            state.icfSandboxStatusType === 'success' ? 'var(--accent-green)' :
            state.icfSandboxStatusType === 'error' ? 'var(--accent-rose)' : 'var(--accent-cyan)'
          };"><i class="fa-solid fa-user-tie"></i> AI 臨床督導助教：</strong>
          <span style="color:var(--text-main); font-weight:500;">${state.icfSandboxStatus}</span>
        </div>

        ${isCompleted ? `
          <!-- Victory panel -->
          <div style="text-align:center; padding:40px; background:linear-gradient(135deg, rgba(6,182,212,0.06) 0%, rgba(124,58,237,0.06) 100%); border-radius:12px; border:1px solid rgba(6,182,212,0.2);">
            <div style="font-size:3.5rem; margin-bottom:16px;">🏆</div>
            <h4 style="font-size:1.4rem; font-weight:800; color:var(--text-bright); margin-bottom:8px;">完美達成全人 biopsychosocial 職業診斷！</h4>
            <p style="font-size:0.88rem; color:var(--text-muted); max-width:560px; margin:0 auto 20px; line-height:1.5;">
              你已將案主 ${escHtml(selectedCase.name)} 的所有背景特徵因子 100% 精確地分類到 ICF 六大評估維度中。這對你編寫 SOAP 日誌的 Assessment 部分以及在模擬諮商中調配資源至關重要！
            </p>
            <button class="btn btn-primary" id="btn-restart-sandbox"><i class="fa-solid fa-arrows-rotate"></i> 重新模擬評估</button>
          </div>
        ` : `
          <!-- Interactive Drag Matrix Playground -->
          <div class="icf-interactive-board">
            
            <!-- Left: Factors Pool -->
            <div class="glass-card" style="display:flex; flex-direction:column; gap:10px; max-height: 520px; overflow-y: auto;">
              <h4 style="font-size:0.92rem; font-weight:800; color:var(--text-bright); border-bottom:1px solid var(--card-border); padding-bottom:6px; margin-bottom:4px;">
                待分類特徵因子 (${unmapped.length} 個)
              </h4>
              <p style="font-size:0.75rem; color:var(--text-muted); line-height:1.4;">
                <span style="color:var(--accent-cyan); font-weight:700;"><i class="fa-solid fa-computer-mouse"></i> 滑鼠／觸控：</span> 拖曳或點選左側標籤，再點右側目標盒子。<br>
                <span style="color:var(--accent-purple); font-weight:700;"><i class="fa-solid fa-keyboard"></i> 鍵盤操作：</span> 方向鍵瀏覽因子並按 Enter 選取，再用方向鍵選右側維度標題按 Enter 放入（Escape 取消）。
              </p>
              
              <div id="icf-sandbox-pool" role="listbox" aria-label="待分類特徵因子" style="display:flex; flex-direction:column; gap:8px;">
                ${unmapped.map((f, idx) => `
                  <div class="icf-source-factor ${state.icfSandboxSelectedTouchId === f.id ? 'selected-touch' : ''}" 
                       role="option"
                       aria-selected="${state.icfSandboxSelectedTouchId === f.id ? 'true' : 'false'}"
                       tabindex="${idx === 0 ? '0' : '-1'}"
                       data-activate
                       draggable="true" 
                       id="${f.id}" 
                       data-type="${f.type}" 
                       style="font-size:0.82rem; cursor: grab; padding:10px 12px;">
                    <i class="fa-solid fa-grip-vertical" style="color:var(--text-muted); margin-right:6px;"></i> ${escHtml(f.text)}
                  </div>
                `).join("")}
              </div>
            </div>

            <!-- Right: ICF Matrix zones -->
            <div style="display:flex; flex-direction:column; gap:16px;">
              <div class="icf-matrix-grid" style="grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:12px;">
                
                <!-- Zone 1: Health Condition -->
                <div class="glass-card icf-drop-zone" data-zone="health_condition" style="min-height:150px; padding:12px;">
                  <h4 style="font-size:0.85rem; font-weight:800; color:var(--accent-rose); border-bottom:1px solid rgba(255,255,255,0.05); padding-bottom:6px; margin-bottom:8px;">
                    <i class="fa-solid fa-notes-medical"></i> 健康狀況
                  </h4>
                  <div class="zone-mount-point" style="display:flex; flex-direction:column; gap:6px;">
                    ${state.icfSandboxFactors.filter(f => f.mappedZone === 'health_condition').map(f => `
                      <span class="spring-snapped" style="font-size:0.75rem; background:rgba(244,63,94,0.08); border:1px solid rgba(244,63,94,0.25); border-radius:4px; padding:4px 8px; color:var(--text-bright);">
                        <i class="fa-solid fa-circle-check" style="color:var(--accent-green);"></i> ${escHtml(f.text)}
                      </span>
                    `).join("")}
                  </div>
                </div>

                <!-- Zone 2: Body Functions -->
                <div class="glass-card icf-drop-zone" data-zone="body_functions" style="min-height:150px; padding:12px;">
                  <h4 style="font-size:0.85rem; font-weight:800; color:var(--accent-purple); border-bottom:1px solid rgba(255,255,255,0.05); padding-bottom:6px; margin-bottom:8px;">
                    <i class="fa-solid fa-stethoscope"></i> 身體功能與結構
                  </h4>
                  <div class="zone-mount-point" style="display:flex; flex-direction:column; gap:6px;">
                    ${state.icfSandboxFactors.filter(f => f.mappedZone === 'body_functions').map(f => `
                      <span class="spring-snapped" style="font-size:0.75rem; background:rgba(124,58,237,0.08); border:1px solid rgba(124,58,237,0.25); border-radius:4px; padding:4px 8px; color:var(--text-bright);">
                        <i class="fa-solid fa-circle-check" style="color:var(--accent-green);"></i> ${escHtml(f.text)}
                      </span>
                    `).join("")}
                  </div>
                </div>

                <!-- Zone 3: Activities -->
                <div class="glass-card icf-drop-zone" data-zone="activities" style="min-height:150px; padding:12px;">
                  <h4 style="font-size:0.85rem; font-weight:800; color:var(--accent-cyan); border-bottom:1px solid rgba(255,255,255,0.05); padding-bottom:6px; margin-bottom:8px;">
                    <i class="fa-solid fa-wheelchair"></i> 個人活動 (Capacity)
                  </h4>
                  <div class="zone-mount-point" style="display:flex; flex-direction:column; gap:6px;">
                    ${state.icfSandboxFactors.filter(f => f.mappedZone === 'activities').map(f => `
                      <span class="spring-snapped" style="font-size:0.75rem; background:rgba(6,182,212,0.08); border:1px solid rgba(6,182,212,0.25); border-radius:4px; padding:4px 8px; color:var(--text-bright);">
                        <i class="fa-solid fa-circle-check" style="color:var(--accent-green);"></i> ${escHtml(f.text)}
                      </span>
                    `).join("")}
                  </div>
                </div>

                <!-- Zone 4: Participation -->
                <div class="glass-card icf-drop-zone" data-zone="participation" style="min-height:150px; padding:12px;">
                  <h4 style="font-size:0.85rem; font-weight:800; color:var(--accent-green); border-bottom:1px solid rgba(255,255,255,0.05); padding-bottom:6px; margin-bottom:8px;">
                    <i class="fa-solid fa-briefcase"></i> 社會參與 (Performance)
                  </h4>
                  <div class="zone-mount-point" style="display:flex; flex-direction:column; gap:6px;">
                    ${state.icfSandboxFactors.filter(f => f.mappedZone === 'participation').map(f => `
                      <span class="spring-snapped" style="font-size:0.75rem; background:rgba(16,185,129,0.08); border:1px solid rgba(16,185,129,0.25); border-radius:4px; padding:4px 8px; color:var(--text-bright);">
                        <i class="fa-solid fa-circle-check" style="color:var(--accent-green);"></i> ${escHtml(f.text)}
                      </span>
                    `).join("")}
                  </div>
                </div>

                <!-- Zone 5: Environmental Factors -->
                <div class="glass-card icf-drop-zone" data-zone="environmental_factors" style="min-height:150px; padding:12px;">
                  <h4 style="font-size:0.85rem; font-weight:800; color:var(--accent-amber); border-bottom:1px solid rgba(255,255,255,0.05); padding-bottom:6px; margin-bottom:8px;">
                    <i class="fa-solid fa-building-columns"></i> 環境因素 (促進/阻礙)
                  </h4>
                  <div class="zone-mount-point" style="display:flex; flex-direction:column; gap:6px;">
                    ${state.icfSandboxFactors.filter(f => f.mappedZone === 'environmental_factors').map(f => `
                      <span class="spring-snapped" style="font-size:0.75rem; background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.25); border-radius:4px; padding:4px 8px; color:var(--text-bright);">
                        <i class="fa-solid fa-circle-check" style="color:var(--accent-green);"></i> ${escHtml(f.text)}
                      </span>
                    `).join("")}
                  </div>
                </div>

                <!-- Zone 6: Personal Factors -->
                <div class="glass-card icf-drop-zone" data-zone="personal_factors" style="min-height:150px; padding:12px;">
                  <h4 style="font-size:0.85rem; font-weight:800; color:var(--text-muted); border-bottom:1px solid rgba(255,255,255,0.05); padding-bottom:6px; margin-bottom:8px;">
                    <i class="fa-solid fa-user"></i> 個人背景因素
                  </h4>
                  <div class="zone-mount-point" style="display:flex; flex-direction:column; gap:6px;">
                    ${state.icfSandboxFactors.filter(f => f.mappedZone === 'personal_factors').map(f => `
                      <span class="spring-snapped" style="font-size:0.75rem; background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.15); border-radius:4px; padding:4px 8px; color:var(--text-bright);">
                        <i class="fa-solid fa-circle-check" style="color:var(--accent-green);"></i> ${escHtml(f.text)}
                      </span>
                    `).join("")}
                  </div>
                </div>

              </div>
            </div>

          </div>
        `}
      </div>
    `;

    // Attach Case Selector Event
    const caseSelector = document.getElementById("icf-case-selector");
    if (caseSelector) {
      caseSelector.addEventListener("change", (e) => {
        state.icfSandboxCaseId = e.target.value;
        state.icfSandboxFactors = null; // force reload factors
        renderICFTab(container);
      });
    }

    // Attach Reset Event
    document.getElementById("reset-icf-sandbox-btn").addEventListener("click", () => {
      state.icfSandboxFactors = null;
      renderICFTab(container);
    });

    if (isCompleted) {
      document.getElementById("btn-restart-sandbox").addEventListener("click", () => {
        state.icfSandboxFactors = null;
        renderICFTab(container);
      });
      return;
    }

    // Attach Drag, Drop & M10 Keyboard Roving Navigation Events
    const factorCards = Array.from(container.querySelectorAll(".icf-source-factor"));
    const zones = Array.from(container.querySelectorAll(".icf-drop-zone"));
    const zoneHeaders = zones.map((z, idx) => {
      const h = z.querySelector("h4");
      if (h) {
        h.classList.add("icf-zone-header-btn");
        h.setAttribute("role", "button");
        h.setAttribute("tabindex", idx === 0 ? "0" : "-1");
        h.setAttribute("data-activate", "");
        updateZoneAccessibleName(z, getICFCategoryChineseName(z.getAttribute("data-zone")));
      }
      return h;
    }).filter(Boolean);

    bindRovingNavigation(factorCards, "vertical");
    bindRovingNavigation(zoneHeaders, "horizontal");

    factorCards.forEach(card => {
      card.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("text/plain", card.id);
        state.icfSandboxSelectedTouchId = null;
      });

      card.addEventListener("click", () => {
        if (state.icfSandboxSelectedTouchId === card.id) {
          state.icfSandboxSelectedTouchId = null;
          renderICFTab(container);
        } else {
          state.icfSandboxSelectedTouchId = card.id;
          renderICFTab(container);
          const firstZoneHeader = container.querySelector(".icf-drop-zone h4");
          if (firstZoneHeader) firstZoneHeader.focus();
        }
      });

      card.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && state.icfSandboxSelectedTouchId) {
          e.preventDefault();
          state.icfSandboxSelectedTouchId = null;
          renderICFTab(container);
        }
      });
    });

    zones.forEach(zone => {
      const header = zone.querySelector("h4");
      if (header) {
        header.addEventListener("keydown", (e) => {
          if (e.key === "Escape" && state.icfSandboxSelectedTouchId) {
            e.preventDefault();
            state.icfSandboxSelectedTouchId = null;
            renderICFTab(container);
            const firstFactor = container.querySelector(".icf-source-factor");
            if (firstFactor) firstFactor.focus();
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
        const zoneType = zone.getAttribute("data-zone");
        evaluateICFSandboxMatch(factorId, zoneType, zone, container, e.clientX, e.clientY);
      });

      // Click zone or keyboard-activated zone header places selected factor
      zone.addEventListener("click", (e) => {
        if (state.icfSandboxSelectedTouchId) {
          const factorId = state.icfSandboxSelectedTouchId;
          const zoneType = zone.getAttribute("data-zone");
          state.icfSandboxSelectedTouchId = null; // consume
          evaluateICFSandboxMatch(factorId, zoneType, zone, container, e.clientX, e.clientY);
          const nextFactor = container.querySelector(".icf-source-factor") || container.querySelector("#btn-restart-sandbox");
          if (nextFactor) nextFactor.focus();
        }
      });
    });
  }
}

// Unified ICF Drop Match Checker & Evaluator
export function evaluateICFSandboxMatch(factorId, zoneType, zoneEl, container, clientX, clientY) {
  const factor = state.icfSandboxFactors.find(f => f.id === factorId);
  if (!factor) return;

  if (factor.type === zoneType) {
    // CORRECT MATCH
    factor.mappedZone = zoneType;
    state.icfSandboxScore += 10;
    
    // AI supervisor detailed encouraging logic review
    let feedback = "";
    if (factor.type === "health_condition") feedback = "這是醫療上的臨床病理診斷，它是整個 biopsychosocial 復康矩陣的起點。";
    else if (factor.type === "body_functions") feedback = "這是具體的生理結構與功能的受損（包括疼痛）。它會直接對個人的任務執行（活動）帶來阻力。";
    else if (factor.type === "activities") feedback = "這關乎個人在不受外界幫助下『能不能做到某件事（如打字、控車）』，即個體活動能力限制 (Capacity)。";
    else if (factor.type === "participation") feedback = "這是有關案主在『社會生活或工作崗位情境』中的真實投入程度 (Performance)。當它受阻時，我們必須介入。";
    else if (factor.type === "environmental_factors") feedback = "環境因素包含物理環境、改裝補貼、以及僱主對殘疾人士的態度。這是我們進行合理便利（Reasonable Accommodation）的最佳抓手。";
    else if (factor.type === "personal_factors") feedback = "案主的個人背景特性（如年齡、學歷、價值觀）並非健康問題，但卻是我們激發其改變動機的最佳切入點。";

    state.icfSandboxStatus = `【精準分類！】『${escHtml(factor.text)}』百分之百屬於『${getICFCategoryChineseName(zoneType)}』。${feedback}`;
    state.icfSandboxStatusType = "success";

    // Play spectacular particle burst!
    const targetX = clientX || window.innerWidth / 2;
    const targetY = clientY || window.innerHeight / 2;
    triggerConfetti(targetX, targetY + window.scrollY);

    // If sandbox completed, persist practice attempt (M12 / D26) & update theory progress
    if (state.icfSandboxFactors.every(f => f.mappedZone !== null)) {
      const selectedCase = state.cases.find(c => c.id === state.icfSandboxCaseId) || state.activeCase || state.cases[0];
      if (state.theoryProgress) {
        state.theoryProgress.icf.test = true;
        saveTheoryProgress();
      }
      persistPracticeAttempt({
        kind: "icf_sandbox",
        itemId: selectedCase.id,
        correct: true,
        score: state.icfSandboxScore,
        maxScore: state.icfSandboxFactors.length * 10
      }).then(() => checkAndUnlockAchievements("icf_expert"));
      state.icfSandboxStatus = `【大功告成！】恭喜同工完成${escHtml(selectedCase.name)}的全人 biopsychosocial 職業復康診斷！`;
    }

    renderICFTab(container);
  } else {
    // INCORRECT MATCH
    // Shaking neon red alert warning
    zoneEl.classList.add("shake-warning");
    setTimeout(() => zoneEl.classList.remove("shake-warning"), 550);

    let hint = "";
    if (factor.type === "health_condition") hint = "這項特徵屬於醫療上的疾病診斷本身。";
    else if (factor.type === "body_functions") hint = "這項特徵描述的是案主身體系統的生理損傷表現或慢性疼痛。";
    else if (factor.type === "activities") hint = "這屬於個人任務的『執行能力』，描述個體能否做到打字、控車、搬運重物等任務。";
    else if (factor.type === "participation") hint = "這涉及社會生活與工作崗位的『實際參與』受阻（如重投司機崗位、參與常規面試）。";
    else if (factor.type === "environmental_factors") hint = "這關乎外界環境的影響，如無障礙通道、僱主的態度、或是培訓局的課程和津貼支持。";
    else if (factor.type === "personal_factors") hint = "這屬於案主個人的背景特性、過往工作年資、或其對特定事物的內在信念與焦慮。";

    state.icfSandboxStatus = `【診斷校正提示】同工，『${escHtml(factor.text)}』不能歸入『${getICFCategoryChineseName(zoneType)}』中。提示：${hint}請重新審視並再次嘗試！`;
    state.icfSandboxStatusType = "error";

    renderICFTab(container); // refresh status banner
  }
}

// Helpers for ICF names
export function getICFCategoryChineseName(category) {
  if (category === "health_condition") return "健康狀況";
  if (category === "body_functions") return "身體功能與結構";
  if (category === "activities") return "個人活動 (Capacity)";
  if (category === "participation") return "社會參與 (Performance)";
  if (category === "environmental_factors") return "環境因素";
  if (category === "personal_factors") return "個人因素";
  return category;
}

/* ==========================================================================
   View 3: Case Arena (Catalog & Generator)
   ========================================================================== */
