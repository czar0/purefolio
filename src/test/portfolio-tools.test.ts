import { describe, expect, it } from "vitest";
import {
  cashBalances,
  cashMovements,
  invalidTransactionIds,
  sortHoldings,
  transactionAverages,
} from "@/lib/portfolio-tools";
import { computeHoldings, quantityAt } from "@/lib/holdings";
import type { Transaction } from "@/lib/types";
import type { ValuedHolding } from "@/hooks/use-portfolio";

const tx = (patch: Partial<Transaction>): Transaction => ({
  id: "t",
  updatedAt: 0,
  portfolioId: "p",
  date: "2026-01-01T00:00:00Z",
  way: "BUY",
  symbol: "BTC-USD",
  ticker: "BTC",
  name: "Bitcoin",
  assetType: "CRYPTO",
  amount: 1,
  ...patch,
});
const holding = (ticker: string, value: number, cost: number): ValuedHolding => ({
  symbol: ticker,
  ticker,
  name: ticker,
  assetType: "STOCK",
  quantity: 1,
  valueUsd: value,
  costUsd: cost,
  realizedUsd: 0,
  unrealizedUsd: value - cost,
  priceUsd: value,
  changePct: 0,
  dayChangeUsd: 0,
});
describe("Portfolio tools", () => {
  it("derives separate currency balances including buys, sells and fees", () => {
    const balances = cashBalances([
      tx({ id: "cash", assetType: "FIAT", symbol: "USD", way: "DEPOSIT", amount: 1000 }),
      tx({ id: "buy", quoteAmount: 200, quoteCurrency: "USD", feeAmount: 5, feeCurrency: "USD" }),
      tx({
        id: "sell",
        way: "SELL",
        quoteAmount: 150,
        quoteCurrency: "EUR",
        feeAmount: 2,
        feeCurrency: "GBP",
      }),
    ]);
    expect(balances.get("USD")).toBe(795);
    expect(balances.get("EUR")).toBe(150);
    expect(balances.get("GBP")).toBe(-2);
  });
  it("allows negative available cash and excludes deleted movements", () => {
    expect(
      cashBalances([
        tx({ quoteAmount: 200 }),
        tx({ id: "deleted", quoteAmount: 999, deleted: true }),
      ]).get("USD"),
    ).toBe(-200);
  });
  it("recalculates cash from an edited transaction rather than accumulating balances", () => {
    expect(cashBalances([tx({ quoteAmount: 125 })]).get("USD")).toBe(-125);
    expect(cashBalances([tx({ quoteAmount: 75 })]).get("USD")).toBe(-75);
  });
  it("a dividend adds cash and realized income, not asset quantity", () => {
    const rows = [
      tx({ quoteAmount: 100 }),
      tx({ id: "div", way: "DIVIDEND", amount: 0, quoteAmount: 10 }),
    ];
    expect(cashBalances(rows).get("USD")).toBe(-90);
    expect(computeHoldings(rows, () => 1)[0]?.quantity).toBe(1);
    expect(computeHoldings(rows, () => 1)[0]?.realizedUsd).toBe(10);
    expect(quantityAt(rows, "BTC-USD", Infinity)).toBe(1);
  });
  it("a 2:1 split doubles quantity without changing cost or cash", () => {
    const rows = [
      tx({ quoteAmount: 100 }),
      tx({ id: "split", way: "AUTO_SPLIT", amount: 2, date: "2026-01-02T00:00:00Z" }),
    ];
    const h = computeHoldings(rows, () => 1)[0];
    expect(h?.quantity).toBe(2);
    expect(h?.costUsd).toBe(100);
    expect(quantityAt(rows, "BTC-USD", Infinity)).toBe(2);
    expect(cashMovements(rows)).toHaveLength(1);
  });
  it("transfers out remove quantity at average cost without a cash movement", () => {
    const rows = [
      tx({ amount: 2, quoteAmount: 100 }),
      tx({
        id: "out",
        way: "TRANSFER",
        transferDirection: "OUT",
        amount: 1,
        date: "2026-01-02T00:00:00Z",
      }),
    ];
    expect(computeHoldings(rows, () => 1)[0]?.quantity).toBe(1);
    expect(computeHoldings(rows, () => 1)[0]?.costUsd).toBe(50);
    expect(quantityAt(rows, "BTC-USD", Infinity)).toBe(1);
    expect(cashMovements(rows)).toHaveLength(1);
  });
  it("flags sales that cause negative balances independently per portfolio", () => {
    const ids = invalidTransactionIds([
      tx({ id: "buy" }),
      tx({ id: "oversell", way: "SELL", amount: 2, date: "2026-01-02T00:00:00Z" }),
      tx({ id: "other", portfolioId: "other", way: "SELL", amount: 1 }),
    ]);
    expect([...ids].sort()).toEqual(["other", "oversell"]);
  });
  it("uses quantity-weighted average buy and sell prices in USD", () => {
    const averages = transactionAverages(
      [
        tx({ amount: 1, quoteAmount: 100 }),
        tx({ id: "sell", way: "SELL", amount: 3, quoteAmount: 600 }),
      ],
      () => 1,
    );
    expect(averages.buy?.priceUsd).toBe(100);
    expect(averages.sell?.priceUsd).toBe(200);
  });
  it("converts mixed-currency averages instead of hiding them", () => {
    const averages = transactionAverages(
      [
        tx({ quoteAmount: 100, quoteCurrency: "USD" }),
        tx({ id: "eur", quoteAmount: 100, quoteCurrency: "EUR" }),
      ],
      (currency) => (currency === "EUR" ? 1.1 : 1),
    );
    expect(averages.buy?.priceUsd).toBe(105);
  });
  it("excludes crypto fee currencies from available fiat cash", () => {
    const balances = cashBalances([
      tx({ id: "cash", assetType: "FIAT", symbol: "USD", way: "DEPOSIT", amount: 1000 }),
      tx({ id: "buy", quoteAmount: 200, quoteCurrency: "USD", feeAmount: 5, feeCurrency: "USDC" }),
    ]);
    expect(balances.get("USD")).toBe(800);
    expect(balances.has("USDC")).toBe(false);
  });
  it("sorts absolute gains differently from relative gains", () => {
    const rows = [holding("A", 1100, 1000), holding("B", 30, 10)];
    expect(sortHoldings(rows, "Biggest Absolute Gainers")[0]?.ticker).toBe("A");
    expect(sortHoldings(rows, "Biggest Relative Gainers")[0]?.ticker).toBe("B");
    expect(sortHoldings(rows, "Lowest Holdings")[0]?.ticker).toBe("B");
    expect(rows[0]?.ticker).toBe("A");
  });
});
describe("Available cash", () => {
  const base = {
    portfolioId: "p",
    symbol: "EUR",
    ticker: "EUR",
    name: "Euro",
    assetType: "FIAT",
    amount: 0,
    date: "2026-01-01",
    updatedAt: 0,
  } as unknown as Transaction;
  it("is deposits minus withdrawals per fiat currency, ignoring trades", async () => {
    const { availableCash } = await import("@/lib/portfolio-tools");
    const rows = [
      { ...base, id: "d1", way: "DEPOSIT", amount: 1000 },
      { ...base, id: "w1", way: "WITHDRAW", amount: 300 },
      { ...base, id: "d2", way: "DEPOSIT", symbol: "USD", ticker: "USD", amount: 500 },
      {
        ...base,
        id: "b1",
        way: "BUY",
        symbol: "BTC-USD",
        ticker: "BTC",
        assetType: "CRYPTO",
        amount: 1,
        quoteAmount: 400,
        quoteCurrency: "USD",
      },
    ] as Transaction[];
    const cash = availableCash(rows);
    expect(cash.get("EUR")).toBe(700);
    expect(cash.get("USD")).toBe(500);
  });
});

describe("countedTransactions", () => {
  it("drops rows that push a balance negative only when the setting is off", async () => {
    const { countedTransactions } = await import("@/lib/portfolio-tools");
    const base = {
      portfolioId: "p",
      updatedAt: 0,
      symbol: "USDC-USD",
      ticker: "USDC",
      name: "USDC",
      assetType: "CRYPTO" as const,
    };
    const txs = [
      { ...base, id: "a", date: "2024-01-01T00:00:00Z", way: "DEPOSIT" as const, amount: 100 },
      { ...base, id: "b", date: "2024-01-02T00:00:00Z", way: "WITHDRAW" as const, amount: 300 },
    ];
    expect(countedTransactions(txs, true).map((t) => t.id)).toEqual(["a", "b"]);
    expect(countedTransactions(txs, false).map((t) => t.id)).toEqual(["a"]);
  });
});
