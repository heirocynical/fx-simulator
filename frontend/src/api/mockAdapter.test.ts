import { describe, expect, it } from "vitest";
import { MockFxApiClient } from "./mockAdapter";

describe("MockFxApiClient (backed by backend/fixtures)", () => {
  const client = new MockFxApiClient();

  it("returns disclaimer and simulation_warning from /api/meta", async () => {
    const meta = await client.getMeta();
    expect(meta.disclaimer).toMatch(/not financial advice/i);
    expect(meta.simulation_warning).toMatch(/simulated/i);
  });

  it("returns latest rates with provenance metadata", async () => {
    const rates = await client.getLatestRates({ base: "USD" });
    expect(rates.delayed).toBe(true);
    expect(rates.quotes.length).toBeGreaterThan(0);
  });

  it("flags metals history with is_proxy and proxy_note", async () => {
    const hist = await client.getHistory({ pair: "XAUUSD", interval: "1d" });
    expect(hist.is_proxy).toBe(true);
    expect(hist.proxy_note).toBeTruthy();
  });

  it("runs game round and reveal", async () => {
    const round = await client.startGameRound({
      user_id: "default",
      pair: "EURUSD",
      interval: "1d",
      lookback_bars: 60,
      horizon_bars: 10,
      include_hints: true,
    });
    expect(round.visible_bars.length).toBeGreaterThan(10);
    const reveal = await client.revealGameRound({
      round_id: round.round_id,
      user_id: "default",
      prediction: "up",
      confidence: 0.7,
      evidence: ["trend"],
      notes: "",
    });
    expect(reveal.revealed_bars.length).toBeGreaterThan(0);
    expect(reveal.stats.total_rounds).toBeGreaterThan(0);
  });

  it("lists docs with category and order", async () => {
    const list = await client.listDocs();
    expect(list.docs.length).toBeGreaterThanOrEqual(7);
    expect(list.docs[0].order).toBe(1);
    const detail = await client.getDoc(list.docs[0].slug);
    expect(detail.content_markdown).toContain("#");
  });
});
