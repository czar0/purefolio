export type Way =
  | "BUY"
  | "SELL"
  | "DEPOSIT"
  | "WITHDRAW"
  | "TRANSFER"
  | "DIVIDEND"
  | "AUTO_DIVIDEND"
  | "AUTO_SPLIT";
export type AssetType = "CRYPTO" | "STOCK" | "ETF" | "INDEX" | "FIAT" | "OTHER";

/** Every synced record carries updatedAt (ms) and an optional delete marker. */
export interface SyncMeta {
  id: string;
  updatedAt: number;
  deleted?: boolean;
}

export interface Portfolio extends SyncMeta {
  name: string;
  includeCash?: boolean;
}

export interface Transaction extends SyncMeta {
  portfolioId: string;
  date: string; // ISO
  way: Way;
  /** Market symbol used for prices, e.g. BTC-USD, AAPL, EUR */
  symbol: string;
  ticker: string;
  name: string;
  assetType: AssetType;
  amount: number;
  quoteAmount?: number;
  quoteCurrency?: string;
  feeAmount?: number;
  feeCurrency?: string;
  exchange?: string;
  notes?: string;
  importKey?: string;
  transferDirection?: "IN" | "OUT" | "INTERNAL";
  transferFrom?: string;
  transferTo?: string;
  /** Set on rows a connection added, so later syncs only adjust that connection's own rows. */
  connectionId?: string;
  /** Network a multi-network wallet read this row from, so each network is tracked on its own. */
  network?: string;
  /** ERC-20 identity and units; unknown tickers never identify a contract. */
  contractAddress?: string;
  decimals?: number;
  /** Explorer link for imported on-chain activity. */
  externalUrl?: string;
}

export type ConnectionKind = "WALLET" | "EXCHANGE";

/** A linked wallet or exchange. Synced between devices; API keys are not (see ConnectionSecret). */
export interface Connection extends SyncMeta {
  portfolioId: string;
  name: string;
  kind: ConnectionKind;
  /** Chain id for wallets, exchange id for exchanges (see connection-catalog.ts). */
  provider: string;
  /** Networks an "evm" wallet tracks under its one address. */
  networks?: string[];
  address?: string;
  /** Entered ENS name; the resolved address above is pinned until the user reconnects. */
  ensName?: string;
  lastSyncedAt?: number;
  /** Inclusive watermark for indexed EVM transfer history. */
  historySyncedAt?: number;
  lastError?: string;
}

/** Exchange API keys, kept only on the device where they were typed. */
export interface ConnectionSecret {
  id: string;
  apiKey: string;
  apiSecret: string;
  passphrase?: string;
  balanceConsent?: boolean;
  lastNonce?: number;
}

export interface WalletBalance {
  symbol: string;
  ticker: string;
  name: string;
  amount: number;
  /** Set when the balance was read for one network of a multi-network wallet. */
  network?: string;
  contractAddress?: string;
  decimals?: number;
}

export interface WatchItem extends SyncMeta {
  symbol: string;
  ticker: string;
  name: string;
  assetType: AssetType;
}

export interface Device {
  peerId: string;
  name: string;
  pairedAt: number;
  lastSeen?: number;
}

export interface Quote {
  symbol: string;
  name: string;
  currency: string;
  price: number;
  priceUsd: number;
  change: number;
  changePct: number;
  spark: number[];
}

export interface AssetNews {
  title: string;
  publisher: string;
  link: string;
  time: number;
  thumb?: string;
}

export interface AssetMarketData {
  rank: number | null;
  marketCapUsd: number | null;
  marketCapChangePct: number | null;
  low24hUsd: number | null;
  high24hUsd: number | null;
  volume24hUsd: number | null;
  volume24hUnits: number | null;
  circulatingSupply: number | null;
  low52wUsd: number | null;
  high52wUsd: number | null;
}

export interface AssetProfile {
  description: string;
  links: { label: string; url: string }[];
}

export interface AssetDetails {
  news: AssetNews[];
  market: AssetMarketData;
  profile: AssetProfile | null;
}

export interface AnalystRating {
  score: number;
  grade: string | null;
  outlook: string | null;
  reviewDate: string | null;
  breakdown: { label: string; score: number }[];
  url: string;
}

/** Price/chart feed per asset class; chosen in Settings, stored locally. */
export type CryptoProvider = "coingecko" | "yahoo";
export type MarketProvider = "yahoo";
export interface DataProviders {
  crypto: CryptoProvider;
  market: MarketProvider;
}
export const DEFAULT_PROVIDERS: DataProviders = { crypto: "yahoo", market: "yahoo" };
