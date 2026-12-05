// RehabCounselor AI - Phase 2 Design System, Light Theme & Single-Locale Automated Tests
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function walkJs(dir) {
  let out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out = out.concat(walkJs(full));
    else if (entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

test("Phase 2: index.css defines semantic surface & border tokens in both :root and [data-theme=\"light\"]", () => {
  const css = fs.readFileSync(path.join(ROOT, "index.css"), "utf8");
  const rootMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
  const lightMatch = css.match(/\[data-theme="light"\]\s*\{([\s\S]*?)\n\}/);
  assert.ok(rootMatch, ":root block must exist");
  assert.ok(lightMatch, '[data-theme="light"] block must exist');

  const requiredTokens = [
    "--surface-panel",
    "--surface-elevated",
    "--surface-subtle",
    "--surface-input",
    "--surface-input-focus",
    "--surface-code",
    "--surface-modal",
    "--surface-drawer",
    "--surface-projector",
    "--surface-card-front",
    "--surface-card-back",
    "--surface-bubble-ai-speaking",
    "--border-subtle",
    "--border-default",
    "--border-strong"
  ];
  for (const token of requiredTokens) {
    assert.ok(rootMatch[1].includes(token), `:root missing token ${token}`);
    assert.ok(lightMatch[1].includes(token), `[data-theme="light"] missing token ${token}`);
  }
});

test("Phase 2: Light-theme-breaking pitch-black !important overrides are removed from index.css", () => {
  const css = fs.readFileSync(path.join(ROOT, "index.css"), "utf8");
  assert.doesNotMatch(css, /\.co-projector-panel\s*\{[^}]*rgba\(\s*8\s*,\s*12\s*,\s*21/s);
  assert.doesNotMatch(css, /\.co-dialogue-segment-box\s*\{[^}]*rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\.55\s*\)\s*!important/s);
  assert.doesNotMatch(css, /#radar-recommendation-panel\s*\{[^}]*rgba\(\s*10\s*,\s*15\s*,\s*30/s);
  assert.doesNotMatch(css, /\.hud-log-stream\s*\{[^}]*rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\.55\s*\)\s*!important/s);
  assert.doesNotMatch(css, /\.chat-bubble\.bubble-ai\.is-speaking\s*\{[^}]*rgba\(\s*12\s*,\s*22\s*,\s*38/s);
  assert.match(css, /\.daily-usage-cap-input\s*\{[^}]*var\(--surface-input\)/s);
  assert.match(css, /\.popup-content\s*\{[^}]*var\(--surface-modal\)/s);
});

test("Phase 2: Zero dead state.locale === 'en' / 'zh-CN' branches remain across src/", () => {
  const files = walkJs(path.join(ROOT, "src"));
  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(
      src,
      /state\.locale\s*[!=]==/,
      `Dead locale branch found in ${path.relative(ROOT, file)}`
    );
  }
});

test("Phase 2: Views contain zero hardcoded dark or translucent-white inline backgrounds", () => {
  const viewFiles = walkJs(path.join(ROOT, "src/views"));
  for (const file of viewFiles) {
    const src = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(
      src,
      /background\s*:\s*(?:rgba\(\s*(?:0|10|15|17)\s*,|#0[0-9a-fA-F]{5}|rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*0\.0[1-9])/,
      `Hardcoded dark/white-alpha inline background found in ${path.relative(ROOT, file)}`
    );
  }
});

test("Phase 2: Clinical navigation labels replace legacy sci-fi/gaming titles in index.html & meta.json", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.match(html, /培訓總覽/);
  assert.match(html, /臨床理論學習/);
  assert.match(html, /個案實戰演練/);
  assert.match(html, /小組個案研討/);
  assert.match(html, /學習歷程分析/);

  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, "src/content/meta.json"), "utf8"));
  assert.equal(meta.translations["zh-HK"].synthesis_title, "自訂臨床個案生成器");
  assert.equal(meta.translations["zh-HK"].mystery_box_title, "每日隨機個案練習");
});
