import { chainById, connectionNetworks, EVM_WALLET } from "./connection-catalog";
import { db, remove, save } from "./db";
import type { Connection, Transaction, WalletBalance } from "./types";
import type { WalletToken } from "./wallet-sources";
import type { WalletBalancesResult } from "./wallet.functions";

const assetKey = (network: string | undefined, symbol: string) => `${network ?? ""}|${symbol}`;

/**
 * Rows needed so a connection's own transfers add up to the balances just read.
 * Only assets present in `balances` are touched, and a multi-network wallet tracks each
 * network on its own. Row ids are deterministic per connection, network, asset and
 * sequence, so two linked devices syncing the same change write the same row instead of
 * counting it twice.
 */
export function reconcileBalances(
  conn: Pick<Connection, "id" | "portfolioId" | "name">,
  existing: Transaction[],
  balances: WalletBalance[],
  nowIso: string,
): Transaction[] {
  const tracked = new Map<string, number>();
  const sequence = new Map<string, number>();
  for (const t of existing) {
    if (t.connectionId !== conn.id) continue;
    const key = assetKey(t.network, t.symbol);
    sequence.set(key, (sequence.get(key) ?? 0) + 1);
    if (t.deleted || t.way !== "TRANSFER" || t.transferDirection === "INTERNAL") continue;
    const signed = t.transferDirection === "OUT" ? -t.amount : t.amount;
    tracked.set(key, (tracked.get(key) ?? 0) + signed);
  }
  const rows: Transaction[] = [];
  for (const b of balances) {
    const key = assetKey(b.network, b.symbol);
    const diff = Number((b.amount - (tracked.get(key) ?? 0)).toPrecision(12));
    if (Math.abs(diff) <= Math.max(1e-9, Math.abs(b.amount) * 1e-9)) continue;
    const incoming = diff > 0;
    const networkName = b.network ? (chainById(b.network)?.name ?? b.network) : "";
    rows.push({
      id: `${conn.id}:${b.network ? `${b.network}:` : ""}${b.contractAddress ?? b.ticker}:${sequence.get(key) ?? 0}`,
      updatedAt: 0,
      portfolioId: conn.portfolioId,
      date: nowIso,
      way: "TRANSFER",
      symbol: b.symbol,
      ticker: b.ticker,
      name: b.name,
      assetType: "CRYPTO",
      amount: Math.abs(diff),
      exchange: conn.name,
      notes: `Balance synced from ${conn.name}${networkName ? ` · ${networkName}` : ""}`,
      connectionId: conn.id,
      ...(b.contractAddress ? { contractAddress: b.contractAddress } : {}),
      ...(b.decimals !== undefined ? { decimals: b.decimals } : {}),
      ...(b.network ? { network: b.network } : {}),
      transferDirection: incoming ? "IN" : "OUT",
      transferFrom: incoming ? "OTHER" : "MY_WALLET",
      transferTo: incoming ? "MY_WALLET" : "OTHER",
    });
  }
  return rows;
}

/** Retain contract identity so absent indexed tokens can still be checked, including zero balances. */
export function trackedWalletTokens(rows: Transaction[]): WalletToken[] {
  const tokens = new Map<string, WalletToken>();
  for (const t of rows) {
    if (t.deleted || !t.contractAddress || t.decimals === undefined) continue;
    tokens.set(`${t.network ?? ""}:${t.contractAddress}`, { contractAddress: t.contractAddress, decimals: t.decimals, symbol: t.symbol, ticker: t.ticker, name: t.name, ...(t.network ? { network: t.network } : {}) });
  }
  return [...tokens.values()];
}

export type FetchBalances = (a: {
  data: { chain: string; address: string; networks?: string[]; tokens?: WalletToken[] };
}) => Promise<WalletBalancesResult>;

/** Balances of the chosen networks only; balances without a network always count. */
export function balancesForNetworks(balances: WalletBalance[], networks: string[]): WalletBalance[] {
  return balances.filter((b) => !b.network || networks.includes(b.network));
}

