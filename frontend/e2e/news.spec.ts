import { expect, test } from "@playwright/test";

test.describe("market news", () => {
  test("news page filters persist in the URL", async ({ page }) => {
    await page.goto("/#/news", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Market News" })).toBeVisible();
    await expect(page.getByTestId("news-events")).toBeVisible();
    await expect(page.getByTestId("news-sources")).toBeVisible();

    await page.getByRole("button", { name: "XAU", exact: true }).click();
    await expect(page).toHaveURL(/instrument=XAU/);

    await page.getByRole("combobox", { name: "Impact" }).selectOption("high");
    await expect(page).toHaveURL(/impact=high/);

    await page.getByRole("combobox", { name: "Category" }).selectOption("central_bank");
    await expect(page).toHaveURL(/category=central_bank/);

    await page.getByRole("searchbox", { name: "Search headlines" }).fill("gold");
    await expect(page).toHaveURL(/q=gold/);

    const external = page.locator('a[target="_blank"]').first();
    if (await external.count()) {
      await expect(external).toHaveAttribute("rel", /noopener/);
      await expect(external).toHaveAttribute("rel", /noreferrer/);
    }
  });

  test("rates board shows the news rail and tester shows pair headlines", async ({ page }) => {
    await page.goto("/#/rates", { waitUntil: "networkidle" });
    await expect(page.getByTestId("news-rail")).toBeVisible();

    await page.goto("/#/tester?pair=XAUUSD", { waitUntil: "networkidle" });
    const headlines = page.getByTestId("pair-headlines");
    await expect(headlines).toBeVisible();
    await expect(headlines).toContainText("XAUUSD");
  });

  test("news error state offers retry when the feed fails", async ({ page }) => {
    await page.route("**/openapi.json", async (route) => {
      const response = await route.fetch();
      const spec = await response.json();
      spec.paths = { ...(spec.paths ?? {}), "/api/news": { get: {} } };
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(spec),
      });
    });
    await page.route("**/api/news**", (route) =>
      route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ detail: "boom" }) })
    );
    await page.goto("/#/news", { waitUntil: "networkidle" });
    await expect(page.getByRole("alert")).toContainText(/HTTP 500|Could not load news/i);
    await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  });

  test("practice game does not show news before reveal", async ({ page }) => {
    await page.goto("/#/practice", { waitUntil: "networkidle" });
    await expect(page.getByText(/Dates stripped/)).toBeVisible();
    await expect(page.getByTestId("news-rail")).toHaveCount(0);
    await expect(page.getByTestId("news-events")).toHaveCount(0);
    await expect(page.getByTestId("pair-headlines")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /Market news/i })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /Upcoming high-impact events/i })).toHaveCount(0);
  });
});
