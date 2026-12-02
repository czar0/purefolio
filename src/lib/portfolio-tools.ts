import type { Transaction, Way } from "./types";
import { transactionLegs } from "./transaction-legs";
import { isWalletDividend } from "./asset-transactions";
import type { ValuedHolding } from "@/hooks/use-portfolio";

export const HOLDING_SORTS = [
  "Highest Holdings",
  "Lowest Holdings",
  "Highest Price",
  "Lowest Price",
  "Biggest Absolute Gainers",
  "Biggest Absolute Losers",
  "Biggest Relative Gainers",
  "Biggest Relative Losers",
  "A–Z",
] as const;
export type HoldingSort = (typeof HOLDING_SORTS)[number];
export function sortHoldings(holdings: ValuedHolding[], sort: HoldingSort) {
  const relative = (h: ValuedHolding) => (h.costUsd > 0 ? h.unrealizedUsd / h.costUsd : 0);
  return [...holdings].sort((a, b) => {
    switch (sort) {
      case "Highest Holdings":
        return b.valueUsd - a.valueUsd;
      case "Lowest Holdings":
        return a.valueUsd - b.valueUsd;
      case "Highest Price":
        return b.priceUsd - a.priceUsd;
      case "Lowest Price":
        return a.priceUsd - b.priceUsd;
      case "Biggest Absolute Gainers":
        return b.unrealizedUsd - a.unrealizedUsd;
      case "Biggest Absolute Losers":
        return a.unrealizedUsd - b.unrealizedUsd;
      case "Biggest Relative Gainers":
        return relative(b) - relative(a);
      case "Biggest Relative Losers":
        return relative(a) - relative(b);
      case "A–Z":
        return a.ticker.localeCompare(b.ticker);
    }
  });
}

export const WAY_LABELS: Record<Way, string> = {
  BUY: "Buy",
  SELL: "Sell",
  DEPOSIT: "Deposit",
  WITHDRAW: "Withdrawal",
  TRANSFER: "Transfer",
  DIVIDEND: "Dividend",
  AUTO_DIVIDEND: "Auto Dividend",
  AUTO_SPLIT: "Auto Split",
};
export const WAYS = Object.keys(WAY_LABELS) as Way[];
export const CURRENCIES = [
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
];

/** Signed cash movements, derived from transactions so edits and sync cannot drift. */
export function cashMovements(txs: Transaction[]) {
  return txs
    .filter((t) => !t.deleted)
    .flatMap((t) => {
      const movements: {
        transaction: Transaction;
        currency: string;
        amount: number;
        reason: string;
      }[] = [];
      if (t.assetType === "FIAT" && !(t.way === "TRANSFER" && t.transferDirection === "INTERNAL")) {
        const incoming =
          isWalletDividend(t) ||
          t.way === "DEPOSIT" ||
          t.way === "BUY" ||
          (t.way === "TRANSFER" && t.transferDirection !== "OUT");
        movements.push({
          transaction: t,
          currency: t.symbol,
          amount: incoming ? t.amount : -t.amount,
          reason: WAY_LABELS[t.way],
        });
      } else if (
        !isWalletDividend(t) &&
        ["BUY", "SELL", "DIVIDEND", "AUTO_DIVIDEND"].includes(t.way) &&
        t.quoteAmount !== undefined
      ) {
        movements.push({
          transaction: t,
          currency: t.quoteCurrency ?? "USD",
          amount: t.quoteAmount * (t.way === "BUY" ? -1 : 1),
          reason: `${WAY_LABELS[t.way]} of ${t.ticker}`,
        });
      }
      if (t.feeAmount && t.feeCurrency)
        movements.push({
          transaction: t,
          currency: t.feeCurrency,
          amount: -t.feeAmount,
          reason: `Fee · ${t.ticker}`,
        });
      return movements.filter((m) => CURRENCIES.includes(m.currency));
    })
    .sort((a, b) => b.transaction.date.localeCompare(a.transaction.date));
}

export function cashBalances(txs: Transaction[]) {
  const balances = new Map<string, number>();
  for (const m of cashMovements(txs))
    balances.set(m.currency, (balances.get(m.currency) ?? 0) + m.amount);
  return balances;
}

/** Preserve negative balances during validation, unlike the display-only holdings. */
export function invalidTransactionIds(txs: Transaction[]) {
  const balances = new Map<string, number>();
  const invalid = new Set<string>();
  const grouped = new Map<string, Transaction[]>();
  for (const leg of transactionLegs(txs)) {
    const legs = grouped.get(leg.id) ?? [];
    legs.push(leg);
    grouped.set(leg.id, legs);
  }
  const nextBalance = (t: Transaction, before: number) =>
    t.way === "AUTO_SPLIT"
      ? before * t.amount
      : isWalletDividend(t)
        ? before + t.amount
        : t.way === "DIVIDEND" ||
            t.way === "AUTO_DIVIDEND" ||
            (t.way === "TRANSFER" && t.transferDirection === "INTERNAL")
          ? before
          : before +
            (t.way === "SELL" ||
            t.way === "WITHDRAW" ||
            (t.way === "TRANSFER" && t.transferDirection === "OUT")
              ? -t.amount
              : t.amount);
  for (const [id, legs] of grouped) {
    const changes = new Map<string, number>();
    let overspends = false;
    for (const t of legs) {
      const key = `${t.portfolioId}:${t.symbol}`;
      const before = changes.get(key) ?? balances.get(key) ?? 0;
      const after = nextBalance(t, before);
      changes.set(key, after);
      if (after < -1e-10) overspends = true;
    }
    if (overspends) {
      invalid.add(id);
      continue;
    }
    for (const [key, after] of changes) balances.set(key, after);
  }
  return invalid;
}

export function transactionAverages(
  txs: Transaction[],
  fx: (currency: string) => number = (c) => (["USD", "USDC", "USDT"].includes(c) ? 1 : 0),
) {
  const average = (way: Way) => {
    const rows = txs.filter(
      (t) => !t.deleted && t.way === way && t.quoteAmount !== undefined && t.amount > 0,
    );
    const amount = rows.reduce((s, t) => s + t.amount, 0);
    const rates = rows.map((t) => fx(t.quoteCurrency ?? "USD"));
    if (!amount || rates.some((rate) => !Number.isFinite(rate) || rate <= 0)) return null;
    const totalUsd = rows.reduce(
      (s, t, index) => s + (t.quoteAmount ?? 0) * (rates[index] ?? 0),
      0,
    );
    return { priceUsd: totalUsd / amount };
  };
  return { buy: average("BUY"), sell: average("SELL") };
}
/** Available cash counts only fiat deposits (+) and withdrawals (−); trades and fees are excluded. */
export function availableCashMovements(txs: Transaction[]) {
  return cashMovements(txs).filter(
    (m) =>
      m.transaction.assetType === "FIAT" &&
      (m.transaction.way === "DEPOSIT" || m.transaction.way === "WITHDRAW"),
  );
}

export function availableCash(txs: Transaction[]) {
  const balances = new Map<string, number>();
  for (const m of availableCashMovements(txs))
    balances.set(m.currency, (balances.get(m.currency) ?? 0) + m.amount);
  return balances;
}

/** Optionally leave out rows that would push an asset balance below zero. */
export function countedTransactions(txs: Transaction[], includeInvalid: boolean) {
  if (includeInvalid) return txs;
  const invalid = invalidTransactionIds(txs);
  return invalid.size ? txs.filter((t) => !invalid.has(t.id)) : txs;
}
