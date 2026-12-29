#!/usr/bin/env node
/**
 * Re-runnable Playwright screenshot capture against the LIVE FastAPI backend (:8000).
 * Saves PNGs into /workspace/fx-simulator-preview/ without touching other files there.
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
      // wait
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Timed out waiting for server at " + url);
}

// Confirm live backend is reachable before capturing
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
    await page.waitForTimeout(450);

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

    // Trend line
    await page.getByRole("button", { name: "Trend Line" }).click();
    let b = await getBox();
    if (!b) return;
    await page.mouse.move(b.x + b.width * 0.16, b.y + b.height * 0.7);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.56, b.y + b.height * 0.34, { steps: 6 });
    await page.mouse.up();

    // Horizontal S/R (dashed amber)
    await page.getByRole("button", { name: "Horizontal S/R" }).click();
    await page.getByRole("button", { name: "dashed" }).click();
    await page.getByRole("button", { name: "Color Amber" }).click();
    b = await getBox();
    await page.mouse.click(b.x + b.width * 0.4, b.y + b.height * 0.46);

    // Zone (violet)
    await page.getByRole("button", { name: "Zone" }).click();
    await page.getByRole("button", { name: "solid" }).click();
    await page.getByRole("button", { name: "Color Violet" }).click();
    b = await getBox();
    await page.mouse.move(b.x + b.width * 0.25, b.y + b.height * 0.58);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.74, { steps: 5 });
    await page.mouse.up();

    if (includePath) {
      await page.getByRole("button", { name: "Predicted Path" }).click();
      await page.getByRole("button", { name: "Color Emerald" }).click();
      b = await getBox();
      await page.mouse.move(b.x + b.width * 0.68, b.y + b.height * 0.52);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width * 0.78, b.y + b.height * 0.42, { steps: 4 });
      await page.mouse.move(b.x + b.width * 0.88, b.y + b.height * 0.3, { steps: 4 });
      await page.mouse.up();
    }
  }

  // 1. Live Rates (dark + light)
  await captureRoute({ file: "live-rates-dark.png", hash: "#/rates", width: 1360, height: 900, theme: "dark", fullPage: false });
  await captureRoute({ file: "live-rates-light.png", hash: "#/rates", width: 1360, height: 900, theme: "light", fullPage: false });

  // 2. Strategy Tester (dark + light + drawing + paper)
  await captureRoute({ file: "strategy-tester-dark.png", hash: "#/tester", width: 1360, height: 900, theme: "dark" });
  await captureRoute({ file: "strategy-tester-light.png", hash: "#/tester", width: 1360, height: 900, theme: "light" });
  await captureRoute({
    file: "strategy-tester-drawing.png",
    hash: "#/tester",
    width: 1360,
    height: 900,
    theme: "dark",
    fullPage: false,
    beforeShot: async (page) => {
      await drawSampleAnnotations(page, false);
    },
  });
  await captureRoute({ file: "strategy-tester-paper-dark.png", hash: "#/tester?tab=paper", width: 1360, height: 900, theme: "dark" });

  // 3. Monte Carlo (dark)
  await captureRoute({ file: "montecarlo-dark.png", hash: "#/tester?tab=montecarlo", width: 1360, height: 900, theme: "dark" });

  // 4. Chart Game (dark + drawing dark/light + predicted path reveal + progress)
  await captureRoute({ file: "chart-game-dark.png", hash: "#/practice", width: 1360, height: 900, theme: "dark" });
  await captureRoute({
    file: "chart-game-drawing-dark.png",
    hash: "#/practice",
    width: 1360,
    height: 900,
    theme: "dark",
    beforeShot: async (page) => {
      await drawSampleAnnotations(page, true);
    },
  });
  await captureRoute({
    file: "chart-game-drawing-light.png",
    hash: "#/practice",
    width: 1360,
    height: 900,
    theme: "light",
    beforeShot: async (page) => {
      await drawSampleAnnotations(page, true);
    },
  });
  await captureRoute({
    file: "chart-game-predicted-path-reveal.png",
    hash: "#/practice",
    width: 1360,
    height: 900,
    theme: "dark",
    beforeShot: async (page) => {
      await drawSampleAnnotations(page, true);
      await page.getByRole("button", { name: /Reveal Future Candles/i }).click();
      await page.waitForSelector('[role="status"]');
      await page.waitForTimeout(350);
    },
  });
  await captureRoute({ file: "chart-game-progress-dark.png", hash: "#/practice?view=progress", width: 1360, height: 900, theme: "dark" });

  // 5. Docs (Learn + Market Drivers dark/light)
  await captureRoute({ file: "docs-dark.png", hash: "#/learn/09-economic-calendar", width: 1360, height: 900, theme: "dark" });
  await captureRoute({ file: "docs-market-drivers-dark.png", hash: "#/learn?category=Market+drivers", width: 1360, height: 900, theme: "dark" });
  await captureRoute({ file: "docs-market-drivers-light.png", hash: "#/learn?category=Market+drivers", width: 1360, height: 900, theme: "light" });

  // 6. Mobile (dark + light + mobile drawing)
  await captureRoute({ file: "mobile-dark.png", hash: "#/", width: 390, height: 844, theme: "dark" });
  await captureRoute({ file: "mobile-light.png", hash: "#/", width: 390, height: 844, theme: "light" });
  await captureRoute({
    file: "mobile-drawing.png",
    hash: "#/practice",
    width: 390,
    height: 844,
    theme: "dark",
    fullPage: false,
    beforeShot: async (page) => {
      const overlay = page.getByTestId("drawing-overlay");
      await page.getByRole("button", { name: "Trend Line" }).click();
      await overlay.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const b = await overlay.boundingBox();
      if (!b) return;
      await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.65);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width * 0.72, b.y + b.height * 0.35, { steps: 5 });
      await page.mouse.up();
      await overlay.locator("[data-drawing-type='trendline']").waitFor({ state: "attached" });
      await overlay.evaluate((el) => el.scrollIntoView({ block: "center" }));
    },
  });

  await browser.close();
} finally {
  server.kill("SIGTERM");
}
