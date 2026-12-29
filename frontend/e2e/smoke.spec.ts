import { expect, test } from "@playwright/test";

const ROUTES = [
  { name: "Home", hash: "#/" },
  { name: "Live Rates", hash: "#/rates" },
  { name: "Strategy Tester Replay", hash: "#/tester" },
  { name: "Strategy Tester Monte Carlo", hash: "#/tester?tab=montecarlo" },
  { name: "Strategy Tester Paper Trading", hash: "#/tester?tab=paper" },
  { name: "Practice Game Drill", hash: "#/practice" },
  { name: "Practice Game Progress", hash: "#/practice?view=progress" },
  { name: "Learning Library", hash: "#/learn" },
  { name: "404 Not Found", hash: "#/does-not-exist" },
];

test.describe("fx-simulator E2E smoke suite", () => {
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

    for (const route of ROUTES.slice(0, 8)) {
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
    const toggleBtn = page.getByRole("button", { name: /Switch to (light|dark) theme/i });
    await toggleBtn.click();

    const toggled = await page.evaluate(() => document.documentElement.dataset.theme);
    expect(toggled).not.toBe(initial);

    await page.reload({ waitUntil: "networkidle" });
    const afterReload = await page.evaluate(() => document.documentElement.dataset.theme);
    expect(afterReload).toBe(toggled);
  });

  test("practice game reveals hidden candles and updates feedback", async ({ page }) => {
    await page.goto("/#/practice", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /Chart-Reading Practice Game/i })).toBeVisible();
    await page.getByRole("button", { name: /Reveal Future Candles/i }).click();
    await expect(page.getByRole("status")).toContainText(/Prediction (Correct|Missed)/i);
  });
});
