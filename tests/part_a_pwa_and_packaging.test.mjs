// RehabCounselor AI - Part A PWA, Localized Assets, MIT License & CI Guard Tests
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("Part A: MIT LICENSE exists at repo root with valid copyright & permission text", () => {
  const lic = fs.readFileSync(path.join(ROOT, "LICENSE"), "utf8");
  assert.match(lic, /MIT License/);
  assert.match(lic, /Permission is hereby granted, free of charge/);
});

test("Part A: index.html uses local FontAwesome (CSS import), PWA manifest & icon without cdnjs CDN", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "index.css"), "utf8");
  assert.doesNotMatch(html, /cdnjs\.cloudflare\.com/);
  assert.match(html, /<link\s+rel="manifest"\s+href="\.\/manifest\.json">/);
  assert.match(html, /<link\s+rel="icon"\s+type="image\/svg\+xml"\s+href="\.\/icon\.svg">/);
  assert.match(css, /@import\s+"@fortawesome\/fontawesome-free\/css\/all\.min\.css"/);
});

test("Part A: public/manifest.json & public/icon.svg are valid and complete", () => {
  const manifestRaw = fs.readFileSync(path.join(ROOT, "public/manifest.json"), "utf8");
  const manifest = JSON.parse(manifestRaw);
  assert.equal(manifest.lang, "zh-Hant-HK");
  assert.equal(manifest.display, "standalone");
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 1);
  assert.equal(manifest.icons[0].src, "./icon.svg");

  const svg = fs.readFileSync(path.join(ROOT, "public/icon.svg"), "utf8");
  assert.match(svg, /<svg[^>]+viewBox="0 0 512 512"/);
});

test("Part A: public/sw.js skips non-GET and cross-origin API requests", () => {
  const sw = fs.readFileSync(path.join(ROOT, "public/sw.js"), "utf8");
  assert.match(sw, /req\.method\s*!==\s*"GET"/);
  assert.match(sw, /url\.origin\s*!==\s*self\.location\.origin/);
  assert.match(sw, /caches\.match/);
});

test("Part A: src/main.js registers ./sw.js cleanly on window load", () => {
  const main = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  assert.match(main, /serviceWorker\.register\(["']\.\/sw\.js["']\)/);
});

test("Part A: vercel.json tightens CSP (no cdnjs, worker-src 'self') and sets no-cache on /sw.js", () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  const swHeaderBlock = vercel.headers.find((h) => h.source === "/sw.js");
  assert.ok(swHeaderBlock, "/sw.js cache header rule must exist");
  assert.match(swHeaderBlock.headers[0].value, /no-cache/);

  const globalBlock = vercel.headers.find((h) => h.source === "/(.*)");
  const csp = globalBlock.headers.find((h) => h.key === "Content-Security-Policy").value;
  assert.doesNotMatch(csp, /cdnjs\.cloudflare\.com/);
  assert.match(csp, /worker-src 'self'/);
});
