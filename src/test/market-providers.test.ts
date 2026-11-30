import { describe, expect, it } from "vitest";
import { coinGeckoRangeDays, YAHOO_ALIASES } from "@/lib/market.server";

describe("market providers", () => {
  it("maps ARB to Arbitrum on Yahoo rather than the older ARbit coin", () => {
    expect(YAHOO_ALIASES["ARB-USD"]).toBe("ARB11841-USD");
  });
  it("requests matching CoinGecko day spans for chart periods", () => {
    expect(coinGeckoRangeDays("3M")).toBe("90");
    expect(coinGeckoRangeDays("1Y")).toBe("365");
    expect(coinGeckoRangeDays("ALL")).toBe("max");
  });
});
