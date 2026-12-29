import { describe, expect, it } from "vitest";
import { MockFxApiClient } from "./mockAdapter";

describe("MockFxApiClient", () => {
  const client = new MockFxApiClient();

  it("returns provenance metadata and disclaimer from /api/meta", async () => {
    const meta = await client.getMeta();
    expect(meta.data_source).toBeTruthy();
    expect(meta.delayed).toBe(true);
    expect(meta.disclaimer).toMatch(/not financial advice/i);
  });

  it("returns world currencies plus Gold, Silver, and Platinum", async () => {
    const rates = await client.getLatestRates("USD");
    expect(rates.delayed).toBe(true);
    expect(rates.quotes.length).toBeGreaterThanOrEqual(25);
    const symbols = new Set(rates.quotes.map((q) => q.symbol));
    expect(symbols.has("EURUSD")).toBe(true);
    expect(symbols.has("XAUUSD")).toBe(true);
    expect(symbols.has("XAGUSD")).toBe(true);
    expect(symbols.has("XPTUSD")).toBe(true);
    for (const q of rates.quotes) {
      expect(q.sparkline.length).toBeGreaterThanOrEqual(12);
      expect(q.ask).toBeGreaterThanOrEqual(q.bid);
    }
  });

  it("runs a practice round and reveals hidden candles", async () => {
    const round = await client.getGameRound({ pair: "EURUSD", timeframe: "1h", roundNumber: 9 });
    expect(round.visible_candles.length).toBeGreaterThan(20);
    expect(round.hidden_count).toBeGreaterThan(5);

    const reveal = await client.revealGameRound({
      round_id: round.round_id,
      direction: "up",
      target_pips: 15,
      checklist_ids: ["trend", "sr"],
    });
    expect(reveal.hidden_candles.length).toBe(round.hidden_count);
    expect(reveal.simulated).toBe(true);
    expect(reveal.feedback.length).toBeGreaterThan(10);
  });

  it("lists and loads docs guides", async () => {
    const list = await client.listDocs();
    expect(list.docs.length).toBeGreaterThanOrEqual(5);
    const detail = await client.getDoc(list.docs[0].slug);
    expect(detail.markdown).toContain("## ");
  });
});
