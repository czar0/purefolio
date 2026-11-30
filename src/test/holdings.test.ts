import { describe, expect, it } from "vitest";
import { computeHoldings } from "@/lib/holdings";
import type { Transaction } from "@/lib/types";

const fx = (c: string) => (c === "EUR" ? 2 : 1);
let n = 0;
const tx = (p: Partial<Transaction>): Transaction => ({
  id: String(n++),
  updatedAt: 0,
  portfolioId: "p",
  date: `2024-01-0${n}T00:00:00Z`,
  way: "BUY",
  symbol: "BTC-USD",
  ticker: "BTC",
  name: "Bitcoin",
  assetType: "CRYPTO",
  amount: 1,
  ...p,
});

describe("computeHoldings (average cost)", () => {
  it("averages buy cost including same-currency fee", () => {
    const [h] = computeHoldings(
      [
        tx({
          amount: 1,
          quoteAmount: 100,
          quoteCurrency: "USD",
          feeAmount: 10,
          feeCurrency: "USD",
        }),
        tx({ amount: 1, quoteAmount: 300, quoteCurrency: "USD" }),
      ],
      fx,
    );
    expect(h?.quantity).toBe(2);
    expect(h?.costUsd).toBe(410);
  });
  it("books realized gain on sell at average cost", () => {
    const [h] = computeHoldings(
      [
        tx({ amount: 2, quoteAmount: 200, quoteCurrency: "USD" }),
        tx({ way: "SELL", amount: 1, quoteAmount: 250, quoteCurrency: "USD" }),
      ],
      fx,
    );
    expect(h?.quantity).toBe(1);
    expect(h?.costUsd).toBe(100);
    expect(h?.realizedUsd).toBe(150);
  });
  it("converts quote currency to USD", () => {
    const [h] = computeHoldings([tx({ amount: 1, quoteAmount: 50, quoteCurrency: "EUR" })], fx);
    expect(h?.costUsd).toBe(100);
  });
  it("ignores deleted transactions", () => {
    const [h] = computeHoldings([tx({ amount: 1 }), tx({ amount: 5, deleted: true })], fx);
    expect(h?.quantity).toBe(1);
  });
});
