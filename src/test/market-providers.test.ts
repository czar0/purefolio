import { describe, expect, it } from "vitest";
import { coinGeckoRangeDays, COINGECKO_IDS, YAHOO_ALIASES } from "@/lib/market.server";

describe("market providers", () => {
  it("maps ARB to Arbitrum on Yahoo rather than the older ARbit coin", () => {
    expect(YAHOO_ALIASES["ARB-USD"]).toBe("ARB11841-USD");
  });
  it("maps ZK to ZKsync on Yahoo", () => {
    expect(YAHOO_ALIASES["ZK-USD"]).toBe("ZK24091-USD");
  });
  it("maps ZK to the ZKsync token on CoinGecko", () => {
    expect(COINGECKO_IDS.ZK).toBe("zksync");
  });
  it("requests matching CoinGecko day spans for chart periods", () => {
    expect(coinGeckoRangeDays("3M")).toBe("90");
    expect(coinGeckoRangeDays("1Y")).toBe("365");
    expect(coinGeckoRangeDays("ALL")).toBe("max");
  });
});
