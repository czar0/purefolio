/** Display rules shared by the Connections page: what can sync, its status, and list filtering. */
import { providerName, connectionNetworks, EVM_WALLET } from "./connection-catalog";
import { supportsExchange } from "./exchange-providers";
import type { Connection } from "./types";

export type ConnectionFilter = "all" | "wallets" | "exchanges";
const EXPLORERS: Record<string, string> = {
  bitcoin: "https://mempool.space/address/",
  ethereum: "https://etherscan.io/address/",
  base: "https://basescan.org/address/",
  arbitrum: "https://arbiscan.io/address/",
  optimism: "https://optimistic.etherscan.io/address/",
  polygon: "https://polygonscan.com/address/",
  bsc: "https://bscscan.com/address/",
  avalanche: "https://snowtrace.io/address/",
  solana: "https://solscan.io/account/",
  cardano: "https://cardanoscan.io/address/",
};

export function explorerUrl(conn: Connection): string | undefined {
  const base = EXPLORERS[conn.provider === EVM_WALLET.id ? (connectionNetworks(conn)[0] ?? "ethereum") : conn.provider];
  return conn.kind === "WALLET" && conn.address && base
    ? `${base}${encodeURIComponent(conn.address)}`
    : undefined;
}

export type ConnectionStatus =
  "syncing" | "attention" | "setup-only" | "needs-keys" | "synced" | "not-synced";

export interface ConnectionContext {
  /** The portfolio the connection imports into still exists. */
  hasPortfolio: boolean;
  /** Exchange keys are saved on this device. */
  hasKeys: boolean;
}

/** A sync can run for wallets, and for live exchanges whose keys are on this device. */
export function canSync(conn: Connection, ctx: ConnectionContext): boolean {
  if (!ctx.hasPortfolio) return false;
  if (conn.kind === "WALLET") return true;
  return supportsExchange(conn.provider) && ctx.hasKeys;
}

export function connectionStatus(
  conn: Connection,
  ctx: ConnectionContext,
  syncing: boolean,
): ConnectionStatus {
  if (syncing) return "syncing";
  if (conn.lastError) return "attention";
  if (conn.kind === "EXCHANGE" && !supportsExchange(conn.provider)) return "setup-only";
  if (conn.kind === "EXCHANGE" && !ctx.hasKeys) return "needs-keys";
  return conn.lastSyncedAt ? "synced" : "not-synced";
}

export const STATUS_LABEL: Record<ConnectionStatus, string> = {
  syncing: "Syncing…",
  attention: "Needs attention",
  "setup-only": "Setup only",
  "needs-keys": "Needs keys",
  synced: "Synced",
  "not-synced": "Not synced",
};

export function filterConnections(
  list: Connection[],
  filter: ConnectionFilter,
  query: string,
): Connection[] {
  const q = query.trim().toLowerCase();
  return list.filter((c) => {
    if (filter === "wallets" && c.kind !== "WALLET") return false;
    if (filter === "exchanges" && c.kind !== "EXCHANGE") return false;
    if (!q) return true;
    return `${c.name} ${providerName(c.kind, c.provider)} ${c.address ?? ""} ${c.ensName ?? ""} ${connectionNetworks(c).map((id) => providerName("WALLET", id)).join(" ")}`
      .toLowerCase()
      .includes(q);
  });
}

export function relativeTime(timestamp: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - timestamp) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(timestamp).toLocaleDateString();
}
