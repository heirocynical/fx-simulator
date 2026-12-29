import { expect, test, type Page } from "@playwright/test";

declare global {
  interface Window {
    __canvasLabels: string[];
  }
}

const DATE_LEAK =
  /(?<![\d.])\d{4}(?!\d|\.\d)|\b(?:january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)\b/i;

async function recordCanvasLabels(page: Page) {
  await page.addInitScript(() => {
    window.__canvasLabels = [];
    const proto = CanvasRenderingContext2D.prototype;
    for (const method of ["fillText", "strokeText"] as const) {
      const original = proto[method];
      proto[method] = function (this: CanvasRenderingContext2D, ...args: Parameters<typeof original>) {
        window.__canvasLabels.push(String(args[0]));
        return original.apply(this, args);
      };
    }
  });
}

async function expectNoDates(page: Page) {
  const labels = await page.evaluate(() => window.__canvasLabels);
  expect(labels.some((label) => /^-\d+$/.test(label)), "Relative axis labels were drawn").toBe(true);
  const dom = await page.evaluate(() => {
    const attributes: string[] = [];
    for (const el of Array.from(document.querySelectorAll("*"))) {
      for (const attr of Array.from(el.attributes)) {
        if (
          attr.name.startsWith("aria-") ||
          ["title", "alt", "datetime", "data-date", "data-time", "data-timestamp"].includes(attr.name)
        ) {
          attributes.push(attr.value);
        }
      }
    }
    const inputs = Array.from(document.querySelectorAll("input, select, textarea")).map(
      (el) => (el as HTMLInputElement).value
    );
    return [document.title, document.body.textContent ?? "", ...attributes, ...inputs].join("\n");
  });
  expect(labels.join("\n")).not.toMatch(DATE_LEAK);
  expect(dom).not.toMatch(DATE_LEAK);
}

test.describe("practice game date privacy", () => {
  test("shows relative bars before reveal, preserves drawings, and shows dates after reveal", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1360, height: 1000 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await recordCanvasLabels(page);
    await page.goto("/#/practice", { waitUntil: "networkidle" });

    const overlay = page.getByTestId("drawing-overlay");
    await expect(page.getByText(/Dates stripped/)).toBeVisible();
    await expect(overlay.locator("xpath=..").locator("canvas").first()).toBeVisible();
    await overlay.scrollIntoViewIfNeeded();
    await expectNoDates(page);

    // Crosshair uses the same relative bar scale.
    let box = (await overlay.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.4);
    await expect
      .poll(() => page.evaluate(() => window.__canvasLabels.some((label) => /^Bar -?\d+/.test(label))))
      .toBe(true);
    await expectNoDates(page);

    // Drawings remain anchored to the bar and price under the pointer.
    await page.getByRole("button", { name: "Trend Line" }).click();
    box = (await overlay.boundingBox())!;
    const start = { x: box.width * 0.2, y: box.height * 0.6 };
    const end = { x: box.width * 0.55, y: box.height * 0.3 };
    await page.mouse.move(box.x + start.x, box.y + start.y);
    await page.mouse.down();
    await page.mouse.move(box.x + end.x, box.y + end.y, { steps: 6 });
    await page.mouse.up();

    const line = overlay.locator("[data-drawing-type='trendline'] line").first();
    await expect(line).toHaveCount(1);
    for (const [attr, value] of [
      ["x1", start.x],
      ["y1", start.y],
      ["x2", end.x],
      ["y2", end.y],
    ] as const) {
      await expect
        .poll(async () => Math.abs(Number(await line.getAttribute(attr)) - value))
        .toBeLessThan(attr.startsWith("x") ? box.width / 74 / 2 + 1 : 2);
    }

    const stored = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("fx-draw:game:"));
      return key ? { key, drawings: JSON.parse(localStorage.getItem(key) ?? "[]") } : null;
    });
    expect(stored).not.toBeNull();
    const anchors = stored!.drawings[0].anchors as { barIndex: number; price: number }[];
    expect(anchors[0].barIndex).toBeGreaterThanOrEqual(0);
    expect(anchors[1].barIndex).toBeGreaterThan(anchors[0].barIndex);
    expect(anchors[1].barIndex).toBeLessThan(60);
    expect(anchors[1].price).toBeGreaterThan(anchors[0].price);
    await expectNoDates(page);

    // Recreating the chart for a theme change must keep both labels and drawings intact.
    await page.getByRole("button", { name: /Switch to (light|dark) theme/i }).click();
    await expect(overlay.locator("[data-drawing-type='trendline']")).toHaveCount(1);
    await page.waitForTimeout(200);
    await expectNoDates(page);

    await page.evaluate(() => {
      window.__canvasLabels = [];
    });
    await page.getByRole("button", { name: /Reveal Future Candles/i }).click();
    await expect(page.getByRole("status")).toContainText(/Cutoff \d{4}-\d{2}-\d{2}/);
    await expect(page.getByText(/^As of /)).not.toContainText("shown after reveal");
    // After reveal, visible_dates switches the chart axis to real calendar dates
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.__canvasLabels.some((label) =>
            /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|20\d{2})\b/.test(label)
          )
        )
      )
      .toBe(true);
    await expect(overlay.locator("[data-drawing-type='trendline']")).toHaveCount(1);

    const after = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "[]"), stored!.key);
    expect(after[0].anchors).toEqual(anchors);

    await page.getByRole("button", { name: "Play Next Round" }).click();
    await expect(page.getByText(/Dates stripped/)).toBeVisible();
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      window.__canvasLabels = [];
    });
    box = (await overlay.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4);
    await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.42);
    await expect
      .poll(() => page.evaluate(() => window.__canvasLabels.some((label) => /^Bar -?\d+/.test(label))))
      .toBe(true);
    const nextText = await page.locator("body").textContent();
    expect(nextText).not.toMatch(DATE_LEAK);
    expect((await page.evaluate(() => window.__canvasLabels)).join("\n")).not.toMatch(DATE_LEAK);
  });

  test("strategy tester keeps calendar dates on its time axis", async ({ page }) => {
    await recordCanvasLabels(page);
    await page.goto("/#/tester", { waitUntil: "networkidle" });
    await expect(page.getByTestId("drawing-overlay")).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.__canvasLabels.some((label) =>
            /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|20\d{2})\b/.test(label)
          )
        )
      )
      .toBe(true);
    await expect(page.getByText(/Horizontal axis: bars relative/)).toHaveCount(0);
  });
});