/** Records the difference between a connection's own rows and the balances just read. */
export async function applyBalances(conn: Connection, balances: WalletBalance[], failed: string[] = [], date = new Date().toISOString(), warnings: string[] = []) {
  const existing = await db.transactions.where("connectionId").equals(conn.id).toArray();
  const rows = reconcileBalances(conn, existing, balances, date);
  if (rows.length) await save("transactions", rows);
  const next: Connection = { ...conn, lastSyncedAt: Date.now() };
  delete next.lastError;
  if (failed.length)
    next.lastError = `${failed.map((id) => chainById(id)?.name ?? id).join(", ")} couldn't be read this time. Other networks are up to date.`;
  if (warnings.length) next.lastError = [next.lastError, ...warnings].filter(Boolean).join(" ");
  await save("connections", [next]);
  return {
    changed: rows.length,
    assets: new Set(balances.filter((b) => b.amount > 0).map((b) => b.symbol)).size,
    failed,
  };
}

/** Reads a wallet's balances and records the difference. Throws with a readable message. */
export async function syncConnection(conn: Connection, fetchBalances: FetchBalances) {
  if (conn.kind === "WALLET" && !conn.address)
    throw new Error("Syncing isn't available for this connection yet.");
  const multi = conn.kind === "WALLET" && conn.provider === EVM_WALLET.id;
  const networks = multi ? connectionNetworks(conn) : [];
  if (multi && !networks.length)
    throw new Error("Choose at least one network for this wallet before syncing.");
  const portfolio = await db.portfolios.get(conn.portfolioId);
  if (!portfolio || portfolio.deleted)
    throw new Error("The portfolio this connection adds to no longer exists.");
  const previous = await db.transactions.where("connectionId").equals(conn.id).toArray();
  const tokens = trackedWalletTokens(previous);
  let res: WalletBalancesResult;
  try {
    res = await fetchBalances({
      data: { chain: conn.provider, address: conn.address ?? "", ...(multi ? { networks } : {}), ...(tokens.length ? { tokens } : {}) },
    });
  } catch {
    res = { ok: false, error: "This connection couldn't be read right now. Check your keys and try again." };
  }
  if (!res.ok) {
    await save("connections", [{ ...conn, lastError: res.error }]);
    throw new Error(res.error);
  }
  return applyBalances(
    conn,
    multi ? balancesForNetworks(res.balances, networks) : res.balances,
    res.failed ?? [],
    new Date().toISOString(),
    res.warnings ?? [],
  );
}

/**
 * Changes which networks a 0x… wallet tracks. A removed network's transfers are removed
 * with it, so its balances stop counting; added networks are picked up by the next sync.
 */
export async function setConnectionNetworks(conn: Connection, networks: string[]): Promise<Connection> {
  const rows = (await db.transactions.where("connectionId").equals(conn.id).toArray()).filter(
    (t) => !t.deleted,
  );
  // A wallet added for one network has rows without a network: label them before it tracks more.
  const legacy = conn.provider !== EVM_WALLET.id ? conn.provider : undefined;
  const unlabeled = legacy ? rows.filter((t) => !t.network) : [];
  if (legacy && unlabeled.length)
    await save(
      "transactions",
      unlabeled.map((t) => ({ ...t, network: legacy })),
    );
  const dropped = rows.filter((t) => !networks.includes(t.network ?? legacy ?? ""));
  if (dropped.length)
    await remove(
      "transactions",
      dropped.map((t) => t.id),
    );
  const next: Connection = { ...conn, provider: EVM_WALLET.id, networks };
  delete next.lastError;
  await save("connections", [next]);
  return next;
}

export async function deleteConnection(conn: Connection, removeTransactions: boolean) {
  if (removeTransactions) {
    const rows = await db.transactions.where("connectionId").equals(conn.id).toArray();
    await remove(
      "transactions",
      rows.filter((t) => !t.deleted).map((t) => t.id),
    );
  }
  await db.connectionSecrets.delete(conn.id);
  await remove("connections", [conn.id]);
}
