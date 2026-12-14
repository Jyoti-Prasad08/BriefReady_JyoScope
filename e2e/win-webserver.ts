import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const PORT = Number(process.env.PORT ?? 3100);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const PROBE_URL = `${BASE_URL}/workspace`;
const STARTUP_TIMEOUT_MS = 120_000;

function isUrlReady(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 1500 }, (res) => {
      res.resume();
      resolve(res.statusCode !== undefined && res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });
}

function ensureProductionBuild(): void {
  const buildIdPath = path.resolve(process.cwd(), ".next", "BUILD_ID");
  if (fs.existsSync(buildIdPath)) return;

  const nextBin = path.resolve(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const result = spawnSync(process.execPath, [nextBin, "build"], {
    stdio: "inherit",
    env: process.env,
  });
  if (result.status !== 0) {
    throw new Error(`next build failed with exit code ${result.status ?? "unknown"}`);
  }
}

export default async function winWebServerSetup(): Promise<() => Promise<void>> {
  if (process.platform !== "win32") {
    return async () => {};
  }

  const reuseExisting = !process.env.CI;
  if (await isUrlReady(PROBE_URL)) {
    if (reuseExisting) {
      return async () => {};
    }
    throw new Error(
      `${PROBE_URL} is already in use and reuseExistingServer is false in CI.`
    );
  }

  ensureProductionBuild();

  const nextBin = path.resolve(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [nextBin, "start", "-p", String(PORT)], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      // Explicitly override any .env.local key so real-API E2E runs deterministically offline.
      GEMINI_API_KEY: "",
      GROQ_API_KEY: "",
      ALLOW_E2E_FAULT_INJECTION: "1",
    },
    stdio: "ignore",
    windowsHide: true,
  });

  let exitedEarly = false;
  let exitCode: number | null = null;
  child.once("exit", (code) => {
    exitedEarly = true;
    exitCode = code;
  });

  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (exitedEarly) {
      throw new Error(`next start exited early with code ${exitCode ?? "unknown"}`);
    }
    if (await isUrlReady(PROBE_URL)) {
      break;
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  if (!(await isUrlReady(PROBE_URL))) {
    child.kill();
    throw new Error(`Timed out waiting for ${PROBE_URL} after ${STARTUP_TIMEOUT_MS}ms`);
  }

  return async () => {
    if (exitedEarly || child.killed || !child.pid) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        try {
          process.kill(child.pid!);
        } catch {
          // ignore if already exited
        }
        resolve();
      }, 3000);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
      try {
        // Use Node's TerminateProcess directly on Windows instead of taskkill.exe.
        child.kill();
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });
  };
}
