import { defineConfig } from "vite";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const PRECACHE_EXT_RE = /\.(?:js|css|woff2|svg|json)$/i;

/**
 * Pure helper injecting build-specific cache version & precache asset list into sw.js.
 * Exported for deterministic unit testing even before `dist/` is built.
 */
export function buildSwWithPrecacheManifest(swTemplate, assetRelPaths, htmlContent = "") {
  const sortedAssets = Array.from(new Set(
    (Array.isArray(assetRelPaths) ? assetRelPaths : [])
      .filter((p) => typeof p === "string" && p.trim())
      .map((p) => (p.startsWith("./") ? p : `./${p.replace(/^\/+/, "")}`))
  )).sort();

  const digest = crypto
    .createHash("sha256")
    .update(String(htmlContent || ""))
    .update("\n")
    .update(sortedAssets.join("\n"))
    .digest("hex")
    .slice(0, 10);

  const versionTag = `v2-${digest}`;
  const replacedVersion = swTemplate.replace(
    /\/\*\s*__PRECACHE_VERSION__\s*\*\/\s*"[^"]*"/,
    JSON.stringify(versionTag)
  );
  const replacedAssets = replacedVersion.replace(
    /\/\*\s*__PRECACHE_ASSETS__\s*\*\/\s*\[\]/,
    JSON.stringify(sortedAssets, null, 2)
  );
  return { code: replacedAssets, version: versionTag, assets: sortedAssets };
}

function walkFiles(dir, baseDir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, baseDir));
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).split(path.sep).join("/");
      out.push(rel);
    }
  }
  return out;
}

function pwaOfflinePrecachePlugin() {
  let outDir = "dist";
  return {
    name: "rehab-pwa-offline-precache",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir || "dist");
    },
    closeBundle() {
      const swPath = path.join(outDir, "sw.js");
      if (!fs.existsSync(swPath)) return;
      const htmlPath = path.join(outDir, "index.html");
      const htmlContent = fs.existsSync(htmlPath) ? fs.readFileSync(htmlPath, "utf8") : "";
      const allRel = walkFiles(outDir, outDir);
      const assetRelPaths = allRel.filter((rel) => {
        if (rel === "sw.js" || rel.endsWith(".map")) return false;
        return PRECACHE_EXT_RE.test(rel);
      });
      const swTemplate = fs.readFileSync(swPath, "utf8");
      const { code } = buildSwWithPrecacheManifest(swTemplate, assetRelPaths, htmlContent);
      fs.writeFileSync(swPath, code, "utf8");
    }
  };
}

export default defineConfig({
  base: "./",
  plugins: [pwaOfflinePrecachePlugin()],
  build: {
    outDir: "dist",
    assetsDir: "assets",
    sourcemap: false,
    target: "es2022"
  },
  server: {
    port: 8000,
    strictPort: false
  }
});
