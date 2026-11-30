import { describe, expect, it } from "vitest";
import { computeHoldings, quantityAt } from "@/lib/holdings";
import { invalidTransactionIds, availableCash } from "@/lib/portfolio-tools";
import type { Transaction } from "@/lib/types";

const tx = (patch: Partial<Transaction>): Transaction => ({
  id: "deposit",
  updatedAt: 0,
  portfolioId: "p",
  date: "2026-01-01T00:00:00Z",
  way: "DEPOSIT",
  symbol: "USDC-USD",
  ticker: "USDC",
  name: "USD Coin",
  assetType: "CRYPTO",
  amount: 54029,
  ...patch,
});
const buy = tx({
  id: "buy",
  date: "2026-01-02T00:00:00Z",
  way: "BUY",
  ticker: "ETH",
  symbol: "ETH-USD",
  amount: 10,
  quoteAmount: 20000,
  quoteCurrency: "USDC",
});
const quantity = (rows: Transaction[]) =>
  computeHoldings(rows, () => 1).find((h) => h.ticker === "USDC")?.quantity;

describe("Crypto settlement balances", () => {
  it("reduces 54,029 USDC by a 20,000 USDC purchase to 34,029", () => {
    expect(quantity([tx({}), buy])).toBe(34029);
    expect(quantityAt([buy, tx({})], "USDC-USD", Infinity)).toBe(34029);
  });
  it("credits USDC sale proceeds", () => {
    expect(
      quantity([
        tx({}),
        buy,
        { ...buy, id: "sell", date: "2026-01-03T00:00:00Z", way: "SELL", quoteAmount: 22000 },
      ]),
    ).toBe(56029);
  });
  it("does not invent a 20,000 gain when spending an uncosted USDC deposit", () => {
    expect(
      computeHoldings([tx({}), buy], () => 1).find((h) => h.ticker === "USDC")?.realizedUsd,
    ).toBe(0);
  });
  it("deducts a 5 USDC fee once", () => {
    expect(quantity([tx({}), { ...buy, feeAmount: 5, feeCurrency: "USDC" }])).toBe(34024);
  });
  it("does not duplicate a reciprocal USDC sell row", () => {
    const paired = tx({
      id: "paired",
      date: buy.date,
      way: "SELL",
      amount: 20000,
      quoteCurrency: "ETH",
      quoteAmount: 10,
    });
    const rows = [tx({}), buy, paired];
    expect(quantity(rows)).toBe(34029);
    expect(computeHoldings(rows, () => 1).find((h) => h.ticker === "ETH")?.quantity).toBe(10);
  });
  it("matches repeated reciprocal trades one-to-one", () => {
    const pair = tx({
      id: "pair",
      date: buy.date,
      way: "SELL",
      amount: 20000,
      quoteCurrency: "ETH",
      quoteAmount: 10,
    });
    expect(quantity([tx({}), buy, { ...buy, id: "buy2" }, pair])).toBe(14029);
  });
  it("never pairs trades from a different portfolio or exchange", () => {
    const other = tx({
      id: "other",
      portfolioId: "other",
      date: buy.date,
      way: "SELL",
      amount: 20000,
      quoteCurrency: "ETH",
      quoteAmount: 10,
    });
    expect(quantity([tx({}), buy, other])).toBe(14029);
    expect(quantity([tx({}), buy, { ...other, portfolioId: "p", exchange: "Different" }])).toBe(
      14029,
    );
  });
  it("ignores deleted reciprocal trades and recalculates edited purchases", () => {
    expect(
      quantity([tx({}), { ...buy, quoteAmount: 10000 }, { ...buy, id: "deleted", deleted: true }]),
    ).toBe(44029);
  });
  it("flags a trade that overspends its USDC quote balance", () => {
    expect(invalidTransactionIds([tx({ amount: 100 }), buy]).has("buy")).toBe(true);
  });
  it("keeps USDC outside fiat available cash", () => {
    expect(availableCash([tx({}), buy]).size).toBe(0);
  });
  it("creates a USDC holding when sale proceeds are its only source", () => {
    expect(quantity([{ ...buy, way: "SELL" }])).toBe(20000);
  });
  it("keeps MY_WALLET transfers in holdings and history with only fees deducted", () => {
    const rows = [
      tx({ amount: 37215 }),
      tx({
        id: "wallet",
        date: "2026-01-02",
        way: "TRANSFER",
        transferDirection: "INTERNAL",
        amount: 3186,
        feeAmount: 5,
        feeCurrency: "USDC",
      }),
    ];
    expect(quantity(rows)).toBe(37210);
    expect(quantityAt(rows, "USDC-USD", Infinity)).toBe(37210);
    expect(invalidTransactionIds(rows).size).toBe(0);
  });
});
