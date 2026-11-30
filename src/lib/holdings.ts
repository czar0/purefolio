import type { AssetType, Transaction } from "./types";
import { transactionLegs } from "./transaction-legs";
import { isWalletDividend } from "./asset-transactions";

export interface Holding {
  symbol: string;
  ticker: string;
  name: string;
  assetType: AssetType;
  quantity: number;
  /** Cost of the quantity still held, in USD (average-cost method). */
  costUsd: number;
  realizedUsd: number;
}

/** USD value of one unit of a currency; unknown currencies count as USD. */
export type FxToUsd = (currency: string) => number;

const EPS = 1e-12;

/**
 * Average-cost holdings. Buys add quantity and cost (fee included when paid in the
 * quote currency). Sells remove quantity at average cost and book realized gain.
 * Deposits/withdrawals move quantity at the current average cost.
 */
export function computeHoldings(txs: Transaction[], fx: FxToUsd): Holding[] {
  const map = new Map<string, Holding>();
  const sorted = transactionLegs(txs);
  for (const t of sorted) {
    let h = map.get(t.symbol);
    if (!h) {
      h = {
        symbol: t.symbol,
        ticker: t.ticker,
        name: t.name,
        assetType: t.assetType,
        quantity: 0,
        costUsd: 0,
        realizedUsd: 0,
      };
      map.set(t.symbol, h);
    }
    const avg = h.quantity > EPS ? h.costUsd / h.quantity : 0;
    const quoteUsd = (t.quoteAmount ?? 0) * fx(t.quoteCurrency ?? "USD");
    const feeUsd =
      t.feeAmount && t.feeCurrency && t.feeCurrency === t.quoteCurrency
        ? t.feeAmount * fx(t.feeCurrency)
        : 0;
    switch (t.way) {
      case "BUY":
        h.quantity += t.amount;
        h.costUsd += quoteUsd + feeUsd;
        break;
      case "SELL": {
        const qty = Math.min(t.amount, Math.max(h.quantity, 0));
        // Settlement of an uncosted deposit must not invent a gain equal to the amount spent.
        if (!t.settlement || avg > 0) h.realizedUsd += quoteUsd - feeUsd - avg * qty;
        h.quantity -= t.amount;
        h.costUsd -= avg * qty;
        break;
      }
      case "DEPOSIT":
        h.quantity += t.amount;
        h.costUsd += quoteUsd > 0 ? quoteUsd : avg * t.amount;
        break;
      case "TRANSFER":
        if (t.transferDirection === "INTERNAL") break;
        if (t.transferDirection === "OUT") {
          h.costUsd -= avg * Math.min(t.amount, Math.max(h.quantity, 0));
          h.quantity -= t.amount;
        } else {
          h.quantity += t.amount;
          h.costUsd += quoteUsd > 0 ? quoteUsd : avg * t.amount;
        }
        break;
      case "DIVIDEND":
      case "AUTO_DIVIDEND":
        // Received tokens are valued in holdings, not credited a second time as quote income.
        if (isWalletDividend(t)) h.quantity += t.amount;
        else h.realizedUsd += quoteUsd - feeUsd;
        break;
      case "AUTO_SPLIT":
        h.quantity *= t.amount;
        break;
      case "WITHDRAW":
        h.quantity -= t.amount;
        h.costUsd -= avg * Math.min(t.amount, Math.max(h.quantity + t.amount, 0));
        break;
    }
    if (h.quantity <= EPS) {
      h.costUsd = 0;
    }
  }
  return [...map.values()].map((h) => ({ ...h, quantity: Math.max(h.quantity, 0) }));
}

/** Quantity of a symbol held at a given time (ms). */
export function quantityAt(txs: Transaction[], symbol: string, time: number): number {
  let q = 0;
  for (const t of transactionLegs(txs)) {
    if (
      (t.way === "TRANSFER" && t.transferDirection === "INTERNAL") ||
      t.deleted ||
      t.symbol !== symbol ||
      Date.parse(t.date) > time
    )
      continue;
    if (t.way === "AUTO_SPLIT") q *= t.amount;
    else if (isWalletDividend(t)) q += t.amount;
    else if (t.way !== "DIVIDEND" && t.way !== "AUTO_DIVIDEND") {
      q +=
        t.way === "BUY" ||
        t.way === "DEPOSIT" ||
        (t.way === "TRANSFER" && t.transferDirection !== "OUT")
          ? t.amount
          : -t.amount;
    }
  }
  return Math.max(q, 0);
}
