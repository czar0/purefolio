import type { Way } from "@/lib/types";

/** Colour classes per transaction type: filled chip for tags, and the solid button colour for the add form. */
export const WAY_TAG: Record<Way, string> = {
  BUY: "bg-gain-soft text-gain border-gain/50",
  SELL: "bg-loss-soft text-loss border-loss/50",
  TRANSFER: "bg-tag-transfer/15 text-tag-transfer border-tag-transfer/50",
  DIVIDEND: "bg-tag-dividend/15 text-tag-dividend border-tag-dividend/50",
  AUTO_DIVIDEND: "bg-tag-dividend/15 text-tag-dividend border-tag-dividend/50",
  DEPOSIT: "bg-tag-deposit/15 text-tag-deposit border-tag-deposit/50",
  WITHDRAW: "bg-tag-withdraw/15 text-tag-withdraw border-tag-withdraw/50",
  AUTO_SPLIT: "bg-tag-split/15 text-tag-split border-tag-split/50",
};
export const WAY_SOLID: Record<Way, string> = {
  BUY: "bg-gain text-background hover:bg-gain/90",
  SELL: "bg-loss text-background hover:bg-loss/90",
  TRANSFER: "bg-tag-transfer text-background hover:bg-tag-transfer/90",
  DIVIDEND: "bg-tag-dividend text-background hover:bg-tag-dividend/90",
  AUTO_DIVIDEND: "bg-tag-dividend text-background hover:bg-tag-dividend/90",
  DEPOSIT: "bg-tag-deposit text-background hover:bg-tag-deposit/90",
  WITHDRAW: "bg-tag-withdraw text-background hover:bg-tag-withdraw/90",
  AUTO_SPLIT: "bg-tag-split text-background hover:bg-tag-split/90",
};

export const ENDPOINT_LABELS: Record<string, string> = {
  EXCHANGE: "Exchange",
  MY_WALLET: "My Wallet",
  OTHER_WALLET: "Other Wallet (not yours)",
  AIRDROP: "Airdrop",
  MINING: "Mining",
  FORK: "Fork",
  DIVIDENDS: "Dividends / Staking",
  OTHER: "Other / Unknown",
};
export const FROM_OPTIONS = [
  "EXCHANGE",
  "MY_WALLET",
  "OTHER_WALLET",
  "AIRDROP",
  "MINING",
  "FORK",
  "DIVIDENDS",
  "OTHER",
];
export const TO_OPTIONS = ["EXCHANGE", "MY_WALLET", "OTHER_WALLET", "OTHER"];
const OWNED = new Set(["EXCHANGE", "MY_WALLET"]);
/** Direction implied by the From/To picker. */
export function directionFor(from: string, to: string): "IN" | "OUT" | "INTERNAL" {
  if (OWNED.has(from) && OWNED.has(to)) return "INTERNAL";
  return OWNED.has(to) ? "IN" : "OUT";
}
export function endpointLabel(v?: string, exchange?: string) {
  if (!v) return "—";
  const k = v.toUpperCase().replace(/[\s/-]+/g, "_");
  if (k === "EXCHANGE" && exchange) return exchange;
  return ENDPOINT_LABELS[k] ?? v;
}
