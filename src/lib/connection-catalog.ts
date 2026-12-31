/** Client-safe lists behind the Connections screens: chains, exchanges and brokers. */
import type { Connection } from "./types";

export type ChainFamily = "evm" | "bitcoin" | "solana" | "cardano";

export interface WalletChain {
  id: string;
  name: string;
  /** Ticker of the chain's own coin, also used for its icon. */
  ticker: string;
  family: ChainFamily;
  placeholder: string;
}

export const WALLET_CHAINS: WalletChain[] = [
  { id: "ethereum", name: "Ethereum", ticker: "ETH", family: "evm", placeholder: "0x…" },
  { id: "bitcoin", name: "Bitcoin", ticker: "BTC", family: "bitcoin", placeholder: "bc1…" },
  { id: "solana", name: "Solana", ticker: "SOL", family: "solana", placeholder: "Solana address" },
  { id: "base", name: "Base", ticker: "ETH", family: "evm", placeholder: "0x…" },
  { id: "arbitrum", name: "Arbitrum", ticker: "ARB", family: "evm", placeholder: "0x…" },
  { id: "optimism", name: "Optimism", ticker: "OP", family: "evm", placeholder: "0x…" },
  { id: "polygon", name: "Polygon", ticker: "POL", family: "evm", placeholder: "0x…" },
  { id: "bsc", name: "BNB Chain", ticker: "BNB", family: "evm", placeholder: "0x…" },
  { id: "avalanche", name: "Avalanche", ticker: "AVAX", family: "evm", placeholder: "0x…" },
  { id: "cardano", name: "Cardano", ticker: "ADA", family: "cardano", placeholder: "addr1…" },
];

/** One wallet entry for every network that shares the 0x… address format. */
export const EVM_WALLET: WalletChain = {
  id: "evm",
  name: "Ethereum & EVM Networks",
  ticker: "ETH",
  family: "evm",
  placeholder: "0x…",
};

export const EVM_NETWORKS: WalletChain[] = WALLET_CHAINS.filter((c) => c.family === "evm");

/** What the wallet picker offers: the merged entry first, then chains with their own address format. */
export const WALLET_OPTIONS: WalletChain[] = [
  EVM_WALLET,
  ...WALLET_CHAINS.filter((c) => c.family !== "evm"),
];

export function chainById(id: string): WalletChain | undefined {
  return id === EVM_WALLET.id ? EVM_WALLET : WALLET_CHAINS.find((c) => c.id === id);
}

export function isEvmNetwork(id: string): boolean {
  return EVM_NETWORKS.some((c) => c.id === id);
}

/** Networks a 0x… wallet connection reads; older connections track the single chain they were added for. */
export function connectionNetworks(conn: Pick<Connection, "kind" | "provider" | "networks">): string[] {
  if (conn.kind !== "WALLET" || chainById(conn.provider)?.family !== "evm") return [];
  if (conn.provider !== EVM_WALLET.id) return [conn.provider];
  return EVM_NETWORKS.map((c) => c.id).filter((id) => conn.networks?.includes(id));
}

/**
 * Networks other connections already track for this address, with the connection's name.
 * Tracking one network twice would count its balances twice.
 */
export function claimedNetworks(
  connections: Connection[],
  address: string,
  exceptId?: string,
): Map<string, string> {
  const claimed = new Map<string, string>();
  const key = address.trim().toLowerCase();
  for (const c of connections) {
    if (c.deleted || c.id === exceptId || c.address?.trim().toLowerCase() !== key) continue;
    for (const network of connectionNetworks(c)) if (!claimed.has(network)) claimed.set(network, c.name);
  }
  return claimed;
}

