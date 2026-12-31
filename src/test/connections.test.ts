import { describe, expect, it } from "vitest";
import { isValidAddress } from "@/lib/connection-catalog";
import { reconcileBalances } from "@/lib/connection-sync";
import { computeHoldings } from "@/lib/holdings";
import type { Transaction, WalletBalance } from "@/lib/types";
import { fromUnits } from "@/lib/wallet-balances.server";

const conn = { id: "c1", portfolioId: "p1", name: "Main wallet" };
const bal = (ticker: string, amount: number): WalletBalance => ({
  symbol: `${ticker}-USD`,
  ticker,
  name: ticker,
  amount,
});
const qty = (txs: Transaction[], symbol: string) =>
  computeHoldings(txs, () => 1).find((h) => h.symbol === symbol)?.quantity ?? 0;

describe("Wallet connection sync", () => {
  it("adds the wallet's balances once and nothing on an unchanged re-sync", () => {
    const balances = [bal("ETH", 1.5), bal("USDC", 0)];
    const first = reconcileBalances(conn, [], balances, "2026-01-01T00:00:00.000Z");
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({
      portfolioId: "p1",
      way: "TRANSFER",
      transferDirection: "IN",
      symbol: "ETH-USD",
      amount: 1.5,
      connectionId: "c1",
    });
    expect(reconcileBalances(conn, first, balances, "2026-01-02T00:00:00.000Z")).toEqual([]);
  });

  it("records only the change when a balance goes up or down", () => {
    const first = reconcileBalances(conn, [], [bal("ETH", 2)], "2026-01-01T00:00:00.000Z");
    const down = reconcileBalances(conn, first, [bal("ETH", 0.5)], "2026-01-02T00:00:00.000Z");
    expect(down).toHaveLength(1);
    expect(down[0]).toMatchObject({ transferDirection: "OUT", amount: 1.5 });
    const all = [...first, ...down];
    expect(qty(all, "ETH-USD")).toBeCloseTo(0.5, 12);
    const up = reconcileBalances(conn, all, [bal("ETH", 3)], "2026-01-03T00:00:00.000Z");
    expect(up[0]).toMatchObject({ transferDirection: "IN", amount: 2.5 });
    expect(qty([...all, ...up], "ETH-USD")).toBeCloseTo(3, 12);
  });

  it("leaves assets that were not checked, and other connections' rows, alone", () => {
    const first = reconcileBalances(
      conn,
      [],
      [bal("SOL", 4), bal("USDC", 10)],
      "2026-01-01T00:00:00.000Z",
    );
    const other = reconcileBalances(
      { ...conn, id: "c2" },
      [],
      [bal("SOL", 9)],
      "2026-01-01T00:00:00.000Z",
    );
    // Token lookup failed this time: only SOL was read.
    expect(
      reconcileBalances(conn, [...first, ...other], [bal("SOL", 4)], "2026-01-02T00:00:00.000Z"),
    ).toEqual([]);
  });

  it("gives two devices the same row for the same change", () => {
    const a = reconcileBalances(conn, [], [bal("BTC", 1)], "2026-01-01T00:00:00.000Z");
    const b = reconcileBalances(conn, [], [bal("BTC", 1)], "2026-01-01T00:00:05.000Z");
    expect(a[0]?.id).toBe(b[0]?.id);
    const next = reconcileBalances(conn, a, [bal("BTC", 2)], "2026-01-02T00:00:00.000Z");
    expect(next[0]?.id).not.toBe(a[0]?.id);
  });

  it("re-adds a balance after its row was deleted, under a new id", () => {
    const first = reconcileBalances(conn, [], [bal("ETH", 1)], "2026-01-01T00:00:00.000Z");
    const deleted = first.map((t) => ({ ...t, deleted: true }));
    const again = reconcileBalances(conn, deleted, [bal("ETH", 1)], "2026-01-02T00:00:00.000Z");
    expect(again).toHaveLength(1);
    expect(again[0]?.id).not.toBe(first[0]?.id);
  });

  it("converts raw on-chain amounts without losing precision", () => {
    expect(fromUnits(1234567890123456789012n, 18)).toBeCloseTo(1234.567890123456789, 9);
    expect(fromUnits(127110039n, 6)).toBe(127.110039);
    expect(fromUnits(5n, 8)).toBe(0.00000005);
  });
});

describe("Wallet address checks", () => {
  it("accepts public addresses for the matching network only", () => {
    const evm = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
    const btc = "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh";
    const sol = "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg";
    expect(isValidAddress("ethereum", evm)).toBe(true);
    expect(isValidAddress("base", ` ${evm} `)).toBe(true);
    expect(isValidAddress("bitcoin", btc)).toBe(true);
    expect(isValidAddress("bitcoin", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")).toBe(true);
    expect(isValidAddress("solana", sol)).toBe(true);
    expect(isValidAddress("ethereum", btc)).toBe(false);
    expect(isValidAddress("bitcoin", evm)).toBe(false);
    expect(isValidAddress("solana", evm)).toBe(false);
    expect(isValidAddress("ethereum", "0x1234")).toBe(false);
    expect(isValidAddress("dogecoin", evm)).toBe(false);
  });

  it("rejects a private key or seed phrase pasted by mistake", () => {
    expect(
      isValidAddress(
        "ethereum",
        "0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318",
      ),
    ).toBe(false);
    expect(isValidAddress("solana", "abandon ability able about above absent absorb")).toBe(false);
  });
});
