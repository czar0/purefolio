import type { Transaction } from "./types";

export function isWalletDividend(transaction: Transaction): boolean {
  return (
    (transaction.way === "DIVIDEND" || transaction.way === "AUTO_DIVIDEND") &&
    transaction.amount > 0 &&
    transaction.transferTo
      ?.trim()
      .toUpperCase()
      .replace(/[\s_]+/g, "_") === "MY_WALLET"
  );
}

/** Match legacy untyped crypto rows without conflating explicitly typed stocks. */
export function matchesAsset(transaction: Transaction, symbol: string): boolean {
  return (
    transaction.symbol === symbol ||
    (transaction.assetType === "OTHER" &&
      transaction.symbol === transaction.ticker &&
      symbol === `${transaction.ticker}-USD`)
  );
}