const ADDRESS_PATTERNS: Record<ChainFamily, RegExp> = {
  evm: /^0x[0-9a-fA-F]{40}$/,
  bitcoin:
    /^(bc1[02-9ac-hj-np-z]{11,71}|BC1[02-9AC-HJ-NP-Z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/,
  solana: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
  cardano: /^addr1[0-9a-z]{50,110}$/,
};

/** Shape check only: a public address for that chain, never a private key or seed phrase. */
export function isValidAddress(chainId: string, address: string): boolean {
  const chain = chainById(chainId);
  return !!chain && ADDRESS_PATTERNS[chain.family].test(address.trim());
}

/** EVM addresses differ only by letter case; other chains are case-sensitive. */
export function addressKey(chainId: string, address: string): string {
  const a = address.trim();
  return `${chainId}:${chainById(chainId)?.family === "evm" ? a.toLowerCase() : a}`;
}

export function shortAddress(address: string): string {
  return address.length > 14 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address;
}

export interface Exchange {
  id: string;
  name: string;
  /** Some exchanges issue a third value alongside the key and secret. */
  passphrase?: boolean;
}

export const EXCHANGES: Exchange[] = [
  { id: "binance", name: "Binance" },
  { id: "coinbase", name: "Coinbase" },
  { id: "kraken", name: "Kraken" },
  { id: "kucoin", name: "KuCoin", passphrase: true },
  { id: "bybit", name: "Bybit" },
  { id: "okx", name: "OKX", passphrase: true },
  { id: "gemini", name: "Gemini" },
  { id: "bitstamp", name: "Bitstamp" },
  { id: "bitfinex", name: "Bitfinex" },
  { id: "crypto-com", name: "Crypto.com Exchange" },
  { id: "gate", name: "Gate.io" },
  { id: "mexc", name: "MEXC" },
  { id: "bitget", name: "Bitget", passphrase: true },
  { id: "htx", name: "HTX" },
  { id: "bitvavo", name: "Bitvavo" },
  { id: "binance-us", name: "Binance.US" },
  { id: "bitpanda", name: "Bitpanda" },
  { id: "deribit", name: "Deribit" },
  { id: "poloniex", name: "Poloniex" },
  { id: "bitmart", name: "BitMart" },
];

export function exchangeById(id: string): Exchange | undefined {
  return EXCHANGES.find((e) => e.id === id);
}

export interface Broker {
  id: string;
  name: string;
  region: string;
}

export const BROKERS: Broker[] = [
  { id: "alpaca", name: "Alpaca", region: "United States" },
  { id: "schwab", name: "Charles Schwab", region: "United States" },
  { id: "fidelity", name: "Fidelity", region: "United States" },
  { id: "ibkr", name: "Interactive Brokers", region: "Worldwide" },
  { id: "robinhood", name: "Robinhood", region: "United States" },
  { id: "etrade", name: "E*TRADE", region: "United States" },
  { id: "vanguard", name: "Vanguard", region: "United States" },
  { id: "webull", name: "Webull", region: "United States" },
  { id: "questrade", name: "Questrade", region: "Canada" },
  { id: "wealthsimple", name: "Wealthsimple", region: "Canada" },
  { id: "trading212", name: "Trading 212", region: "Europe" },
  { id: "degiro", name: "DEGIRO", region: "Europe" },
  { id: "trade-republic", name: "Trade Republic", region: "Europe" },
  { id: "scalable", name: "Scalable Capital", region: "Europe" },
  { id: "xtb", name: "XTB", region: "Europe" },
  { id: "saxo", name: "Saxo", region: "Worldwide" },
  { id: "revolut", name: "Revolut", region: "Europe" },
  { id: "freetrade", name: "Freetrade", region: "United Kingdom" },
  { id: "fineco", name: "Fineco", region: "Italy" },
  { id: "directa", name: "Directa", region: "Italy" },
  { id: "zerodha", name: "Zerodha", region: "India" },
];

export function providerName(kind: "WALLET" | "EXCHANGE", provider: string): string {
  return (kind === "WALLET" ? chainById(provider)?.name : exchangeById(provider)?.name) ?? provider;
}
