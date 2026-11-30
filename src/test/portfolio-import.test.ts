import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  parsePortfolioRows,
  parseCurrencyName,
  preparePortfolioImport,
} from "@/lib/portfolio-import";
import { computeHoldings, quantityAt } from "@/lib/holdings";
import { availableCash, cashBalances, invalidTransactionIds } from "@/lib/portfolio-tools";
import { matchesAsset } from "@/lib/asset-transactions";

describe("Portfolio import", () => {
  it.each(["DIVIDENDS", "DIVIDEND", "AUTO_DIVIDENDS"])(
    "credits %s received in MY_WALLET once alongside a neutral 12,138 USDC transfer",
    (way) => {
      const base = { "Base currency (name)": "USDC (USD Coin)", "Base type": "CRYPTO" };
      const parsed = parsePortfolioRows([
        { ...base, Date: "2026-01-01", Way: "DEPOSIT", "Base amount": 37215 },
        {
          ...base,
          Date: "2026-01-02",
          Way: "TRANSFER",
          "Base amount": 12138,
          "Sent to": "MY_WALLET",
        },
        {
          ...base,
          Date: "2026-01-03",
          Way: way,
          "Base amount": 10,
          "Quote amount": 10,
          "Quote currency": "USD",
          "Sent to": "MY_WALLET",
        },
      ]);
      expect(parsed.skipped).toBe(0);
      expect(parsed.txs[2]?.transferTo).toBe("MY_WALLET");
      const rows = parsed.txs.map((t, i) => ({
        ...t,
        id: String(i),
        updatedAt: 0,
        portfolioId: "p",
      }));
      const h = computeHoldings(rows, () => 1)[0];
      expect(h?.quantity).toBe(37225);
      expect(h?.realizedUsd).toBe(0);
      expect(quantityAt(rows, "USDC-USD", Date.parse("2026-01-02T12:00:00Z"))).toBe(37215);
      expect(quantityAt(rows, "USDC-USD", Infinity)).toBe(37225);
      expect(cashBalances(rows).size).toBe(0);
      expect(availableCash(rows).size).toBe(0);
      const sale = {
        ...rows[0],
        id: "sale",
        way: "SELL" as const,
        amount: 37225,
        date: "2026-01-04",
        portfolioId: "p",
        symbol: "USDC-USD",
        ticker: "USDC",
        name: "USD Coin",
        assetType: "CRYPTO" as const,
        updatedAt: 0,
      };
      expect(invalidTransactionIds([...rows, sale]).has("sale")).toBe(false);
    },
  );
  it("repairs existing dividend recipients without duplicating the dividend or losing notes", () => {
    const parsed = parsePortfolioRows([
      {
        Date: "2026-01-03",
        Way: "DIVIDENDS",
        "Base currency (name)": "USDC (USD Coin)",
        "Base amount": 10,
        "Sent to": "My Wallet",
      },
    ]);
    const dividend = parsed.txs[0];
    if (!dividend) throw new Error("Missing dividend");
    const old = { ...dividend, id: "div", portfolioId: "p", updatedAt: 1, notes: "Preserved note" };
    delete old.transferTo;
    const result = preparePortfolioImport(parsed.txs, [old]);
    expect(result.fresh).toHaveLength(0);
    expect(result.repaired[0]).toMatchObject({
      id: "div",
      transferTo: "My Wallet",
      notes: "Preserved note",
    });
    expect(computeHoldings(result.repaired, () => 1)[0]?.quantity).toBe(10);
    expect(preparePortfolioImport(parsed.txs, result.repaired).repaired).toHaveLength(0);
  });
  it("does not credit asset quantity for dividend recipients other than MY_WALLET", () => {
    const parsed = parsePortfolioRows([
      {
        Date: "2026-01-03",
        Way: "DIVIDENDS",
        "Base currency (name)": "USDC (USD Coin)",
        "Base amount": 10,
        "Quote amount": 10,
        "Quote currency": "USD",
        "Sent to": "OTHER",
      },
    ]);
    const rows = parsed.txs.map((t) => ({ ...t, id: "div", portfolioId: "p", updatedAt: 0 }));
    expect(computeHoldings(rows, () => 1)[0]?.quantity).toBe(0);
    expect(cashBalances(rows).get("USD")).toBe(10);
  });
  it("subtracts a received-token dividend fee only once", () => {
    const parsed = parsePortfolioRows([
      {
        Date: "2026-01-03",
        Way: "DIVIDENDS",
        "Base currency (name)": "USDC (USD Coin)",
        "Base amount": 10,
        "Fee amount": 1,
        "Fee currency (name)": "USDC",
        "Sent to": "MY_WALLET",
      },
    ]);
    const rows = parsed.txs.map((t) => ({ ...t, id: "div", portfolioId: "p", updatedAt: 0 }));
    expect(computeHoldings(rows, () => 1)[0]?.quantity).toBe(9);
    expect(quantityAt(rows, "USDC-USD", Infinity)).toBe(9);
    expect(invalidTransactionIds(rows).size).toBe(0);
  });
  it("includes the 12,138 USDC MY_WALLET transfer with no base type and keeps the balance unchanged", () => {
    const parsed = parsePortfolioRows([
      {
        Date: "2026-01-01",
        Way: "DEPOSIT",
        "Base currency (name)": "USDC (USD Coin)",
        "Base type": "CRYPTO",
        "Base amount": 37215,
      },
      {
        Date: "2026-01-02",
        Way: "TRANSFER",
        "Base currency (name)": "USDC (USD Coin)",
        "Base amount": 12138,
        "Sent to": "MY_WALLET",
      },
    ]);
    expect(parsed.skipped).toBe(0);
    const rows = parsed.txs.map((t, i) => ({
      ...t,
      id: String(i),
      updatedAt: 0,
      portfolioId: "p",
    }));
    expect(rows.filter((t) => matchesAsset(t, "USDC-USD"))).toHaveLength(2);
    expect(rows[1]).toMatchObject({
      symbol: "USDC-USD",
      amount: 12138,
      transferDirection: "INTERNAL",
    });
    expect(computeHoldings(rows, () => 1)[0]?.quantity).toBe(37215);
  });
  it("repairs an untyped 12,138 USDC transfer in place without losing user edits", () => {
    const transfer = parsePortfolioRows([
      {
        Date: "2026-01-02",
        Way: "TRANSFER",
        "Base currency (name)": "USDC (USD Coin)",
        "Base amount": 12138,
        "Sent to": "MY_WALLET",
      },
    ]).txs[0];
    if (!transfer) throw new Error("Missing transfer");
    const old = {
      ...transfer,
      id: "legacy",
      portfolioId: "p",
      updatedAt: 1,
      symbol: "USDC",
      assetType: "OTHER" as const,
      notes: "Keep this note",
    };
    expect(matchesAsset(old, "USDC-USD")).toBe(true);
    const result = preparePortfolioImport([transfer], [old]);
    expect(result.fresh).toHaveLength(0);
    expect(result.repaired[0]).toMatchObject({
      id: "legacy",
      symbol: "USDC-USD",
      assetType: "CRYPTO",
      amount: 12138,
      notes: "Keep this note",
    });
    expect(preparePortfolioImport([transfer], result.repaired).repaired).toHaveLength(0);
    expect(matchesAsset({ ...old, assetType: "STOCK" }, "USDC-USD")).toBe(false);
  });
  it("infers a missing crypto type from another typed row even when it follows the transfer", () => {
    const parsed = parsePortfolioRows([
      {
        Date: "2026-01-01",
        Way: "TRANSFER",
        "Base currency (name)": "SOL (Solana)",
        "Base amount": 3,
      },
      {
        Date: "2026-01-02",
        Way: "BUY",
        "Base currency (name)": "SOL (Solana)",
        "Base type": "CRYPTO",
        "Base amount": 1,
      },
    ]);
    expect(parsed.txs[0]?.symbol).toBe("SOL-USD");
  });
  it.each(["Transfer In", "TRANSFER_OUT"])(
    "retains %s labels without overriding MY_WALLET neutrality",
    (way) => {
      const parsed = parsePortfolioRows([
        {
          Date: "2026-01-02",
          Way: way,
          "Base currency (name)": "USDC (USD Coin)",
          "Base amount": 12138,
          "Sent to": "MY_WALLET",
        },
      ]);
      expect(parsed.skipped).toBe(0);
      expect(parsed.txs[0]).toMatchObject({
        way: "TRANSFER",
        amount: 12138,
        transferDirection: "INTERNAL",
      });
    },
  );
  it("preserves CSV timestamps so imported trade deductions remain editable", () => {
    const csv =
      "Date,Way,Base amount,Base currency (name),Base type\n2026-01-02T00:00:00Z,DEPOSIT,37215,USDC (USD Coin),CRYPTO";
    const wb = XLSX.read(csv, { type: "string", raw: true });
    const name = wb.SheetNames[0];
    const sheet = name ? wb.Sheets[name] : undefined;
    if (!sheet) throw new Error("Missing CSV sheet");
    const parsed = parsePortfolioRows(
      XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { raw: true }),
    );
    expect(parsed.txs[0]?.date).toBe("2026-01-02T00:00:00.000Z");
  });
  it("parses ticker and name", () => {
    expect(parseCurrencyName("SGB* (Songbird)")).toEqual({ ticker: "SGB", name: "Songbird" });
  });
  it("imports the sample export", () => {
    const wb = XLSX.read(readFileSync(resolve(__dirname, "portfolio-sample.xlsx")));
    const name = wb.SheetNames[0];
    const sheet = name ? wb.Sheets[name] : undefined;
    if (!sheet) throw new Error("Missing sample sheet");
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
    const { txs, skipped } = parsePortfolioRows(rows);
    expect(skipped).toBe(0);
    expect(txs).toHaveLength(4);
    const buy = txs.find((t) => t.way === "BUY");
    expect(buy).toMatchObject({
      symbol: "XRP-USD",
      quoteCurrency: "EUR",
      feeAmount: 0.0585,
      exchange: "Kraken",
    });
    const sell = txs.find((t) => t.way === "SELL");
    expect(sell).toMatchObject({ ticker: "BTC", amount: 0.0204, quoteCurrency: "USD" });
  });
  it("imports dividend, split and signed transfer types without skipping them", () => {
    const base = {
      Date: "2026-01-01T00:00:00Z",
      "Base currency (name)": "AAPL (Apple)",
      "Base type": "STOCK",
    };
    const result = parsePortfolioRows([
      { ...base, Way: "Dividend", "Base amount": 0, "Quote amount": 12, "Quote currency": "USD" },
      { ...base, Way: "Auto Split", "Base amount": 2 },
      { ...base, Way: "Transfer", "Base amount": -3 },
    ]);
    expect(result.skipped).toBe(0);
    expect(result.txs.map((t) => t.way)).toEqual(["DIVIDEND", "AUTO_SPLIT", "TRANSFER"]);
    expect(result.txs[2]?.transferDirection).toBe("OUT");
  });

  it("reads positive outbound transfers from exchange/OTHER endpoints", () => {
    const { txs } = parsePortfolioRows([
      {
        Date: "2026-01-02",
        Way: "TRANSFER",
        "Base currency (name)": "USDC (USD Coin)",
        "Base type": "CRYPTO",
        "Base amount": 20000,
        Exchange: "Kraken",
        "Sent/Received from": "EXCHANGE",
        "Sent to": "OTHER",
      },
    ]);
    expect(txs[0]?.transferDirection).toBe("OUT");
    const rows = [
      {
        id: "d",
        updatedAt: 0,
        portfolioId: "p",
        date: "2026-01-01",
        way: "DEPOSIT" as const,
        symbol: "USDC-USD",
        ticker: "USDC",
        name: "USD Coin",
        assetType: "CRYPTO" as const,
        amount: 54029,
      },
      ...txs.map((t) => ({ ...t, id: "out", updatedAt: 0, portfolioId: "p" })),
    ];
    expect(computeHoldings(rows, () => 1)[0]?.quantity).toBe(34029);
  });
  it("reads positive incoming transfers from OTHER/exchange endpoints", () => {
    const { txs } = parsePortfolioRows([
      {
        Date: "2026-01-02",
        Way: "TRANSFER",
        "Base currency (name)": "USDC (USD Coin)",
        "Base amount": 20000,
        Exchange: "Kraken",
        "Sent/Received from": "OTHER",
        "Sent to": "Kraken",
      },
    ]);
    expect(txs[0]?.transferDirection).toBe("IN");
  });
  it("includes transfers with unspecified endpoint direction as incoming", () => {
    const result = parsePortfolioRows([
      {
        Date: "2026-01-02",
        Way: "TRANSFER",
        "Base currency (name)": "USDC (USD Coin)",
        "Base amount": 20000,
        "Sent/Received from": "Wallet A",
        "Sent to": "Wallet B",
      },
    ]);
    expect(result.skipped).toBe(0);
    expect(result.txs).toHaveLength(1);
    expect(result.txs[0]?.transferDirection).toBe("IN");
  });
  it("repairs a reimported transfer without duplicating it or losing edits", () => {
    const { txs } = parsePortfolioRows([
      {
        Date: "2026-01-02",
        Way: "TRANSFER",
        "Base currency (name)": "USDC (USD Coin)",
        "Base amount": 20000,
        "Sent/Received from": "EXCHANGE",
        "Sent to": "OTHER",
      },
    ]);
    const transfer = txs[0];
    if (!transfer) throw new Error("Missing transfer");
    const old = {
      ...transfer,
      id: "existing",
      portfolioId: "p",
      updatedAt: 123,
      transferDirection: "IN" as const,
      notes: "User note",
    };
    const result = preparePortfolioImport(txs, [old]);
    expect(result.fresh).toHaveLength(0);
    expect(result.repaired).toEqual([{ ...old, transferDirection: "OUT" }]);
    expect(preparePortfolioImport(txs, result.repaired).repaired).toHaveLength(0);
  });
  const walletRow = {
    Date: "2026-01-03",
    Way: "TRANSFER",
    "Base currency (name)": "USDC (USD Coin)",
    "Base type": "CRYPTO",
    "Base amount": 3186,
    Exchange: "Kraken",
    "Sent/Received from": "EXCHANGE",
    "Sent to": "My Wallet",
  };
  it("keeps 37,215 USDC after sending 3,186 to My Wallet", () => {
    const parsed = parsePortfolioRows([walletRow]);
    expect(parsed.skipped).toBe(0);
    expect(parsed.txs[0]?.transferDirection).toBe("INTERNAL");
    const rows = [
      {
        id: "deposit",
        portfolioId: "p",
        updatedAt: 0,
        date: "2026-01-01",
        way: "DEPOSIT" as const,
        symbol: "USDC-USD",
        ticker: "USDC",
        name: "USDC",
        assetType: "CRYPTO" as const,
        amount: 37215,
      },
      ...parsed.txs.map((t) => ({ ...t, id: "wallet", portfolioId: "p", updatedAt: 0 })),
    ];
    expect(computeHoldings(rows, () => 1)[0]?.quantity).toBe(37215);
  });
  it("keeps signed outbound internal movements neutral", () => {
    expect(
      parsePortfolioRows([{ ...walletRow, "Base amount": -3186, "Transfer direction": "OUT" }])
        .txs[0]?.transferDirection,
    ).toBe("INTERNAL");
  });
  it("keeps My Wallet to exchange movements neutral", () => {
    expect(
      parsePortfolioRows([{ ...walletRow, "Sent/Received from": "my wallet", "Sent to": "Kraken" }])
        .txs[0]?.transferDirection,
    ).toBe("INTERNAL");
  });
  it("keeps any MY_WALLET recipient inside the existing balance", () => {
    expect(
      parsePortfolioRows([{ ...walletRow, "Sent/Received from": "OTHER", "Sent to": "MY_WALLET" }])
        .txs[0]?.transferDirection,
    ).toBe("INTERNAL");
  });
  it("deducts My Wallet withdrawals to external recipients", () => {
    expect(
      parsePortfolioRows([{ ...walletRow, "Sent/Received from": "My Wallet", "Sent to": "OTHER" }])
        .txs[0]?.transferDirection,
    ).toBe("OUT");
  });
  it("repairs an old My Wallet outbound transfer in place", () => {
    const transfer = parsePortfolioRows([walletRow]).txs[0];
    if (!transfer) throw new Error("Missing transfer");
    const old = {
      ...transfer,
      id: "wallet",
      portfolioId: "p",
      updatedAt: 123,
      transferDirection: "OUT" as const,
    };
    const result = preparePortfolioImport([transfer], [old]);
    expect(result.fresh).toHaveLength(0);
    expect(result.repaired[0]).toMatchObject({
      id: "wallet",
      transferDirection: "INTERNAL",
      transferTo: "My Wallet",
    });
    expect(preparePortfolioImport([transfer], result.repaired).repaired).toHaveLength(0);
  });

  it.each(["MY_WALLET", "My Wallet", "my_wallet"])(
    "keeps transfers directed to %s neutral without any source details",
    (to) => {
      const parsed = parsePortfolioRows([
        {
          Date: "2026-01-03",
          Way: "TRANSFER",
          "Base currency (name)": "USDC (USD Coin)",
          "Base type": "CRYPTO",
          "Base amount": -3186,
          "Sent to": to,
        },
      ]);
      expect(parsed.skipped).toBe(0);
      expect(parsed.txs[0]?.transferDirection).toBe("INTERNAL");
    },
  );
  it("includes all TRANSFER rows even without endpoint metadata", () => {
    const parsed = parsePortfolioRows([
      {
        Date: "2026-01-01",
        Way: "TRANSFER",
        "Base currency (name)": "USDC (USD Coin)",
        "Base type": "CRYPTO",
        "Base amount": 37215,
      },
      {
        Date: "2026-01-02",
        Way: "TRANSFER",
        "Base currency (name)": "USDC (USD Coin)",
        "Base type": "CRYPTO",
        "Base amount": -100,
      },
    ]);
    expect(parsed.skipped).toBe(0);
    expect(parsed.txs.map((t) => t.transferDirection)).toEqual(["IN", "OUT"]);
    expect(
      computeHoldings(
        parsed.txs.map((t, i) => ({ ...t, id: String(i), portfolioId: "p", updatedAt: 0 })),
        () => 1,
      )[0]?.quantity,
    ).toBe(37115);
  });
  it("does not introduce reward or yield mappings into the previous configuration", () => {
    const parsed = parsePortfolioRows(
      ["INTEREST", "REWARD", "STAKING", "AIRDROP"].map((way) => ({ ...walletRow, Way: way })),
    );
    expect(parsed.txs).toHaveLength(0);
    expect(parsed.skipped).toBe(4);
  });
});

describe("legacy deposit to dividend repair", () => {
  it("converts a previously imported deposit into a My Wallet dividend in place", async () => {
    const { preparePortfolioImport } = await import("@/lib/portfolio-import");
    const old = {
      id: "x",
      portfolioId: "p",
      updatedAt: 1,
      date: "2024-08-09T08:00:40.000Z",
      way: "DEPOSIT" as const,
      symbol: "USDC-USD",
      ticker: "USDC",
      name: "USDC",
      assetType: "CRYPTO" as const,
      amount: 1200,
      importKey: "old",
    };
    const { fresh, repaired } = preparePortfolioImport(
      [
        {
          date: old.date,
          way: "DIVIDEND",
          symbol: "USDC-USD",
          ticker: "USDC",
          name: "USDC",
          assetType: "CRYPTO",
          amount: 1200,
          transferTo: "My Wallet",
          importKey: "new",
        },
      ],
      [old],
    );
    expect(fresh).toHaveLength(0);
    expect(repaired[0]).toMatchObject({
      id: "x",
      way: "DIVIDEND",
      transferTo: "My Wallet",
      amount: 1200,
    });
  });
});
