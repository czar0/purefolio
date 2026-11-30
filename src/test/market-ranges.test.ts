import { describe, expect, it } from "vitest";
import { bestCoinMatch, RANGES } from "@/lib/market.server";

describe("Asset chart ranges", () => {
  it("requests two years of weekly prices for 2Y", () => {
    expect(RANGES["2Y"]).toEqual(["2y", "1wk"]);
  });

  it("requests three and six months of daily prices", () => {
    expect(RANGES["3M"]).toEqual(["3mo", "1d"]);
    expect(RANGES["6M"]).toEqual(["6mo", "1d"]);
  });

  it("requests five years of weekly prices for 5Y", () => {
    expect(RANGES["5Y"]).toEqual(["5y", "1wk"]);
  });

  it("chooses the highest-ranked exact match when tickers collide", () => {
    const coin = bestCoinMatch(
      [
        { id: "lookalike", symbol: "ETH", market_cap_rank: 500 },
        { id: "ethereum", symbol: "ETH", market_cap_rank: 2 },
      ],
      "ETH",
      "Ethereum USD",
    );
    expect(coin?.id).toBe("ethereum");
  });
});
