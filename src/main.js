// RehabCounselor AI - Vite ESM Application Entrypoint
import { registerViews, initApp, renderBootFailure } from "./core/router.js";
import { renderDashboard } from "./views/dashboardView.js";
import { renderTheoryHub } from "./views/theoryView.js";
import { renderCaseArena } from "./views/arenaView.js";
import { renderCoLearning } from "./views/coLearningView.js";
import { renderAnalytics } from "./views/analyticsView.js";
import { renderSettings } from "./views/settingsView.js";

registerViews({
  dashboard: renderDashboard,
  theory: renderTheoryHub,
  arena: renderCaseArena,
  "co-learning": renderCoLearning,
  analytics: renderAnalytics,
  settings: renderSettings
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
