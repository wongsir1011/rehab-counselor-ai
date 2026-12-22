// RehabCounselor AI - Playwright Real-Browser E2E Suite (Part A)
import { test, expect } from "@playwright/test";
import fs from "node:fs";

test.describe("RehabCounselor AI E2E Verification", () => {
  test("1. App boots cleanly with local FontAwesome, PWA manifest & Service Worker", async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/");
    await expect(page.locator("#view-title")).toBeVisible();
    await expect(page.locator("#content-view-mount")).not.toBeEmpty();

    // Verify no external FontAwesome CDN link remains and manifest is linked
    const cdnFaLinks = await page.locator('link[href*="cdnjs.cloudflare.com"]').count();
    expect(cdnFaLinks).toBe(0);
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "./manifest.json");

    // Verify FontAwesome local webfont CSS is active (pseudo-element computed content)
    const iconFontFamily = await page.locator("aside.sidebar .nav-item i").first().evaluate((el) => {
      return window.getComputedStyle(el).fontFamily;
    });
    expect(iconFontFamily.toLowerCase()).toContain("font awesome");

    // Wait for Service Worker registration & activation
    const swReady = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      return !!reg.active;
    });
    expect(swReady).toBe(true);
    expect(pageErrors).toEqual([]);
  });

  test("2. Skip-link focus, Light Theme toggle & Settings Gemini 3.5 model readability", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#view-title")).toBeVisible();

    // First Tab reaches skip-link
    await page.keyboard.press("Tab");
    const focusedClass = await page.evaluate(() => document.activeElement?.className || "");
    expect(focusedClass).toContain("skip-link");

    // Toggle to light theme
    await page.locator("#theme-toggle-btn").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

    // Navigate to settings and inspect #set-model & contrast
    await page.locator('.nav-item[data-target="settings"]').click();
    const modelSelect = page.locator("#set-model");
    await expect(modelSelect).toHaveValue("gemini-3.5-flash-lite");

    const styles = await modelSelect.evaluate((el) => {
      const cs = window.getComputedStyle(el);
      return { bg: cs.backgroundColor, color: cs.color };
    });
    expect(styles.bg).not.toBe("rgba(0, 0, 0, 0)");
    expect(styles.color).not.toBe("rgb(255, 255, 255)");
  });

  test("3. M10 Keyboard-Only ICF Sandbox classifies factors without prompt() or dragging", async ({ page }) => {
    let promptSeen = false;
    page.on("dialog", async (dialog) => {
      if (dialog.type() === "prompt") promptSeen = true;
      await dialog.dismiss();
    });

    await page.goto("/");
    await page.locator('.nav-item[data-target="theory"]').click();
    await page.locator("#tab-btn-icf").click();
    await page.locator("#sub-tab-test").click();

    const poolItems = page.locator("#icf-sandbox-pool .icf-source-factor");
    const countBefore = await poolItems.count();
    expect(countBefore).toBeGreaterThan(0);

    const firstItem = poolItems.first();
    const targetZone = await firstItem.getAttribute("data-type");

    // Select via keyboard Enter
    await firstItem.focus();
    await page.keyboard.press("Enter");
    await expect(firstItem).toHaveAttribute("aria-selected", "true");

    // Navigate to target ICF drop zone header via keyboard and place with Enter
    const zoneHeader = page.locator(`.icf-drop-zone[data-zone="${targetZone}"] h4`);
    await zoneHeader.focus();
    await page.keyboard.press("Enter");

    const countAfter = await poolItems.count();
    expect(countAfter).toBe(countBefore - 1);
    expect(promptSeen).toBe(false);
  });

  test("4. M11 Risk Case panel, offline scripted reply, unsaved guard & persisted coachHint in Analytics", async ({ page }) => {
    await page.goto("/");
    await page.locator('.nav-item[data-target="arena"]').click();

    // Filter to risk-disclosure cases
    await page.locator('.dossier-filter-badge[data-filter="risk"]').click();
    const cards = page.locator("#dossier-cards-grid .dossier-card");
    expect(await cards.count()).toBeGreaterThanOrEqual(2);
    await expect(cards.first().locator(".risk-disclosure-badge")).toBeVisible();

    // Enter roleplay room
    await cards.first().locator(".start-roleplay-trigger").click();
    await expect(page.locator("#rp-risk-escalation-mount .risk-escalation-panel[role='alert']")).toBeVisible();

    // Part B: Verify live ICF clues tray renders and 1-click capture writes into ICF notes tab
    const firstClueChip = page.locator("#rp-icf-clues-list .icf-clue-chip").first();
    await expect(firstClueChip).toBeVisible();
    const clueText = await firstClueChip.getAttribute("data-clue-text");
    await firstClueChip.click();
    await expect(firstClueChip).toHaveClass(/captured/);
    await page.locator("#note-tab-icf").click();
    await expect(page.locator("#rp-notes-box")).toHaveValue(new RegExp(clueText.slice(0, 6)));

    // Send one message in offline demo mode
    await page.locator("#rp-text-input").fill("你好，我聽到你最近承受很大壓力。");
    await page.locator("#rp-send-btn").click();

    // Wait for 1.5s offline scripted reply + supervisor hint (avoid matching temporary typing indicator)
    await expect(page.locator("#rp-send-btn")).toBeEnabled({ timeout: 6000 });
    await expect(page.locator("#rp-chat-history .bubble-ai")).toHaveCount(2);
    await expect(page.locator("#rp-chat-history .bubble-ai").nth(1)).not.toContainText("正低頭思考");
    await expect(page.locator("#rp-coach-feedback")).toContainText("風險評估優先");

    // Test unsaved-interview guard: dismiss confirm -> stays inside interview room
    let guardTriggered = false;
    page.once("dialog", async (dialog) => {
      guardTriggered = true;
      await dialog.dismiss();
    });
    await page.locator('.nav-item[data-target="dashboard"]').click();
    expect(guardTriggered).toBe(true);
    await expect(page.locator("#rp-text-input")).toBeVisible();

    // End session offline (accept confirm dialog) -> goes to honest no-evaluation completion screen
    page.once("dialog", async (dialog) => {
      await dialog.accept();
    });
    await page.locator("#rp-end-session-btn").click();
    await expect(page.locator("#rp-noeval-export-btn")).toBeVisible({ timeout: 5000 });
    await expect(page.locator("#rp-noeval-export-html-btn")).toBeVisible();

    // Open Analytics -> History Card -> Transcript & Notes tabs -> verify persisted coachHint, captured ICF clue & HTML export
    await page.locator('.nav-item[data-target="analytics"]').click();
    await page.locator(".history-card").first().click();
    await expect(page.locator("#popup-export-html-btn")).toBeVisible();
    await page.locator("#tab-popup-transcript").click();
    await expect(page.locator("#popup-content-transcript")).toContainText("當時 AI 督導提示");
    await page.locator("#tab-popup-notes").click();
    await expect(page.locator("#popup-content-notes")).toContainText(clueText.slice(0, 6));
  });

  test("5. M12 DB v2 practice_attempts persists wrong MI OARS item across page reload", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#view-title")).not.toHaveText("加載中...");
    await page.locator('.nav-item[data-target="theory"]').click();
    await page.locator("#tab-btn-mi").click();
    await page.locator("#sub-tab-test").click();

    // Intentionally pick the advice/non-optimal option (badge-advice)
    const adviceCard = page.locator(".oars-option-card").filter({ has: page.locator(".badge-advice") }).first();
    await adviceCard.click();
    await expect(page.locator("#mi-next-btn")).toBeVisible();

    // Reload browser and confirm IndexedDB v2 finishes hydrating and surfaces wrong-item review mode
    await page.reload();
    await expect(page.locator("#view-title")).not.toHaveText("加載中...");
    await page.locator('.nav-item[data-target="theory"]').click();
    await page.locator("#tab-btn-mi").click();
    await page.locator("#sub-tab-test").click();

    await expect(page.locator("#toggle-mi-review-mode-btn")).toBeVisible();
  });

  test("6. True Offline PWA: reloads & loads unvisited lazy route cleanly with network disabled after first-visit SW precache", async ({ page, context }) => {
    await page.goto("/");
    await page.waitForFunction(async () => {
      if (!("serviceWorker" in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      return !!reg.active && !!navigator.serviceWorker.controller;
    });
    await expect(page.locator("#view-title")).toBeVisible();

    const offlineErrors = [];
    page.on("pageerror", (err) => offlineErrors.push(err.message));

    // Go completely offline on first visit without ever opening Theory online
    await context.setOffline(true);
    await page.reload();

    await expect(page.locator("#view-title")).toBeVisible();
    await expect(page.locator("#content-view-mount")).not.toBeEmpty();
    await expect(page.locator(".nav-item")).toHaveCount(6);

    // Navigate to lazy-loaded Theory route while offline -> served directly from SW precache
    await page.locator('.nav-item[data-target="theory"]').click();
    await expect(page.locator("#tab-btn-icf")).toBeVisible({ timeout: 5000 });
    expect(offlineErrors).toEqual([]);

    await context.setOffline(false);
  });

  test("7. Phase 3 Gemini Native Audio: Settings selector contrast, offline gate, mocked MediaRecorder multimodal turn & Analytics audit", async ({ page, context }) => {
    // Part A: Settings selector dark/light readability & offline gate honesty
    await page.goto("/");
    await page.locator('.nav-item[data-target="settings"]').click();
    const voiceModeSelect = page.locator("#set-voice-input-mode");
    await expect(voiceModeSelect).toHaveValue("web-speech");

    await page.locator("#theme-toggle-btn").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(voiceModeSelect).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(voiceModeSelect).not.toHaveCSS("color", "rgb(255, 255, 255)");

    // Enter arena without API key and verify clicking Gemini Native Audio button does not fake/switch
    await page.locator('.nav-item[data-target="arena"]').click();
    await page.locator("#dossier-cards-grid .dossier-card .start-roleplay-trigger").first().click();
    await page.locator("#rp-voice-mode-gemini").click();
    await expect(page.locator("#rp-voice-status-text")).toContainText("金鑰");
    await expect(page.locator("#rp-voice-mode-webspeech")).toHaveAttribute("aria-pressed", "true");

    // Part B: Fresh page with mocked MediaRecorder, getUserMedia & Gemini inlineData route
    const audioPage = await context.newPage();
    const pageErrors = [];
    audioPage.on("pageerror", (err) => pageErrors.push(err.message));

    await audioPage.addInitScript(() => {
      localStorage.setItem("rehab_gemini_api_key", "AIzaFakeMultimodalTestKey");
      if (!navigator.mediaDevices) navigator.mediaDevices = {};
      navigator.mediaDevices.getUserMedia = async () => ({
        getTracks: () => [{ stop() {} }]
      });

      class MockMediaRecorder {
        constructor(stream, opts = {}) {
          this.stream = stream;
          this.mimeType = opts.mimeType || "audio/webm";
          this.state = "inactive";
          this.ondataavailable = null;
          this.onstop = null;
          this.onerror = null;
        }
        static isTypeSupported(mime) {
          return mime === "audio/webm;codecs=opus" || mime === "audio/webm";
        }
        start() {
          this.state = "recording";
        }
        stop() {
          this.state = "inactive";
          const bytes = new Uint8Array(512);
          bytes[0] = 0x1a;
          bytes[1] = 0x45;
          const chunk = new Blob([bytes], { type: this.mimeType });
          if (typeof this.ondataavailable === "function") {
            this.ondataavailable({ data: chunk });
          }
          setTimeout(() => {
            if (typeof this.onstop === "function") this.onstop();
          }, 20);
        }
      }
      window.MediaRecorder = MockMediaRecorder;
    });

    let sawInlineAudio = false;
    await audioPage.route("https://generativelanguage.googleapis.com/**", async (route) => {
      const reqBody = route.request().postDataJSON();
      const lastParts = reqBody?.contents?.[reqBody.contents.length - 1]?.parts || [];
      const inlinePart = lastParts.find((p) => p.inlineData);

      if (inlinePart) {
        sawInlineAudio = inlinePart.inlineData.mimeType === "audio/webm" && inlinePart.inlineData.data.length > 0;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        transcript: "阿強，我聽到你好擔心腰傷之後家庭嘅開支。",
                        vocalFeedback: {
                          tone: "溫和關懷",
                          pace: "節奏穩定，留白自然",
                          empathyWarmth: "高度接納",
                          observation: "開首放慢語速並停頓半秒，有助案主感到被理解。"
                        },
                        reply: "係啊…屋企仲有兩老要睇住，我真係好驚搵唔到工。",
                        coachHint: "同理反映準確，語氣溫暖穩重。建議下一步深入探索佢最想維持嘅家庭角色。",
                        icfClues: [{ domain: "environmental_factors", text: "需照顧家中兩位長者並承擔經濟壓力" }]
                      })
                    }
                  ]
                }
              }
            ]
          })
        });
        return;
      }

      // Report generation turn
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      scores: { empathy: 88, changeTalk: 80, actFlexibility: 82, icfAccuracy: 78, actionPlanning: 76 },
                      summary: "廣東話口語自然流暢，語氣溫和且有效反映案主家庭顧慮。"
                    })
                  }
                ]
              }
            }
          ]
        })
      });
    });

    await audioPage.goto("/");
    await audioPage.locator('.nav-item[data-target="arena"]').click();
    await audioPage.locator("#dossier-cards-grid .dossier-card .start-roleplay-trigger").first().click();

    await audioPage.locator("#rp-voice-mode-gemini").click();
    await expect(audioPage.locator("#rp-voice-mode-gemini")).toHaveAttribute("aria-pressed", "true");

    // Start recording, wait >= 450ms for minimum duration guard, then stop & submit
    await audioPage.locator("#rp-voice-mic-btn").click();
    await expect(audioPage.locator("#rp-voice-timer")).toBeVisible();
    await expect(audioPage.locator("#rp-voice-cancel-btn")).toBeVisible();
    await audioPage.waitForTimeout(480);
    await audioPage.locator("#rp-voice-mic-btn").click();

    await expect(audioPage.locator("#rp-chat-history .bubble-user")).toContainText("阿強，我聽到你好擔心腰傷之後家庭嘅開支。", { timeout: 6000 });
    await expect(audioPage.locator("#rp-chat-history .bubble-user .bubble-audio-tag")).toBeVisible();
    await expect(audioPage.locator("#rp-vocal-feedback-section")).toBeVisible();
    await expect(audioPage.locator("#rp-vocal-feedback-body")).toContainText("溫和關懷");
    await expect(audioPage.locator("#rp-vocal-feedback-body")).toContainText("開首放慢語速");
    await expect(audioPage.locator("#rp-chat-history .bubble-ai").nth(1)).toContainText("兩老要睇住");
    expect(sawInlineAudio).toBe(true);

    // End session and verify vocalFeedback + audio tag persist in Analytics detail modal
    audioPage.once("dialog", async (dialog) => {
      await dialog.accept();
    });
    await audioPage.locator("#rp-end-session-btn").click();
    await expect(audioPage.locator("#rp-report-export-html-btn")).toBeVisible({ timeout: 6000 });

    await audioPage.locator('.nav-item[data-target="analytics"]').click();
    await audioPage.locator(".history-card").first().click();
    await audioPage.locator("#tab-popup-transcript").click();
    await expect(audioPage.locator("#popup-content-transcript .bubble-audio-tag")).toBeVisible();
    await expect(audioPage.locator("#popup-content-transcript")).toContainText("AI 聲學語氣評核");
    await expect(audioPage.locator("#popup-content-transcript")).toContainText("溫和關懷");
    expect(pageErrors).toEqual([]);
    await audioPage.close();
  });

  test("8. Phase 3 Item 4 Branch & Retry: report timeline branching, prefill, side-by-side comparison & Analytics branch launch", async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/");
    await page.locator('.nav-item[data-target="arena"]').click();
    // case_01 ("阿強") has 3 scripted offline turns
    await page.locator("#dossier-cards-grid .dossier-card .start-roleplay-trigger").first().click();

    // Complete 2 offline turns
    await page.locator("#rp-text-input").fill("第一回合：你好阿強，最近點呀？");
    await page.locator("#rp-send-btn").click();
    await expect(page.locator("#rp-send-btn")).toBeEnabled({ timeout: 6000 });
    await expect(page.locator("#rp-chat-history .bubble-ai")).toHaveCount(2);

    await page.locator("#rp-text-input").fill("第二回合：你應該快啲搵工啦。");
    await page.locator("#rp-send-btn").click();
    await expect(page.locator("#rp-send-btn")).toBeEnabled({ timeout: 6000 });
    await expect(page.locator("#rp-chat-history .bubble-ai")).toHaveCount(3);

    // End offline session -> verify turn timeline renders Turn 1 & Turn 2 branch triggers
    page.once("dialog", async (dialog) => {
      await dialog.accept();
    });
    await page.locator("#rp-end-session-btn").click();
    await expect(page.locator("#rp-report-branch-section")).toBeVisible({ timeout: 5000 });
    const branchBtns = page.locator("#rp-report-branch-section .btn-branch-retry");
    await expect(branchBtns).toHaveCount(2);

    // Branch from Turn 2
    await branchBtns.nth(1).click();
    await expect(page.locator("#view-title")).toContainText("分支重試（第 2 回合）");
    await expect(page.locator("#rp-branch-divider")).toBeVisible();
    await expect(page.locator("#rp-branch-panel")).toContainText("第二回合：你應該快啲搵工啦。");

    // Prior context bubbles rendered without requiring fresh submission
    await expect(page.locator("#rp-chat-history .bubble-branch-context")).toHaveCount(3);

    // Prefill original line and revise before submitting retried turn
    await page.locator("#rp-branch-prefill-btn").click();
    await expect(page.locator("#rp-text-input")).toHaveValue("第二回合：你應該快啲搵工啦。");
    await page.locator("#rp-text-input").fill("第二回合重試：我聽到你覺得搵工好大壓力，我哋先傾下你最擔心咩。");
    await page.locator("#rp-send-btn").click();
    await expect(page.locator("#rp-send-btn")).toBeEnabled({ timeout: 6000 });

    // Side-by-side comparison renders immediately after retried turn completes
    await expect(page.locator("#rp-branch-comparison-card")).toBeVisible();
    await expect(page.locator("#rp-branch-comparison-card")).toContainText("原版介入");
    await expect(page.locator("#rp-branch-comparison-card")).toContainText("分支重試");
    await expect(page.locator("#rp-branch-comparison-card")).toContainText("第二回合重試：我聽到你覺得搵工好大壓力");

    // End branch session -> verify persisted badge & comparison in Analytics, plus popup branch button
    page.once("dialog", async (dialog) => {
      await dialog.accept();
    });
    await page.locator("#rp-end-session-btn").click();
    await expect(page.locator("#rp-report-branch-section")).toBeVisible({ timeout: 5000 });

    await page.locator('.nav-item[data-target="analytics"]').click();
    await expect(page.locator(".history-card").first().locator(".history-branch-badge")).toBeVisible();
    await page.locator(".history-card").first().click();
    await page.locator("#tab-popup-transcript").click();
    await expect(page.locator("#popup-content-transcript #rp-branch-comparison-card")).toBeVisible();

    // Launch a new branch directly from Analytics history popup Turn 1
    await page.locator("#popup-content-transcript .popup-branch-retry-btn").first().click();
    await expect(page.locator("#view-title")).toContainText("分支重試（第 1 回合）");
    await expect(page.locator("#rp-branch-divider")).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test("9. Phase 3 Item 5 Web Crypto AES-GCM Vault: encrypted export modal, ciphertext check & wrong/right passphrase restore", async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/");
    await expect(page.locator("#view-title")).not.toHaveText("加載中...");

    // Seed one wrong MI OARS attempt so exported vault contains verifiable practiceAttempts data
    await page.locator('.nav-item[data-target="theory"]').click();
    await page.locator("#tab-btn-mi").click();
    await page.locator("#sub-tab-test").click();
    await page.locator(".oars-option-card").filter({ has: page.locator(".badge-advice") }).first().click();
    await expect(page.locator("#mi-next-btn")).toBeVisible();

    await page.locator('.nav-item[data-target="settings"]').click();
    await page.locator("#rp-vault-export-encrypted-btn").click();
    await expect(page.locator("#vault-passphrase-overlay")).toHaveClass(/show/);

    // Short passphrase validation error
    await page.locator("#vault-pass-input").fill("123");
    await page.locator("#vault-pass-confirm").fill("123");
    await page.locator("#vault-pass-submit-btn").click();
    await expect(page.locator("#vault-pass-error")).toBeVisible();

    // Passphrase mismatch validation error
    await page.locator("#vault-pass-input").fill("RehabPass1!");
    await page.locator("#vault-pass-confirm").fill("RehabPass2!");
    await page.locator("#vault-pass-submit-btn").click();
    await expect(page.locator("#vault-pass-error")).toContainText("不一致");

    // Valid passphrase -> downloads .enc.json file
    await page.locator("#vault-pass-input").fill("RehabSafe2026!");
    await page.locator("#vault-pass-confirm").fill("RehabSafe2026!");
    const downloadPromise = page.waitForEvent("download");
    await page.locator("#vault-pass-submit-btn").click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.enc\.json$/);

    const encPath = await download.path();
    const encRaw = fs.readFileSync(encPath, "utf8");
    const envelope = JSON.parse(encRaw);
    expect(envelope.format).toBe("rehab-counselor-encrypted-vault");
    expect(envelope.algorithm).toBe("AES-GCM");
    expect(envelope.kdf).toBe("PBKDF2");
    expect(encRaw).not.toContain("practiceAttempts");
    expect(encRaw).not.toContain("rehab_gemini_api_key");

    // Import the encrypted file -> wrong passphrase stays open with error; right passphrase succeeds
    await page.locator("#rp-vault-import-input").setInputFiles(encPath);
    await expect(page.locator("#vault-passphrase-overlay")).toHaveClass(/show/);

    await page.locator("#vault-pass-input").fill("WrongSecret999");
    await page.locator("#vault-pass-submit-btn").click();
    await expect(page.locator("#vault-pass-error")).toContainText("解密失敗");

    // Enter correct passphrase -> accept overwrite confirm + restore success alert
    page.on("dialog", async (dialog) => {
      await dialog.accept();
    });
    await page.locator("#vault-pass-input").fill("RehabSafe2026!");
    await page.locator("#vault-pass-submit-btn").click();
    await expect(page.locator("#vault-passphrase-overlay")).toBeHidden({ timeout: 8000 });
    expect(pageErrors).toEqual([]);
  });

  test("10. Phase 3 Item 6 Co-Learning workshop tools (hide/reveal, timer, projector focus) & tablet/mobile layouts", async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/");
    await expect(page.locator("#view-title")).not.toHaveText("加載中...");

    // Workshop tools in Co-Learning Studio
    await page.locator('.nav-item[data-target="co-learning"]').click();
    await expect(page.locator("#co-hide-answers-toggle")).toHaveAttribute("aria-pressed", "true");

    // Clicking an option in hide-answers mode records selection without spoiling explanation
    await page.locator(".co-option-btn").first().click();
    await expect(page.locator("#co-quiz-stage")).toContainText("小組已選（待揭曉）");
    await expect(page.locator("#co-quiz-stage")).not.toContainText("✅ 參考方向");
    await expect(page.locator("#co-quiz-feedback")).toBeHidden();
    await expect(page.locator("#co-reveal-answer-btn")).toBeVisible();

    // One-click reveal shows reference direction and explanation
    await page.locator("#co-reveal-answer-btn").click();
    await expect(page.locator("#co-quiz-stage")).toContainText("✅ 參考方向");
    await expect(page.locator("#co-quiz-feedback")).toBeVisible();

    // Timer preset 1 min -> start -> ticks down -> reset
    await page.locator('.co-timer-preset-btn[data-timer-sec="60"]').click();
    await expect(page.locator("#co-timer-display")).toHaveText("01:00");
    await page.locator("#co-timer-toggle-btn").click();
    await page.waitForTimeout(1150);
    await expect(page.locator("#co-timer-display")).not.toHaveText("01:00");
    await page.locator("#co-timer-reset-btn").click();
    await expect(page.locator("#co-timer-display")).toHaveText("01:00");

    // Projector focus hides right builder pane
    await page.locator("#co-projector-focus-btn").click();
    await expect(page.locator("#co-ai-builder-card")).toBeHidden();

    // Tablet Landscape (1024x768) split-pane & Mobile (390x844) single-column check in Roleplay Room
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.locator('.nav-item[data-target="arena"]').click();
    await page.locator("#dossier-cards-grid .dossier-card .start-roleplay-trigger").first().click();

    const tabletLayout = await page.evaluate(() => {
      const dlg = document.querySelector(".dialogue-panel").getBoundingClientRect();
      const side = document.querySelector(".coach-sidebar").getBoundingClientRect();
      return {
        dlgRight: dlg.right,
        sideLeft: side.left,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth
      };
    });
    expect(tabletLayout.sideLeft).toBeGreaterThanOrEqual(tabletLayout.dlgRight - 2);
    expect(tabletLayout.scrollWidth).toBeLessThanOrEqual(tabletLayout.innerWidth + 1);

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileLayout = await page.evaluate(() => {
      const dlg = document.querySelector(".dialogue-panel").getBoundingClientRect();
      const side = document.querySelector(".coach-sidebar").getBoundingClientRect();
      return {
        dlgBottom: dlg.bottom,
        sideTop: side.top,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth
      };
    });
    expect(mobileLayout.sideTop).toBeGreaterThanOrEqual(mobileLayout.dlgBottom - 2);
    expect(mobileLayout.scrollWidth).toBeLessThanOrEqual(mobileLayout.innerWidth + 1);
    expect(pageErrors).toEqual([]);
  });

  test("11. Step 2 Shared-Device sessionStorage API Key Mode & 1-Click Key Wipe", async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/");
    await page.locator('.nav-item[data-target="settings"]').click();
    await expect(page.locator("#set-key-storage-mode")).toBeVisible();

    await page.locator("#set-api-key").fill("AIzaSharedDeviceSessionKey");
    await page.locator("#set-key-storage-mode").selectOption("session");

    page.once("dialog", async (dialog) => {
      await dialog.accept();
    });
    await page.locator('#settings-form button[type="submit"]').click();

    await expect(page.locator("#api-status-badge")).toContainText("AI 在線模式");
    const storageCheck = await page.evaluate(() => ({
      localKey: localStorage.getItem("rehab_gemini_api_key"),
      sessionKey: sessionStorage.getItem("rehab_gemini_api_key"),
      mode: localStorage.getItem("rehab_key_storage_mode")
    }));
    expect(storageCheck.localKey).toBeNull();
    expect(storageCheck.sessionKey).toBe("AIzaSharedDeviceSessionKey");
    expect(storageCheck.mode).toBe("session");

    // Survives reload within the same tab, then 1-click wipe clears both storage tiers
    await page.reload();
    await expect(page.locator("#api-status-badge")).toContainText("AI 在線模式");
    await page.locator('.nav-item[data-target="settings"]').click();
    await expect(page.locator("#set-key-storage-mode")).toHaveValue("session");

    await page.locator("#btn-clear-api-keys").click();
    await expect(page.locator("#clear-keys-status")).toContainText("已徹底清除");
    await expect(page.locator("#api-status-badge")).toContainText("離線體驗模式");

    const afterClear = await page.evaluate(() => ({
      localKey: localStorage.getItem("rehab_gemini_api_key"),
      sessionKey: sessionStorage.getItem("rehab_gemini_api_key")
    }));
    expect(afterClear.localKey).toBeNull();
    expect(afterClear.sessionKey).toBeNull();
    expect(pageErrors).toEqual([]);
  });
});
