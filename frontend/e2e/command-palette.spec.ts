import { expect, test } from "@playwright/test";

test.describe("command palette, shortcuts sheet & drawing toolbar hotkeys", () => {
  test("Cmd/Ctrl+K opens accessible command palette, filters, navigates and toggles theme", async ({
    page,
  }) => {
    await page.goto("/#/", { waitUntil: "networkidle" });
    await expect(page.locator("main h1")).toBeVisible();

    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Command palette" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("listbox")).toBeVisible();

    // Filter to XAUUSD and jump via keyboard Enter
    const input = dialog.getByRole("combobox");
    await expect(input).toBeFocused();
    await input.fill("XAUUSD");
    await expect(dialog.getByRole("option").first()).toContainText("XAUUSD");
    await page.keyboard.press("Enter");

    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/#\/tester\?pair=XAUUSD/);

    // Re-open and toggle theme via keyboard
    const beforeTheme = await page.evaluate(() => document.documentElement.dataset.theme);
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("combobox").fill("Theme");
    await page.keyboard.press("Enter");
    const afterTheme = await page.evaluate(() => document.documentElement.dataset.theme);
    expect(afterTheme).not.toBe(beforeTheme);
  });

  test("? opens keyboard shortcuts dialog and Escape closes it", async ({ page }) => {
    await page.goto("/#/practice", { waitUntil: "networkidle" });
    await expect(page.locator("main h1")).toBeVisible();

    await page.keyboard.press("Shift+?");
    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Trend Line");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("single-key drawing toolbar shortcuts activate tools and open style popover", async ({
    page,
  }) => {
    await page.goto("/#/practice", { waitUntil: "networkidle" });
    await expect(page.getByTestId("drawing-overlay")).toBeVisible();

    await page.keyboard.press("t");
    await expect(page.getByRole("button", { name: "Trend Line" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await page.keyboard.press("h");
    await expect(page.getByRole("button", { name: "Horizontal S/R" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await page.keyboard.press("p");
    await expect(page.getByRole("button", { name: "Predicted Path" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Select / Move" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    // Style & color popover toggles cleanly
    await page.getByRole("button", { name: "Line style and color" }).click();
    await expect(page.getByRole("region", { name: "Drawing style and color options" })).toBeVisible();
  });

  test("rates board loads 168 instruments with 1d change & sparklines and practice metals show Futures Proxy", async ({
    page,
  }) => {
    await page.goto("/#/rates", { waitUntil: "networkidle" });
    await expect(page.getByText(/168 LIVE/)).toBeVisible();
    await expect(page.getByRole("columnheader", { name: /1d Change/i })).toBeVisible();
    await expect(page.locator("svg[aria-label*='sparkline']").first()).toBeVisible();

    await page.goto("/#/practice?pair=XAUUSD", { waitUntil: "networkidle" });
    await expect(page.getByText("Futures Proxy").first()).toBeVisible();
  });
});
