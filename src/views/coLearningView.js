// RehabCounselor AI - Local Projector Group Co-Learning Studio (Phase 3 Item 6 Enhanced)
import { MOCK_CO_LEARNING_CASES } from "../data/mockData.js";
import { generateCustomQuiz } from "../services/geminiService.js";
import { escHtml } from "../utils/sanitize.js";
import { state } from "../core/state.js";
import { AudioSynth } from "../core/audioSynth.js";
import { switchView } from "../core/router.js";
import {
  DEFAULT_DISCUSSION_PRESETS,
  formatCountdown,
  createDiscussionTimerState,
  tickDiscussionTimer,
  resolveFacilitatorAnswerState
} from "../core/classroomTools.js";

const hideModeRefreshListeners = new Set();

function clearCoTimer() {
  if (state.coTimerIntervalId) {
    clearInterval(state.coTimerIntervalId);
    state.coTimerIntervalId = null;
  }
}

export function renderCoLearning(container) {
  clearCoTimer();
  hideModeRefreshListeners.clear();
  const caseData = MOCK_CO_LEARNING_CASES[0]; // load default

  container.innerHTML = `
    <div id="co-studio-grid" class="grid-2col co-studio-grid${state.coProjectorFocus ? " co-projector-fullscreen-mode" : ""}" style="margin-bottom:24px; align-items:stretch;">
      <!-- Left pane: Standard Case study (Projector Mode & Workshop Facilitator Tools) -->
      <div class="glass-card co-projector-panel" style="display:flex; flex-direction:column; gap:20px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <span class="tag tag-purple" style="font-size:0.75rem; padding:4px 8px; font-weight:700;"><i class="fa-solid fa-desktop"></i> 大螢幕小組研討室</span>
          <h4 style="font-weight:800; color:var(--accent-cyan); font-size:0.8rem; letter-spacing:0.5px;">
            推薦：投影至大螢幕進行組員集體研討
          </h4>
        </div>

        <!-- Phase 3 Item 6: Workshop Facilitator Toolbar (Answer Reveal Toggle, Timer, Projector Focus) -->
        <div id="co-facilitator-toolbar" class="co-facilitator-toolbar" role="region" aria-label="課室帶領工具列">
          <div class="co-toolbar-group">
            <button type="button" id="co-hide-answers-toggle" class="co-tool-btn${state.coHideAnswers ? " active" : ""}" aria-pressed="${state.coHideAnswers ? "true" : "false"}">
              <i class="fa-solid ${state.coHideAnswers ? "fa-eye-slash" : "fa-eye"}" aria-hidden="true"></i>
              <span id="co-hide-answers-label">${state.coHideAnswers ? "隱藏答案（先討論後揭曉）" : "即時揭曉答案"}</span>
            </button>
            <button type="button" id="co-projector-focus-btn" class="co-tool-btn${state.coProjectorFocus ? " active" : ""}" aria-pressed="${state.coProjectorFocus ? "true" : "false"}">
              <i class="fa-solid ${state.coProjectorFocus ? "fa-compress" : "fa-expand"}" aria-hidden="true"></i>
              <span id="co-projector-focus-label">${state.coProjectorFocus ? "還原雙欄視圖" : "投影大字聚焦"}</span>
            </button>
          </div>

          <div class="co-timer-widget">
            <span class="co-timer-presets" role="group" aria-label="討論時間預設">
              ${DEFAULT_DISCUSSION_PRESETS.map((sec) => {
                const mins = Math.round(sec / 60);
                return `<button type="button" class="co-timer-preset-btn${sec === 180 ? " active" : ""}" data-timer-sec="${sec}">${mins} 分</button>`;
              }).join("")}
            </span>
            <span id="co-timer-display" class="co-timer-display" role="timer" aria-label="現場討論倒數計時">03:00</span>
            <button type="button" id="co-timer-toggle-btn" class="co-timer-ctrl-btn">開始計時</button>
            <button type="button" id="co-timer-reset-btn" class="co-timer-ctrl-btn">重設</button>
          </div>
          <span id="co-timer-status" class="co-timer-status" role="status" aria-live="polite"></span>
        </div>

        <h3 style="font-size:1.45rem; font-weight:900; color:var(--text-bright); line-height:1.4;">${escHtml(caseData.title)}</h3>
        <p style="font-size:0.95rem; color:var(--text-main); line-height:1.6; font-weight:600;">${escHtml(caseData.description)}</p>
        
        <div class="co-dialogue-segment-box">
          <h4 style="font-size:0.92rem; font-weight:900; color:var(--accent-cyan); margin-bottom:12px; display:flex; align-items:center; gap:6px;">
            <i class="fa-solid fa-quote-left"></i>
            輔導面談情境片段：
          </h4>
          <pre style="font-family:inherit; font-size:1.05rem; font-weight:700; color:var(--text-bright); white-space:pre-wrap; line-height:1.7; letter-spacing:0.3px; margin:0;">${escHtml(caseData.dialogue_segment)}</pre>
        </div>

        <!-- Co-learning Question mounting point -->
        <div id="co-quiz-stage" style="display:flex; flex-direction:column; gap:16px;"></div>
      </div>

      <!-- Right pane: AI Custom Quiz Builder -->
      <div id="co-ai-builder-card" class="glass-card" style="display:flex; flex-direction:column; gap:16px;">
        <h3 style="font-size:1.20rem; font-weight:800; color:var(--text-bright); display:flex; align-items:center; gap:8px;">
          <i class="fa-solid fa-wand-magic-sparkles" style="color:var(--accent-green);"></i>
          AI 研討題目生成器
        </h3>
        <p style="font-size:0.8rem; color:var(--text-muted); line-height:1.5;">
          輸入一段地道真實的案主抗拒/阻抗對話對白。利用 Google Gemini 智慧核心在 6 秒內進行剖析，動態生成一組包含參考方向、OARS 與 ACT 引導解析的多選研討題，供小組同步研討。
        </p>

        <div class="form-group" style="flex-grow:1; display:flex; flex-direction:column;">
          <label style="font-size:0.8rem; font-weight:700; color:var(--text-bright); margin-bottom:6px;">
            案主阻抗對白片段輸入
          </label>
          <textarea id="ai-quiz-input" placeholder="例如：我開左三十年小巴，依家半身中風，你叫我點樣報ERB課程，班後生仔實笑我慢啦，去黎都係嘥氣！" style="width:100%; flex-grow:1; min-height:140px; background:var(--nested-bg-dark); border:1px solid var(--card-border); border-radius:10px; padding:12px; color:var(--text-bright); font-family:inherit; font-size:0.85rem; resize:none; outline:none; transition:var(--transition-smooth);"></textarea>
        </div>

        <button class="btn btn-primary shimmer-btn" id="ai-quiz-generate-btn" style="width:100%; justify-content:center;">
          <i class="fa-solid fa-wand-magic-sparkles"></i> 注入特徵並生成研討題
        </button>

        <div id="ai-custom-quiz-stage" style="display:none; background:var(--nested-bg-medium); border:1px solid var(--card-border); border-radius:12px; padding:16px; margin-top:12px; animation:fadeIn 0.5s ease;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; border-bottom:1px solid var(--card-border); padding-bottom:8px;">
            <span class="tag tag-green">AI 合成題目艙已就緒</span>
            <button class="btn btn-circle" id="ai-custom-quiz-close" style="width:24px; height:24px; font-size:0.75rem; border:none; background:transparent;"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <div id="ai-custom-quiz-content"></div>
        </div>
      </div>
    </div>
  `;

  initFacilitatorToolbar(container);
  renderCoQuestion(0);

  // Setup Quiz Generator listener
  const generateBtn = container.querySelector("#ai-quiz-generate-btn");
  const inputArea = container.querySelector("#ai-quiz-input");
  const customQuizStage = container.querySelector("#ai-custom-quiz-stage");
  const customQuizContent = container.querySelector("#ai-custom-quiz-content");
  const closeCustomQuizBtn = container.querySelector("#ai-custom-quiz-close");

  closeCustomQuizBtn.addEventListener("click", () => {
    AudioSynth.playClick();
    customQuizStage.style.display = "none";
  });

  generateBtn.addEventListener("click", async () => {
    AudioSynth.playClick();
    const dialogueVal = inputArea.value.trim();
    if (!dialogueVal) {
      alert("請輸入一段案主對白片段！");
      return;
    }

    generateBtn.disabled = true;
    const originalText = generateBtn.innerHTML;
    generateBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> 正在剖析並生成...`;

    try {
      const quizData = await generateCustomQuiz(state.apiKey, state.selectedModel, dialogueVal);
      AudioSynth.playSuccess();
      customQuizStage.style.display = "block";
      renderCustomQuizQuestions(quizData, 0, customQuizContent);
    } catch (e) {
      AudioSynth.playError();
      alert(`生成題目失敗：${e.message}`);
    } finally {
      generateBtn.disabled = false;
      generateBtn.innerHTML = originalText;
    }
  });
}

function initFacilitatorToolbar(container) {
  const studioGrid = container.querySelector("#co-studio-grid");
  const hideBtn = container.querySelector("#co-hide-answers-toggle");
  const hideLabel = container.querySelector("#co-hide-answers-label");
  const focusBtn = container.querySelector("#co-projector-focus-btn");
  const focusLabel = container.querySelector("#co-projector-focus-label");

  if (hideBtn) {
    hideBtn.addEventListener("click", () => {
      AudioSynth.playClick();
      state.coHideAnswers = !state.coHideAnswers;
      hideBtn.classList.toggle("active", state.coHideAnswers);
      hideBtn.setAttribute("aria-pressed", state.coHideAnswers ? "true" : "false");
      const icon = hideBtn.querySelector("i");
      if (icon) icon.className = `fa-solid ${state.coHideAnswers ? "fa-eye-slash" : "fa-eye"}`;
      if (hideLabel) hideLabel.textContent = state.coHideAnswers ? "隱藏答案（先討論後揭曉）" : "即時揭曉答案";
      hideModeRefreshListeners.forEach((fn) => fn());
    });
  }

  if (focusBtn && studioGrid) {
    focusBtn.addEventListener("click", () => {
      AudioSynth.playClick();
      state.coProjectorFocus = !state.coProjectorFocus;
      studioGrid.classList.toggle("co-projector-fullscreen-mode", state.coProjectorFocus);
      focusBtn.classList.toggle("active", state.coProjectorFocus);
      focusBtn.setAttribute("aria-pressed", state.coProjectorFocus ? "true" : "false");
      const icon = focusBtn.querySelector("i");
      if (icon) icon.className = `fa-solid ${state.coProjectorFocus ? "fa-compress" : "fa-expand"}`;
      if (focusLabel) focusLabel.textContent = state.coProjectorFocus ? "還原雙欄視圖" : "投影大字聚焦";
    });
  }

  // Discussion countdown timer
  const timerDisplay = container.querySelector("#co-timer-display");
  const timerToggleBtn = container.querySelector("#co-timer-toggle-btn");
  const timerResetBtn = container.querySelector("#co-timer-reset-btn");
  const timerStatus = container.querySelector("#co-timer-status");
  const presetBtns = container.querySelectorAll(".co-timer-preset-btn[data-timer-sec]");

  let timerState = createDiscussionTimerState(180);

  const syncTimerUI = () => {
    if (timerDisplay) {
      timerDisplay.textContent = formatCountdown(timerState.remainingSec);
      timerDisplay.classList.toggle("timer-finished", timerState.finished);
    }
    if (timerToggleBtn) {
      timerToggleBtn.textContent = timerState.running ? "暫停計時" : (timerState.finished ? "計時已到" : "開始計時");
    }
  };

  presetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      AudioSynth.playClick();
      clearCoTimer();
      const sec = parseInt(btn.getAttribute("data-timer-sec"), 10) || 180;
      timerState = createDiscussionTimerState(sec);
      presetBtns.forEach((b) => b.classList.toggle("active", b === btn));
      if (timerStatus) timerStatus.textContent = `已設定現場討論時間：${Math.round(sec / 60)} 分鐘。`;
      syncTimerUI();
    });
  });

  if (timerToggleBtn) {
    timerToggleBtn.addEventListener("click", () => {
      AudioSynth.playClick();
      if (timerState.running) {
        clearCoTimer();
        timerState = { ...timerState, running: false };
        if (timerStatus) timerStatus.textContent = "討論計時已暫停。";
        syncTimerUI();
        return;
      }

      if (timerState.remainingSec <= 0) {
        timerState = createDiscussionTimerState(timerState.presetSec);
      }
      timerState = { ...timerState, running: true, finished: false };
      if (timerStatus) timerStatus.textContent = "現場討論計時進行中。";
      syncTimerUI();

      clearCoTimer();
      state.coTimerIntervalId = setInterval(() => {
        if (!document.getElementById("co-timer-display")) {
          clearCoTimer();
          return;
        }
        timerState = tickDiscussionTimer(timerState);
        syncTimerUI();
        if (timerState.finished) {
          clearCoTimer();
          AudioSynth.playWarning();
          if (timerStatus) timerStatus.textContent = "⏰ 小組討論時間到！可準備揭曉參考方向。";
        }
      }, 1000);
    });
  }

  if (timerResetBtn) {
    timerResetBtn.addEventListener("click", () => {
      AudioSynth.playClick();
      clearCoTimer();
      timerState = createDiscussionTimerState(timerState.presetSec);
      if (timerStatus) timerStatus.textContent = "討論計時已重設。";
      syncTimerUI();
    });
  }

  syncTimerUI();
}

/**
 * Shared workshop quiz binder supporting both "hide answers until reveal" and immediate feedback modes.
 */
function renderInteractiveWorkshopQuiz({
  mountEl,
  quiz,
  qIdx,
  headingIcon,
  headingPrefix,
  optionClass,
  revealBtnId,
  feedbackId,
  nextBtnId,
  wrapperPadding,
  onNext
}) {
  mountEl.innerHTML = `
    <div style="${wrapperPadding}">
      <h4 style="font-size:1.05rem; font-weight:800; color:var(--text-bright); margin-bottom:16px; line-height:1.5;">
        <i class="fa-solid ${headingIcon}" style="color:var(--accent-purple);"></i>
        ${escHtml(headingPrefix)} ${qIdx + 1}：${escHtml(quiz.question)}
      </h4>
      <div style="display:flex; flex-direction:column; gap:10px;">
        ${quiz.options.map((opt, idx) => `
          <button type="button" class="btn ${optionClass} projector-option" data-idx="${idx}" style="position:relative; text-align:left; justify-content:space-between; display:flex; align-items:center; width:100%; font-size:0.92rem; font-weight:700; padding:12px 18px; overflow:hidden; border-color:var(--border-default); transition:var(--transition-smooth);">
            <span class="poll-bg-bar" style="position:absolute; left:0; top:0; bottom:0; width:0%; background:var(--accent-purple); opacity:0.12; transition:width 0.8s cubic-bezier(0.1, 0.8, 0.2, 1); z-index:1;"></span>
            <span style="position:relative; z-index:2;">${String.fromCharCode(65 + idx)}. ${escHtml(opt)}</span>
            <span class="poll-percent-text" style="position:relative; z-index:2; font-family:monospace; font-size:0.82rem; opacity:0; transition:opacity 0.3s ease; color:var(--text-muted); font-weight:800;"></span>
          </button>
        `).join("")}
      </div>
      <div class="co-reveal-bar" style="margin-top:14px;">
        <button type="button" class="btn btn-primary" id="${revealBtnId}">
          <i class="fa-solid fa-eye" aria-hidden="true"></i> 一鍵揭曉參考方向與解析
        </button>
      </div>
      <div id="${feedbackId}" style="display:none; margin-top:16px; font-size:0.9rem; background:rgba(124,58,237,0.06); border-radius:8px; padding:16px; border-left:4px solid var(--accent-purple); line-height:1.6;"></div>
    </div>
  `;

  const btns = mountEl.querySelectorAll(`.${optionClass}`);
  const revealBtn = mountEl.querySelector(`#${revealBtnId}`);
  const fb = mountEl.querySelector(`#${feedbackId}`);

  let selectedIdx = null;
  let revealed = false;

  const syncAnswerPresentation = () => {
    const vis = resolveFacilitatorAnswerState({
      hideAnswersMode: state.coHideAnswers,
      selectedIdx,
      revealed
    });

    if (revealBtn) {
      revealBtn.hidden = !vis.showRevealButton;
    }

    btns.forEach((b, i) => {
      const percentText = b.querySelector(".poll-percent-text");
      if (vis.showCorrectHighlight) {
        if (i === quiz.correct) {
          b.style.borderColor = "var(--accent-green)";
          b.style.background = "rgba(16,185,129,0.08)";
          if (percentText) {
            percentText.textContent = "✅ 參考方向";
            percentText.style.color = "var(--accent-green)";
            percentText.style.opacity = "1";
          }
        } else if (i === selectedIdx) {
          b.style.borderColor = "var(--accent-rose)";
          b.style.background = "rgba(244,63,94,0.08)";
          if (percentText) {
            percentText.textContent = "已選";
            percentText.style.color = "var(--accent-rose)";
            percentText.style.opacity = "1";
          }
        } else {
          b.style.borderColor = "var(--border-subtle)";
          b.style.background = "";
          if (percentText) percentText.textContent = "";
        }
        b.disabled = true;
        b.style.cursor = "default";
      } else if (vis.selectionRecordedOnly) {
        if (i === selectedIdx) {
          b.style.borderColor = "var(--accent-cyan)";
          b.style.background = "rgba(6,182,212,0.1)";
          if (percentText) {
            percentText.textContent = "小組已選（待揭曉）";
            percentText.style.color = "var(--accent-cyan)";
            percentText.style.opacity = "1";
          }
        } else {
          b.style.borderColor = "var(--border-subtle)";
          b.style.background = "";
          if (percentText) percentText.textContent = "";
        }
        b.disabled = false;
        b.style.cursor = "pointer";
      } else {
        b.style.borderColor = "var(--border-default)";
        b.style.background = "";
        if (percentText) percentText.textContent = "";
        b.disabled = false;
        b.style.cursor = "pointer";
      }
    });

    if (vis.showExplanation && fb) {
      fb.style.display = "block";
      fb.innerHTML = `
        <strong>【小組引導解析】</strong>：${escHtml(quiz.explanation)}<br><br>
        <button type="button" class="btn btn-primary" id="${nextBtnId}">進入下一討論 <i class="fa-solid fa-arrow-right"></i></button>
      `;
      const nextBtn = fb.querySelector(`#${nextBtnId}`);
      if (nextBtn) {
        nextBtn.addEventListener("click", () => {
          AudioSynth.playClick();
          onNext();
        });
      }
    } else if (fb) {
      fb.style.display = "none";
    }
  };

  btns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (revealed) return;
      selectedIdx = parseInt(btn.getAttribute("data-idx"), 10);
      if (!state.coHideAnswers) {
        revealed = true;
        if (selectedIdx === quiz.correct) AudioSynth.playSuccess();
        else AudioSynth.playError();
      } else {
        AudioSynth.playClick();
      }
      syncAnswerPresentation();
    });
  });

  if (revealBtn) {
    revealBtn.addEventListener("click", () => {
      revealed = true;
      if (selectedIdx === null || selectedIdx === quiz.correct) AudioSynth.playSuccess();
      else AudioSynth.playError();
      syncAnswerPresentation();
    });
  }

  hideModeRefreshListeners.add(syncAnswerPresentation);
  syncAnswerPresentation();
}

