// RehabCounselor AI - Offline-First App Shell Service Worker (Part A + Step 2 Build-Time Precache)
const CACHE_VERSION = /* __PRECACHE_VERSION__ */ "v2-dev";
const CACHE_NAME = `rehab-counselor-shell-${CACHE_VERSION}`;
const PRECACHE_ASSETS = /* __PRECACHE_ASSETS__ */ [];
const CORE_SHELL_URLS = Array.from(new Set([
  "./",
  "./index.html",
  "./manifest.json",
  "./icon.svg",
  ...PRECACHE_ASSETS
]));

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(
        CORE_SHELL_URLS.map((assetUrl) =>
          fetch(new Request(assetUrl, { cache: "no-cache" }))
            .then((res) => (res && res.ok ? cache.put(assetUrl, res) : undefined))
            .catch(() => undefined)
        )
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (!req || req.method !== "GET") return;

  const url = new URL(req.url);
  // 嚴格只快取同源靜態殼層，絕不攔截外部 Gemini / MiniMax / CDN 請求
  if (url.origin !== self.location.origin) return;

  // HTML 導覽採用 Network-First：在線時取得最新雜湊入口並刷新快取，斷網時回退快取殼層
  if (req.mode === "navigate") {
    let navCacheWrite = Promise.resolve();
    const navResponse = fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          navCacheWrite = caches.open(CACHE_NAME)
            .then((cache) => cache.put("./index.html", copy))
            .catch(() => undefined);
        }
        return res;
      })
      .catch(() =>
        caches.match("./index.html", { ignoreVary: true })
          .then((cached) => cached || caches.match("./", { ignoreVary: true }))
      );
    event.respondWith(navResponse);
    event.waitUntil(navResponse.then(() => navCacheWrite, () => undefined));
    return;
  }

  // 同源靜態資源（hashed /assets/*、字型、SVG、JSON、SW 本身除外）採用 Cache-First
  if (url.pathname.endsWith("/sw.js")) return;

  let assetCacheWrite = Promise.resolve();
  const assetResponse = caches.match(req, { ignoreVary: true })
    .then((cached) => cached || caches.match(req.url, { ignoreVary: true }))
    .then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          assetCacheWrite = caches.open(CACHE_NAME)
            .then((cache) => cache.put(req, copy))
            .catch(() => undefined);
        }
        return res;
      });
    });
  event.respondWith(assetResponse);
  event.waitUntil(assetResponse.then(() => assetCacheWrite, () => undefined));
});
