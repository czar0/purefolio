import type { Transaction } from "./types";

const FIAT = new Set([
  "USD",
  "EUR",
  "GBP",
  "CHF",
  "JPY",
  "CAD",
  "AUD",
  "SEK",
  "NOK",
  "DKK",
  "PLN",
  "CNY",
]);
export const currencySymbol = (currency: string) =>
  FIAT.has(currency) ? currency : `${currency}-USD`;
const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-10, Math.abs(a) * 1e-10);
type TransactionLeg = Transaction & { settlement?: boolean };

/** Extra rows to reconcile balances. Their trade
 * legs are already represented by the source transaction's quote currency. */
export function isSyncBaseHolding(t: Transaction): boolean {
  return t.notes?.startsWith("SYNC-BASE-HOLDINGS_") ?? false;
}

/** Derived legs are never stored: keep the original id so validation identifies the editable trade. */
export function transactionLegs(txs: Transaction[]): TransactionLeg[] {
  const rows = txs
    .filter((t) => !t.deleted && !isSyncBaseHolding(t))
    .sort((a, b) => a.date.localeCompare(b.date));
  const groups = new Map<string, Transaction[]>();
  const assets = new Map(rows.filter((t) => t.assetType === "CRYPTO").map((t) => [t.ticker, t]));
  const groupKey = (t: Transaction) => JSON.stringify([t.portfolioId, t.date, t.exchange ?? ""]);
  for (const t of rows) {
    const key = groupKey(t);
    const group = groups.get(key) ?? [];
    group.push(t);
    groups.set(key, group);
  }
  const pairs = new Map<Transaction, Transaction>();
  for (const t of rows) {
    if (
      pairs.has(t) ||
      (t.way !== "BUY" && t.way !== "SELL") ||
      t.quoteAmount === undefined ||
      !t.quoteCurrency
    )
      continue;
    const pair = groups
      .get(groupKey(t))
      ?.find(
        (other) =>
          other !== t &&
          !pairs.has(other) &&
          other.portfolioId === t.portfolioId &&
          other.date === t.date &&
          other.exchange === t.exchange &&
          other.way === (t.way === "BUY" ? "SELL" : "BUY") &&
          other.ticker === t.quoteCurrency &&
          other.quoteCurrency === t.ticker &&
          other.quoteAmount !== undefined &&
          close(other.amount, t.quoteAmount ?? 0) &&
          close(other.quoteAmount, t.amount),
      );
    if (pair) {
      pairs.set(t, pair);
      pairs.set(pair, t);
    }
  }
  const result: TransactionLeg[] = [];
  const processed = new Set<Transaction>();
  for (const t of rows) {
    result.push(t);
    const makeLeg = (
      currency: string,
      amount: number,
      way: "BUY" | "SELL" | "WITHDRAW",
    ): TransactionLeg => {
      const known = assets.get(currency);
      return {
        id: t.id,
        updatedAt: t.updatedAt,
        portfolioId: t.portfolioId,
        date: t.date,
        symbol: known?.symbol ?? currencySymbol(currency),
        ticker: currency,
        name: known?.name ?? currency,
        assetType: "CRYPTO",
        way,
        amount,
        settlement: true,
        ...(way !== "WITHDRAW" ? { quoteAmount: amount, quoteCurrency: currency } : {}),
      };
    };
    if (
      (t.way === "BUY" || t.way === "SELL") &&
      t.quoteCurrency &&
      !FIAT.has(t.quoteCurrency) &&
      t.quoteCurrency !== t.ticker &&
      t.quoteAmount !== undefined &&
      !pairs.has(t)
    ) {
      result.push(makeLeg(t.quoteCurrency, t.quoteAmount, t.way === "BUY" ? "SELL" : "BUY"));
    }
    const pair = pairs.get(t);
    const duplicatedFee =
      pair &&
      processed.has(pair) &&
      pair.feeCurrency === t.feeCurrency &&
      pair.feeAmount === t.feeAmount;
    if (t.feeCurrency && !FIAT.has(t.feeCurrency) && t.feeAmount && !duplicatedFee) {
      result.push(makeLeg(t.feeCurrency, t.feeAmount, "WITHDRAW"));
    }
    processed.add(t);
  }
  return result;
}
