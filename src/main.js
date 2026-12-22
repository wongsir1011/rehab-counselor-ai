// RehabCounselor AI - Vite ESM Application Entrypoint (Route-Level Code-Splitting)
import { registerViews, initApp, renderBootFailure } from "./core/router.js";
import { renderDashboard } from "./views/dashboardView.js";

registerViews({
  dashboard: renderDashboard,
  theory: { load: () => import("./views/theoryView.js").then((m) => m.renderTheoryHub) },
  arena: { load: () => import("./views/arenaView.js").then((m) => m.renderCaseArena) },
  "co-learning": { load: () => import("./views/coLearningView.js").then((m) => m.renderCoLearning) },
  analytics: { load: () => import("./views/analyticsView.js").then((m) => m.renderAnalytics) },
  settings: { load: () => import("./views/settingsView.js").then((m) => m.renderSettings) }
});

document.addEventListener("DOMContentLoaded", () => {
  initApp().catch((e) => {
    console.error("[RehabCounselor] 啟動失敗：", e);
    renderBootFailure(e);
  });
});

if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.debug("[RehabCounselor] Service Worker 註冊略過：", err);
    });
  });
}
