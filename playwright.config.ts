import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 3100);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const IS_WINDOWS = process.platform === "win32";

const MATRIX = [
  {
    name: "desktop-light",
    viewport: { width: 1440, height: 900 },
    colorScheme: "light" as const,
  },
  {
    name: "desktop-dark",
    viewport: { width: 1440, height: 900 },
    colorScheme: "dark" as const,
  },
  {
    name: "mobile-light",
    viewport: { width: 390, height: 844 },
    colorScheme: "light" as const,
  },
  {
    name: "mobile-dark",
    viewport: { width: 390, height: 844 },
    colorScheme: "dark" as const,
  },
];

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  projects: MATRIX.map((entry) => ({
    name: entry.name,
    use: {
      ...devices["Desktop Chrome"],
      viewport: entry.viewport,
      colorScheme: entry.colorScheme,
    },
  })),
  globalSetup: IS_WINDOWS ? "./e2e/win-webserver.ts" : undefined,
  webServer: IS_WINDOWS
    ? undefined
    : {
        command: `node ./node_modules/next/dist/bin/next start -p ${PORT}`,
        url: `${BASE_URL}/workspace`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
        env: {
          GEMINI_API_KEY: "",
          GROQ_API_KEY: "",
          ALLOW_E2E_FAULT_INJECTION: "1",
        },
      },
});
