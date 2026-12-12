// RehabCounselor AI - Playwright Real-Browser E2E Suite (Part A)
import { test, expect } from "@playwright/test";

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
    await page.locator('.nav-item[data-target="theory"]').click();
    await page.locator("#tab-btn-mi").click();
    await page.locator("#sub-tab-test").click();

    // Intentionally pick the advice/non-optimal option (badge-advice)
    const adviceCard = page.locator(".oars-option-card").filter({ has: page.locator(".badge-advice") }).first();
    await adviceCard.click();
    await expect(page.locator("#mi-next-btn")).toBeVisible();

    // Reload browser and confirm IndexedDB v2 surfaces wrong-item review mode
    await page.reload();
    await page.locator('.nav-item[data-target="theory"]').click();
    await page.locator("#tab-btn-mi").click();
    await page.locator("#sub-tab-test").click();

    await expect(page.locator("#toggle-mi-review-mode-btn")).toBeVisible();
  });

  test("6. True Offline PWA: reloads cleanly with network disabled after SW caches shell", async ({ page, context }) => {
    await page.goto("/");
    await page.waitForFunction(async () => {
      if (!("serviceWorker" in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      return !!reg.active;
    });
    // Ensure a controlled reload once so SW handles navigation & asset caching
    await page.reload();
    await expect(page.locator("#view-title")).toBeVisible();

    const offlineErrors = [];
    page.on("pageerror", (err) => offlineErrors.push(err.message));

    await context.setOffline(true);
    await page.reload();

    await expect(page.locator("#view-title")).toBeVisible();
    await expect(page.locator("#content-view-mount")).not.toBeEmpty();
    await expect(page.locator(".nav-item")).toHaveCount(6);
    expect(offlineErrors).toEqual([]);

    await context.setOffline(false);
  });
});
