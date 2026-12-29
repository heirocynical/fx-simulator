#!/usr/bin/env node
/**
 * Re-runnable Playwright screenshot capture for fx-simulator.
 * Saves 13 PNGs into /workspace/fx-simulator-preview/ (outside the git repo).
 *
 * Usage:
 *   npm run capture
 *   CAPTURE_OUT_DIR=/custom/dir npm run capture
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";

const WEB_DIR = path.resolve(import.meta.dirname, "..");
const OUT_DIR = process.env.CAPTURE_OUT_DIR || "/workspace/fx-simulator-preview";
const PORT = Number(process.env.CAPTURE_PORT || 4175);
const BASE_URL = "http://127.0.0.1:" + String(PORT);

fs.mkdirSync(OUT_DIR, { recursive: true });

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // keep waiting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Timed out waiting for preview server at " + url);
}

const server = spawn(
  "npx",
  ["vite", "preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"],
  { cwd: WEB_DIR, stdio: "ignore" }
);

try {
  await waitForServer(BASE_URL);

  const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    args: ["--no-sandbox", "--disable-gpu"],
  });

  async function captureRoute({ file, hash, width, height, theme, fullPage = true, beforeShot }) {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 2,
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    await page.addInitScript((t) => {
      try {
        localStorage.setItem("fx-sim-theme", t);
      } catch {
        // ignore
      }
    }, theme);

    await page.goto(BASE_URL + "/" + hash, { waitUntil: "networkidle" });
    await page.waitForSelector("main h1", { state: "visible" });
    if (beforeShot) {
      await beforeShot(page);
    }
    // Let canvas & Recharts settle
    await page.waitForTimeout(450);

    const outPath = path.join(OUT_DIR, file);
    await page.screenshot({ path: outPath, fullPage });
    console.log("Captured", outPath);
    await context.close();
  }

  // Dark mode (10 shots)
  await captureRoute({ file: "fx-home.png", hash: "#/", width: 1360, height: 900, theme: "dark" });
  await captureRoute({ file: "fx-rates-board.png", hash: "#/rates", width: 1360, height: 900, theme: "dark", fullPage: false });
  await captureRoute({ file: "fx-strategy-tester.png", hash: "#/tester", width: 1360, height: 900, theme: "dark" });
  await captureRoute({ file: "fx-monte-carlo.png", hash: "#/tester?tab=montecarlo", width: 1360, height: 900, theme: "dark" });
  await captureRoute({ file: "fx-paper-trading.png", hash: "#/tester?tab=paper", width: 1360, height: 900, theme: "dark" });
  await captureRoute({ file: "fx-practice-game.png", hash: "#/practice", width: 1360, height: 900, theme: "dark" });
  await captureRoute({
    file: "fx-practice-reveal.png",
    hash: "#/practice",
    width: 1360,
    height: 900,
    theme: "dark",
    beforeShot: async (page) => {
      await page.getByRole("button", { name: /Reveal Future Candles/i }).click();
      await page.waitForSelector('[role="status"]');
      await page.waitForTimeout(350);
    },
  });
  await captureRoute({ file: "fx-progress.png", hash: "#/practice?view=progress", width: 1360, height: 900, theme: "dark" });
  await captureRoute({ file: "fx-learn.png", hash: "#/learn", width: 1360, height: 900, theme: "dark" });
  await captureRoute({ file: "fx-mobile.png", hash: "#/", width: 390, height: 844, theme: "dark" });

  // Light mode (3 shots)
  await captureRoute({ file: "fx-home-light.png", hash: "#/", width: 1360, height: 900, theme: "light" });
  await captureRoute({ file: "fx-strategy-tester-light.png", hash: "#/tester", width: 1360, height: 900, theme: "light" });
  await captureRoute({ file: "fx-mobile-light.png", hash: "#/", width: 390, height: 844, theme: "light" });

  await browser.close();
} finally {
  server.kill("SIGTERM");
}
