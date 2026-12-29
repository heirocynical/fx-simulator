import { expect, test } from "@playwright/test";

const ROUTES = [
  { name: "Home", hash: "#/" },
  { name: "Live Rates", hash: "#/rates" },
  { name: "Strategy Tester Replay", hash: "#/tester" },
  { name: "Strategy Tester Monte Carlo", hash: "#/tester?tab=montecarlo" },
  { name: "Strategy Tester Paper Trading", hash: "#/tester?tab=paper" },
  { name: "Practice Game Drill", hash: "#/practice" },
  { name: "Practice Game Progress", hash: "#/practice?view=progress" },
  { name: "Market News", hash: "#/news" },
  { name: "Learning Library", hash: "#/learn" },
  { name: "Market Drivers", hash: "#/learn?category=Market+drivers" },
  { name: "Economic Calendar", hash: "#/learn/09-economic-calendar" },
  { name: "404 Not Found", hash: "#/does-not-exist" },
];

test.describe("fx-simulator E2E smoke & drawing suite", () => {
  test("every route renders with zero console errors and zero external requests", async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const externalRequests: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("request", (req) => {
      const url = req.url();
      if (
        !url.startsWith("http://127.0.0.1") &&
        !url.startsWith("http://localhost") &&
        !url.startsWith("data:") &&
        !url.startsWith("blob:")
      ) {
        externalRequests.push(url);
      }
    });

    for (const route of ROUTES) {
      await page.goto("/" + route.hash, { waitUntil: "networkidle" });
      await expect(page.locator("main h1")).toBeVisible();
    }

    expect(consoleErrors, "Console errors found").toEqual([]);
    expect(pageErrors, "Uncaught page errors found").toEqual([]);
    expect(externalRequests, "Unexpected external requests").toEqual([]);
  });

  test("no horizontal overflow at 320px viewport across core routes", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 680 });

    for (const route of ROUTES.slice(0, 10)) {
      await page.goto("/" + route.hash, { waitUntil: "networkidle" });
      await expect(page.locator("main h1")).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow, "Horizontal overflow on " + route.name).toBeLessThanOrEqual(1);
    }
  });

  test("theme toggle switches dark/light and persists across reload", async ({ page }) => {
    await page.goto("/#/", { waitUntil: "networkidle" });
    const initial = await page.evaluate(() => document.documentElement.dataset.theme);
    await page.getByRole("button", { name: /Switch to (light|dark) theme/i }).click();

    const toggled = await page.evaluate(() => document.documentElement.dataset.theme);
    expect(toggled).not.toBe(initial);

    await page.reload({ waitUntil: "networkidle" });
    const afterReload = await page.evaluate(() => document.documentElement.dataset.theme);
    expect(afterReload).toBe(toggled);
  });

  test("draws with mouse and touch emulation, persists across reload, then undoes and deletes", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 820 },
      hasTouch: true,
    });
    const page = await context.newPage();

    // Use Strategy Tester chart so storageKey is deterministic across reload
    await page.goto("/#/tester", { waitUntil: "networkidle" });
    const overlay = page.getByTestId("drawing-overlay");
    await expect(overlay).toBeVisible();

    // 1. Draw a Trend Line with mouse
    await page.getByRole("button", { name: "Trend Line" }).click();
    await overlay.scrollIntoViewIfNeeded();
    const b = (await overlay.boundingBox())!;
    expect(b).not.toBeNull();
    await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.65);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.55, b.y + b.height * 0.35, { steps: 6 });
    await page.mouse.up();
    await expect(overlay.locator("[data-drawing-type='trendline']")).toHaveCount(1);

    // 2. Draw a Horizontal S/R line with touch tap
    await page.getByRole("button", { name: "Horizontal S/R" }).click();
    await overlay.scrollIntoViewIfNeeded();
    const bTouch = (await overlay.boundingBox())!;
    await page.touchscreen.tap(bTouch.x + bTouch.width * 0.4, bTouch.y + bTouch.height * 0.5);
    await expect(overlay.locator("[data-drawing-type='hline']")).toHaveCount(1);

    // 3. Reload and verify persistence
    await page.reload({ waitUntil: "networkidle" });
    const overlayAfter = page.getByTestId("drawing-overlay");
    await expect(overlayAfter.locator("[data-drawing-id]")).toHaveCount(2);

    // 4. Select & Delete one drawing, then Undo to verify undo restores it
    await overlayAfter.scrollIntoViewIfNeeded();
    const box2 = (await overlayAfter.boundingBox())!;
    await page.mouse.click(box2.x + box2.width * 0.4, box2.y + box2.height * 0.5);
    await page.getByRole("button", { name: "Delete" }).click();
    await expect(overlayAfter.locator("[data-drawing-id]")).toHaveCount(1);

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(overlayAfter.locator("[data-drawing-id]")).toHaveCount(2);

    await context.close();
  });

  test("practice game draws predicted path and reveals with optional path grade", async ({
    page,
  }) => {
    await page.goto("/#/practice", { waitUntil: "networkidle" });
    const overlay = page.getByTestId("drawing-overlay");
    await expect(overlay).toBeVisible();
    await page.getByRole("button", { name: "Predicted Path" }).click();
    await overlay.scrollIntoViewIfNeeded();
    const b = (await overlay.boundingBox())!;
    await page.mouse.move(b.x + b.width * 0.68, b.y + b.height * 0.52);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.86, b.y + b.height * 0.34, { steps: 6 });
    await page.mouse.up();
    await expect(overlay.locator("[data-drawing-type='path']")).toHaveCount(1);

    await page.getByRole("button", { name: /Reveal Future Candles/i }).click();
    await expect(page.getByRole("status")).toContainText(/Prediction (Correct|Missed)/i);
    await expect(page.getByText(/Optional Predicted Path Grade/i)).toBeVisible();
  });
});
