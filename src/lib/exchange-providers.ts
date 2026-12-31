/** Public account scopes; keep these identical in add and key-management flows. */
export const LIVE_EXCHANGES = ["kraken", "binance", "binance-us", "mexc", "kucoin", "okx", "gate", "bitget", "bitvavo", "poloniex"] as const;
export type LiveExchange = typeof LIVE_EXCHANGES[number];
export function supportsExchange(id: string): id is LiveExchange { return LIVE_EXCHANGES.some(p => p === id); }
export function exchangeScope(id: string): string {
  if (id === "kucoin") return "Main and trading accounts only; margin, futures and Earn are excluded. Use a version 2 API key with General permission.";
  if (id === "okx") return "Funding plus trading cash balances only; derivatives positions and Earn are excluded. Use a global OKX read-only key and API passphrase.";
  if (id === "bitget") return "Classic spot account only; funding, unified accounts, futures and Earn are excluded. Use read-only access and your API passphrase.";
  if (id === "kraken") return "Current crypto balances only. Enable Query Funds; use a dedicated key without API-key 2FA.";
  if (id === "binance" || id === "binance-us" || id === "mexc") return "Spot account only; futures, margin, funding and Earn are excluded. Use a system-generated HMAC key with account reading enabled.";
  if (id === "gate" || id === "poloniex") return "Spot account only; futures, margin, funding and Earn are excluded. Use an HMAC key with read-only spot access.";
  if (id === "bitvavo") return "Available balances plus funds reserved in open orders. Use a read-only API key.";
  return "Local setup only; live sync is not available yet.";
}
