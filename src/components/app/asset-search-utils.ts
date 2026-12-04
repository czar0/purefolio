import type { AssetType } from "@/lib/types";

export interface PickedAsset {
  symbol: string;
  ticker: string;
  name: string;
  assetType: AssetType;
}

export function typeFromYahoo(type: string): AssetType {
  if (type === "CRYPTOCURRENCY") return "CRYPTO";
  if (type === "ETF" || type === "MUTUALFUND") return "ETF";
  if (type === "INDEX") return "INDEX";
  return "STOCK";
}

export function tickerOf(symbol: string, type: AssetType) {
  return type === "CRYPTO" ? symbol.replace(/-[A-Z]+$/, "") : symbol.replace(/^\^/, "");
}
