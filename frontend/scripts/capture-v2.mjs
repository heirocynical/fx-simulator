#!/usr/bin/env node
/**
 * Captures design-v2-* screenshots against the LIVE FastAPI backend (:8000)
 * into /workspace/fx-simulator-preview/ without touching any older PNGs.
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";

const FRONTEND_DIR = path.resolve(import.meta.dirname, "..");
const OUT_DIR = process.env.CAPTURE_OUT_DIR || "/workspace/fx-simulator-preview";
const PORT = Number(process.env.CAPTURE_PORT || 4173);
const BASE_URL = "http://localhost:" + String(PORT);

fs.mkdirSync(OUT_DIR, { recursive: true });

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Timed out waiting for server at " + url);
}

await waitForServer("http://127.0.0.1:8000/health", 5000);

const server = spawn(
  "npx",
  ["vite", "preview", "--host", "localhost", "--port", String(PORT), "--strictPort"],
  { cwd: FRONTEND_DIR, stdio: "ignore" }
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
      hasTouch: width < 500,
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
    await page.waitForTimeout(450);
    if (beforeShot) {
      await beforeShot(page);
      if (fullPage) {
        await page.evaluate(() => window.scrollTo(0, 0));
      }
    }
    await page.waitForTimeout(400);

    const outPath = path.join(OUT_DIR, file);
    await page.screenshot({ path: outPath, fullPage });
    console.log("Captured", outPath);
    await context.close();
  }

  async function drawSampleAnnotations(page, includePath = false) {
    const overlay = page.getByTestId("drawing-overlay");
    const getBox = async () => {
      await overlay.scrollIntoViewIfNeeded();
      return await overlay.boundingBox();
    };

    // 1. Trend line (Signal Amber default)
    await page.keyboard.press("t");
    let b = await getBox();
    if (!b) return;
    await page.mouse.move(b.x + b.width * 0.16, b.y + b.height * 0.7);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.56, b.y + b.height * 0.34, { steps: 6 });
    await page.mouse.up();

    // 2. Horizontal S/R (dashed Sky) via style popover
    await page.getByRole("button", { name: "Line style and color" }).click();
    await page.getByRole("button", { name: "dashed" }).click();
    await page.getByRole("button", { name: "Color Sky" }).click();
    await page.getByRole("button", { name: "Horizontal S/R" }).click();
    b = await getBox();
    await page.mouse.click(b.x + b.width * 0.4, b.y + b.height * 0.46);

    // 3. Zone (solid Violet)
    await page.getByRole("button", { name: "Line style and color" }).click();
    await page.getByRole("button", { name: "solid" }).click();
    await page.getByRole("button", { name: "Color Violet" }).click();
    await page.getByRole("button", { name: "Zone" }).click();
    b = await getBox();
    await page.mouse.move(b.x + b.width * 0.25, b.y + b.height * 0.58);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.74, { steps: 5 });
    await page.mouse.up();

    if (includePath) {
      await page.getByRole("button", { name: "Line style and color" }).click();
      await page.getByRole("button", { name: "Color Amber" }).click();
      await page.getByRole("button", { name: "Predicted Path" }).click();
      b = await getBox();
      await page.mouse.move(b.x + b.width * 0.68, b.y + b.height * 0.52);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width * 0.78, b.y + b.height * 0.42, { steps: 4 });
      await page.mouse.move(b.x + b.width * 0.88, b.y + b.height * 0.3, { steps: 4 });
      await page.mouse.up();
    }
  }

  // 1. Home
  await captureRoute({ file: "design-v2-home-dark.png", hash: "#/", width: 1360, height: 900, theme: "dark" });

  // 2. Live Rates (168 instruments + 1d change + sparklines)
  await captureRoute({ file: "design-v2-live-rates-dark.png", hash: "#/rates", width: 1360, height: 900, theme: "dark", fullPage: false });
  await captureRoute({ file: "design-v2-live-rates-light.png", hash: "#/rates", width: 1360, height: 900, theme: "light", fullPage: false });

  // 3. Strategy Tester, Monte Carlo, Paper Trading
  await captureRoute({ file: "design-v2-strategy-tester-dark.png", hash: "#/tester", width: 1360, height: 900, theme: "dark" });
  await captureRoute({ file: "design-v2-montecarlo-dark.png", hash: "#/tester?tab=montecarlo", width: 1360, height: 900, theme: "dark" });
  await captureRoute({ file: "design-v2-paper-dark.png", hash: "#/tester?tab=paper", width: 1360, height: 900, theme: "dark" });

  // 4. Practice Game (drawing dark/light + reveal with real dates + progress)
  await captureRoute({
    file: "design-v2-chart-game-drawing-dark.png",
    hash: "#/practice",
    width: 1360,
    height: 900,
    theme: "dark",
    beforeShot: async (page) => {
      await drawSampleAnnotations(page, true);
    },
  });
  await captureRoute({
    file: "design-v2-chart-game-drawing-light.png",
    hash: "#/practice",
    width: 1360,
    height: 900,
    theme: "light",
    beforeShot: async (page) => {
      await drawSampleAnnotations(page, true);
    },
  });
  await captureRoute({
    file: "design-v2-chart-game-reveal-dark.png",
    hash: "#/practice",
    width: 1360,
    height: 900,
    theme: "dark",
    beforeShot: async (page) => {
      await drawSampleAnnotations(page, true);
      await page.getByRole("button", { name: /Reveal Future Candles/i }).click();
      await page.waitForSelector('[role="status"]');
      await page.waitForTimeout(450);
    },
  });
  await captureRoute({ file: "design-v2-progress-dark.png", hash: "#/practice?view=progress", width: 1360, height: 900, theme: "dark" });

  // 5. Docs (Economic Calendar GFM table + Market Drivers nav)
  await captureRoute({ file: "design-v2-docs-dark.png", hash: "#/learn/09-economic-calendar", width: 1360, height: 900, theme: "dark", fullPage: false });

  // 6. Command Palette open
  await captureRoute({
    file: "design-v2-command-palette-dark.png",
    hash: "#/practice",
    width: 1360,
    height: 900,
    theme: "dark",
    fullPage: false,
    beforeShot: async (page) => {
      await page.keyboard.press("Control+k");
      await page.waitForSelector('[role="dialog"]');
    },
  });

  // 7. Mobile (dark + light)
  await captureRoute({ file: "design-v2-mobile-dark.png", hash: "#/", width: 390, height: 844, theme: "dark" });
  await captureRoute({ file: "design-v2-mobile-light.png", hash: "#/", width: 390, height: 844, theme: "light" });

  await browser.close();
} finally {
  server.kill("SIGTERM");
}
