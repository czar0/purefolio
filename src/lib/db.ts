import Dexie, { type Table } from "dexie";
import type {
  Connection,
  ConnectionSecret,
  Device,
  Portfolio,
  Transaction,
  WatchItem,
} from "./types";

class AppDB extends Dexie {
  portfolios!: Table<Portfolio, string>;
  transactions!: Table<Transaction, string>;
  watchlist!: Table<WatchItem, string>;
  devices!: Table<Device, string>;
  connections!: Table<Connection, string>;
  /** Device-local: never broadcast to linked devices. */
  connectionSecrets!: Table<ConnectionSecret, string>;
  constructor() {
    super("purefolio");
    this.version(1).stores({
      portfolios: "id, updatedAt",
      transactions: "id, portfolioId, symbol, updatedAt, importKey",
      watchlist: "id, updatedAt",
      devices: "peerId",
    });
    this.version(2).stores({
      transactions: "id, portfolioId, symbol, updatedAt, importKey, connectionId",
      connections: "id, updatedAt",
      connectionSecrets: "id",
    });
  }
}

export const db = new AppDB();
export type SyncTable = "portfolios" | "transactions" | "watchlist" | "connections";
export const SYNC_TABLES: SyncTable[] = ["portfolios", "transactions", "watchlist", "connections"];

type Listener = (table: SyncTable, rows: unknown[]) => void;
const listeners = new Set<Listener>();
export function onLocalChange(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const uid = () => crypto.randomUUID();

/** Local write: stamps updatedAt and tells the sync layer. */
export async function save<T extends { id: string; updatedAt: number }>(
  table: SyncTable,
  rows: T[],
) {
  const now = Date.now();
  const stamped = rows.map((r) => ({ ...r, updatedAt: now }));
  await (db[table] as unknown as Table<T, string>).bulkPut(stamped);
  listeners.forEach((l) => l(table, stamped));
}

export async function remove(table: SyncTable, ids: string[]) {
  const t = db[table] as unknown as Table<
    { id: string; updatedAt: number; deleted?: boolean },
    string
  >;
  const rows = (await t.bulkGet(ids)).filter((r): r is NonNullable<typeof r> => !!r);
  await save(
    table,
    rows.map((r) => ({ ...r, deleted: true })),
  );
}

/** Remote merge: last write wins per record. Returns nothing to rebroadcast. */
export async function mergeRemote(table: SyncTable, rows: { id: string; updatedAt: number }[]) {
  const t = db[table] as unknown as Table<{ id: string; updatedAt: number }, string>;
  await db.transaction("rw", t, async () => {
    const existing = await t.bulkGet(rows.map((r) => r.id));
    const newer = rows.filter((r, i) => !existing[i] || existing[i]!.updatedAt < r.updatedAt);
    if (newer.length) await t.bulkPut(newer);
  });
}

export async function ensureDefaultPortfolio(): Promise<string> {
  const all = (await db.portfolios.toArray()).filter((p) => !p.deleted);
  if (all[0]) return all[0].id;
  const id = uid();
  await save("portfolios", [{ id, name: "Main Portfolio", updatedAt: 0 }]);
  return id;
}
