import { defineConfig } from "@playwright/test";

// Ensure local E2E loopback requests never route through ambient HTTP_PROXY variables
delete process.env.HTTP_PROXY;
delete process.env.HTTPS_PROXY;
delete process.env.http_proxy;
delete process.env.https_proxy;

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: "http://127.0.0.1:4173",
    serviceWorkers: "allow",
    viewport: { width: 1280, height: 800 },
    launchOptions: {
      args: ["--no-proxy-server"]
    }
  },
  projects: [
    {
      name: "chromium",
      use: process.env.CI
        ? { browserName: "chromium" }
        : { browserName: "chromium", channel: "chrome" }
    }
  ],
  webServer: {
    command: "npx vite preview --port 4173 --strictPort --host 127.0.0.1",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: false,
    timeout: 20_000
  }
});