export function renderCoQuestion(qIdx) {
  const stage = document.getElementById("co-quiz-stage");
  if (!stage) return;

  const caseData = MOCK_CO_LEARNING_CASES[0];
  const quiz = caseData.questions[qIdx];

  if (!quiz) {
    stage.innerHTML = `
      <div style="text-align:center; padding:24px 12px; background:rgba(16,185,129,0.06); border:1px dashed var(--accent-green); border-radius:10px;">
        <h4 style="color:var(--accent-green); font-size:1.1rem; font-weight:800; margin-bottom:6px;">🎉 小組研討圓滿完成！</h4>
        <p style="font-size:0.85rem; color:var(--text-main);">
          ${`小組已完成本教學個案的全部 ${caseData.questions.length} 道研討題。下一步是把同樣的技巧在【模擬輔導室】用廣東話講出來 —— 說出口與選出答案是兩回事。`}
        </p>
        <button class="btn btn-primary" id="co-go-arena-btn" style="margin-top:12px;">前往實戰 Arena</button>
      </div>
    `;
    document.getElementById("co-go-arena-btn").addEventListener("click", () => {
      AudioSynth.playClick();
      switchView("arena");
    });
    return;
  }

  renderInteractiveWorkshopQuiz({
    mountEl: stage,
    quiz,
    qIdx,
    headingIcon: "fa-question-circle",
    headingPrefix: "討論題",
    optionClass: "co-option-btn",
    revealBtnId: "co-reveal-answer-btn",
    feedbackId: "co-quiz-feedback",
    nextBtnId: "co-quiz-next-btn",
    wrapperPadding: "background:var(--surface-subtle); border-radius:10px; padding:20px; border:1px solid var(--card-border);",
    onNext: () => renderCoQuestion(qIdx + 1)
  });
}

export function renderCustomQuizQuestions(quizData, qIdx, container) {
  const quiz = quizData.questions[qIdx];
  if (!quiz) {
    container.innerHTML = `
      <div style="text-align:center; padding:16px; background:rgba(16,185,129,0.06); border:1px dashed var(--accent-green); border-radius:10px;">
        <h4 style="color:var(--accent-green); font-size:1rem; font-weight:800; margin-bottom:4px;">🎉 自訂研討題通關！</h4>
        <p style="font-size:0.78rem; color:var(--text-main);">太棒了！小組通過對自定義抗拒對白的多維度研討，加深了對輔導技巧的領悟。</p>
      </div>
    `;
    return;
  }

  renderInteractiveWorkshopQuiz({
    mountEl: container,
    quiz,
    qIdx,
    headingIcon: "fa-wand-magic-sparkles",
    headingPrefix: "研討題",
    optionClass: "ai-custom-opt-btn",
    revealBtnId: "ai-custom-reveal-btn",
    feedbackId: "ai-custom-quiz-feedback",
    nextBtnId: "ai-custom-next-btn",
    wrapperPadding: "display:flex; flex-direction:column; gap:8px;",
    onNext: () => renderCustomQuizQuestions(quizData, qIdx + 1, container)
  });
}
