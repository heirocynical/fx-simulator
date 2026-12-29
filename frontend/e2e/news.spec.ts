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

  test("routine toggle persists in the URL and null impact reasons are hidden", async ({ page }) => {
    const newsRequests: URL[] = [];
    const calendarRequests: URL[] = [];
    const headers = { "access-control-allow-origin": "*" };
    const now = new Date().toISOString();
    const base = {
      source: "Test central bank",
      provider: "fed",
      url: "https://example.com/article",
      published_at: now,
      summary: null,
      instruments: [],
      currencies: ["USD"],
      sentiment_hint: { score: 0, label: "neutral", heuristic: true },
    };
    await page.route("**/api/news**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/news/calendar") {
        calendarRequests.push(url);
        await route.fulfill({
          contentType: "application/json",
          headers,
          body: JSON.stringify({
            range: "both",
            data_source: "FF calendar",
            stale: false,
            events: [],
            providers: [
              { provider: "forexfactory", status: "ok", note: "Holiday week: fewer releases expected." },
              { provider: "forexfactory_nextweek", status: "error", error: "HTTP 404" },
            ],
          }),
        });
        return;
      }
      if (url.pathname === "/api/news/sources") {
        await route.fulfill({ contentType: "application/json", headers, body: JSON.stringify({ sources: [] }) });
        return;
      }
      newsRequests.push(url);
      const items = [
        { ...base, id: "a", title: "Policy rate decision", category: "central_bank", impact: "high", impact_reason: "central bank rate decision", is_routine: false },
        { ...base, id: "b", title: "Gold market update", category: "commodities", impact: "low", impact_reason: null, is_routine: false },
        ...(url.searchParams.get("include_routine") === "true"
          ? [{ ...base, id: "c", title: "Routine auction schedule", category: "admin", impact: "low", impact_reason: null, is_routine: true }]
          : []),
      ];
      await route.fulfill({
        contentType: "application/json",
        headers,
        body: JSON.stringify({ data_source: "7 central-bank feeds + 3 market feeds + GDELT", items, providers: [] }),
      });
    });

    await page.goto("/#/news", { waitUntil: "networkidle" });
    const toggle = page.getByRole("switch", { name: /Show routine posts/ });
    await expect(toggle).not.toBeChecked();
    await expect(page.getByText("Source: 7 central-bank feeds + 3 market feeds + GDELT")).toBeVisible();
    await expect(page.getByText("Routine auction schedule")).toHaveCount(0);

    const withReason = page.locator("article").filter({ hasText: "Policy rate decision" });
    const withoutReason = page.locator("article").filter({ hasText: "Gold market update" });
    await expect(withReason).toContainText("Why it matters: central bank rate decision");
    await expect(withoutReason).toBeVisible();
    await expect(withoutReason).not.toContainText("Why it matters");

    await expect(page.getByTestId("news-events")).toContainText("Next week's calendar is not available yet");
    await expect(page.getByTestId("news-events")).toContainText("Holiday week: fewer releases expected.");
    expect(calendarRequests.at(-1)?.searchParams.get("range")).toBe("both");
    expect(newsRequests.at(-1)?.searchParams.get("limit")).toBe("200");
    expect(newsRequests.at(-1)?.searchParams.get("include_routine")).toBe("false");

    await toggle.focus();
    await page.keyboard.press("Space");
    await expect(toggle).toBeChecked();
    await expect(toggle).toBeFocused();
    await expect(page).toHaveURL(/include_routine=true/);
    await expect(page.getByText("Routine auction schedule")).toBeVisible();
    expect(newsRequests.at(-1)?.searchParams.get("include_routine")).toBe("true");

    await page.getByRole("combobox", { name: "Category" }).selectOption("admin");
    await expect(page).toHaveURL(/include_routine=true/);
    await page.reload({ waitUntil: "networkidle" });
    await expect(toggle).toBeChecked();
    await expect(page.getByText("Routine auction schedule")).toBeVisible();

    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await expect(page).not.toHaveURL(/include_routine=true/);
    await expect(page.getByText("Routine auction schedule")).toHaveCount(0);
  });

  test("metals backtest uses a suitable position size and explains zero-trade runs", async ({ page }) => {
    await page.goto("/#/tester?pair=EURUSD", { waitUntil: "networkidle" });
    const form = page.getByRole("form", { name: "Historical backtest parameters" });
    const run = form.getByRole("button", { name: "Run Historical Backtest" });
    const units = form.getByLabel("Notional Units");
    await expect(units).toHaveValue("10000");

    await form.getByLabel("Pair / Metal").selectOption("XAUUSD");
    await expect(units).toHaveValue("10");
    await run.click();
    await expect(page.getByRole("heading", { name: "XAUUSD (1d) · sma_crossover" })).toBeVisible();
    await expect(page.getByTestId("chart-trade-list")).toContainText("Long #1");
    await expect(page.getByTestId("backtest-empty")).toHaveCount(0);

    // 1000 ounces exceeds the available simulated capital.
    await units.fill("1000");
    await run.click();
    await expect(page.getByTestId("backtest-empty")).toContainText("No trades in this backtest");
    await expect(page.getByTestId("backtest-empty")).toContainText("Reduce Notional Units");
    await expect(page.getByText("0.0%", { exact: true })).toHaveCount(0);
  });

  test("tester chart lists grouped high and medium news and can include low impact", async ({ page }) => {
    await page.goto("/#/tester?pair=XAUUSD", { waitUntil: "networkidle" });
    const list = page.getByTestId("chart-news-list");
    await expect(list).toBeAttached();
    const before = (await list.locator("li").allTextContents()).join(" ");
    expect(before).not.toContain("highest impact low");
    expect(before).toMatch(/highest impact (high|medium)/);
    const total = (text: string) =>
      [...text.matchAll(/(\d+) news items?,/g)].reduce((sum, match) => sum + Number(match[1]), 0);
    await page.getByRole("checkbox", { name: "Show low-impact news on chart" }).check();
    await expect.poll(async () => total((await list.locator("li").allTextContents()).join(" "))).toBeGreaterThan(total(before));
  });
});
