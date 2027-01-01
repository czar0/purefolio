import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, onLocalChange, save, SYNC_TABLES } from "@/lib/db";
import {
  deleteConnection,
  syncConnection,
  applyBalances,
  setConnectionNetworks,
} from "@/lib/connection-sync";
import type { Connection, Transaction } from "@/lib/types";

const conn: Connection = {
  id: "wallet-1",
  updatedAt: 0,
  portfolioId: "portfolio-1",
  name: "Wallet",
  kind: "WALLET",
  provider: "ethereum",
  address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
};

beforeEach(async () => {
  await db.delete();
  await db.open();
  await save("portfolios", [{ id: conn.portfolioId, updatedAt: 0, name: "Main" }]);
});
afterEach(async () => {
  await db.delete();
});

describe("Connection storage", () => {
  it("upgrades version 1 without losing existing portfolios or transactions", async () => {
    await db.delete();
    const old = new Dexie("purefolio");
    old.version(1).stores({
      portfolios: "id, updatedAt",
      transactions: "id, portfolioId, symbol, updatedAt, importKey",
      watchlist: "id, updatedAt",
      devices: "peerId",
    });
    await old.open();
    await old.table("portfolios").put({ id: "old-portfolio", updatedAt: 1, name: "Existing" });
    await old.table("transactions").put({
      id: "old-transaction",
      portfolioId: "old-portfolio",
      symbol: "BTC-USD",
      updatedAt: 1,
    });
    old.close();
    await db.open();
    expect((await db.portfolios.get("old-portfolio"))?.name).toBe("Existing");
    expect((await db.transactions.get("old-transaction"))?.symbol).toBe("BTC-USD");
    await save("connections", [conn]);
    expect((await db.connections.get(conn.id))?.name).toBe("Wallet");
  });

  it("keeps keys device-local while broadcasting only connection metadata", async () => {
    const changes: { table: string; rows: unknown[] }[] = [];
    const off = onLocalChange((table, rows) => changes.push({ table, rows }));
    try {
      await db.connectionSecrets.put({
        id: "exchange-1",
        apiKey: "test-key",
        apiSecret: "test-secret",
      });
      await save("connections", [
        { ...conn, id: "exchange-1", kind: "EXCHANGE", provider: "kraken" },
      ]);
      expect(SYNC_TABLES).toContain("connections");
      expect(SYNC_TABLES).not.toContain("connectionSecrets");
      expect(changes).toHaveLength(1);
      expect(JSON.stringify(changes)).not.toContain("test-key");
      expect(JSON.stringify(changes)).not.toContain("test-secret");
      expect(await db.connectionSecrets.get("exchange-1")).toMatchObject({ apiKey: "test-key" });
    } finally {
      off();
    }
  });

  it("persists balance changes once, then keeps transactions by default on disconnect", async () => {
    await save("connections", [conn]);
    const fetchBalances = async () => ({
      ok: true as const,
      balances: [{ symbol: "ETH-USD", ticker: "ETH", name: "Ethereum", amount: 2 }],
    });
    await syncConnection(conn, fetchBalances);
    await syncConnection(conn, fetchBalances);
    expect(await db.transactions.count()).toBe(1);
    expect((await db.connections.get(conn.id))?.lastSyncedAt).toBeGreaterThan(0);
    await deleteConnection(conn, false);
    expect((await db.connections.get(conn.id))?.deleted).toBe(true);
    expect((await db.transactions.toArray())[0]?.deleted).not.toBe(true);
  });

  it("removes connection transactions only when explicitly chosen", async () => {
    await save("connections", [conn]);
    const tx: Transaction = {
      id: "connection-tx",
      updatedAt: 0,
      portfolioId: conn.portfolioId,
      date: "2026-01-01T00:00:00Z",
      way: "TRANSFER",
      symbol: "ETH-USD",
      ticker: "ETH",
      name: "Ethereum",
      assetType: "CRYPTO",
      amount: 1,
      connectionId: conn.id,
    };
    await save("transactions", [
      tx,
      { ...tx, id: "manual-tx", connectionId: "another-connection" },
    ]);
    await db.connectionSecrets.put({ id: conn.id, apiKey: "test-key", apiSecret: "test-secret" });
    await deleteConnection(conn, true);
    expect((await db.transactions.get("connection-tx"))?.deleted).toBe(true);
    expect((await db.transactions.get("manual-tx"))?.deleted).not.toBe(true);
    expect(await db.connectionSecrets.get(conn.id)).toBeUndefined();
  });

  it("leaves transactions untouched when a public provider fails", async () => {
    await save("connections", [conn]);
    await expect(
      syncConnection(conn, async () => ({ ok: false, error: "Try again" })),
    ).rejects.toThrow("Try again");
    expect(await db.transactions.count()).toBe(0);
    expect((await db.connections.get(conn.id))?.lastError).toBe("Try again");
    expect((await db.connections.get(conn.id))?.lastSyncedAt).toBeUndefined();
  });
});

describe("Exchange sync", () => {
  it("persists increasing Kraken nonces even when the clock does not advance", async () => {
    const { syncExchange } = await import("@/lib/exchange-sync");
    const exchange = { ...conn, kind: "EXCHANGE" as const, provider: "kraken" };
    await save("connections", [exchange]);
    await db.connectionSecrets.put({
      id: conn.id,
      apiKey: "test",
      apiSecret: "dGVzdC1zZWNyZXQ=",
      balanceConsent: true,
    });
    const clock = vi.spyOn(Date, "now").mockReturnValue(1797876000000);
    const payloads: string[] = [];
    try {
      const read = async (input: { data: { payload: string } }) => {
        payloads.push(input.data.payload);
        return { ok: true as const, balances: [] };
      };
      await syncExchange(exchange, read);
      await syncExchange(exchange, read);
      expect(payloads).toEqual(["nonce=1797876000000", "nonce=1797876000001"]);
      expect((await db.connectionSecrets.get(conn.id))?.lastNonce).toBe(1797876000001);
    } finally {
      clock.mockRestore();
    }
  });
  it("requires device-local consent and keeps signatures free of the secret", async () => {
    const { syncExchange } = await import("@/lib/exchange-sync");
    const exchange = { ...conn, kind: "EXCHANGE" as const, provider: "binance" };
    await save("connections", [exchange]);
    await expect(syncExchange(exchange, async () => ({ ok: true, balances: [] }))).rejects.toThrow(
      "Exchange Keys",
    );
    await db.connectionSecrets.put({
      id: conn.id,
      apiKey: "test",
      apiSecret: "test-secret",
      balanceConsent: true,
    });
    let request: unknown;
    const read = async (input: unknown) => {
      request = input;
      return {
        ok: true as const,
        balances: [{ symbol: "BTC-USD", ticker: "BTC", name: "Bitcoin", amount: 1 }],
      };
    };
    await syncExchange(exchange, read);
    await syncExchange(exchange, read);
    expect(JSON.stringify(request)).not.toContain("test-secret");
    expect(await db.transactions.count()).toBe(1);
    await syncExchange(exchange, async () => ({ ok: true, balances: [] }));
    expect(
      (await db.transactions.toArray()).reduce(
        (n, t) => n + (t.transferDirection === "OUT" ? -t.amount : t.amount),
        0,
      ),
    ).toBe(0);
    await expect(
      syncExchange(exchange, async () => ({ ok: false, error: "Rejected" })),
    ).rejects.toThrow("Rejected");
    expect(await db.transactions.count()).toBe(2);
  });
});

describe("Additional exchange snapshot persistence", () => {
  it.each([
    "binance-us",
    "mexc",
    "kucoin",
    "okx",
    "bitget",
    "gate",
    "bitvavo",
    "poloniex",
  ] as const)(
    "%s reconciles once, preserves balances on failure and removes absent assets only on success",
    async (provider) => {
      const { syncExchange } = await import("@/lib/exchange-sync");
      const { signedBalanceSchema } = await import("@/lib/exchange-api");
      const exchange = { ...conn, kind: "EXCHANGE" as const, provider };
      await save("connections", [exchange]);
      await db.connectionSecrets.put({
        id: conn.id,
        apiKey: "test-key",
        apiSecret: "test-secret",
        passphrase: "test-passphrase",
        balanceConsent: true,
      });
      const read = vi.fn(async (input: { data: unknown }) => {
        expect(signedBalanceSchema.safeParse(input.data).success).toBe(true);
        expect(JSON.stringify(input)).not.toContain("test-secret");
        return {
          ok: true as const,
          balances: [{ symbol: "BTC-USD", ticker: "BTC", name: "BTC", amount: 1.25 }],
        };
      });
      await syncExchange(exchange, read);
      await syncExchange(exchange, read);
      expect(await db.transactions.count()).toBe(1);
      const before = await db.transactions.toArray();
      await expect(
        syncExchange(exchange, async () => ({ ok: false, error: "Failed" })),
      ).rejects.toThrow("Failed");
      expect(await db.transactions.toArray()).toEqual(before);
      await syncExchange(exchange, async () => ({ ok: true, balances: [] }));
      expect(
        (await db.transactions.toArray()).reduce(
          (n, t) => n + (t.transferDirection === "OUT" ? -t.amount : t.amount),
          0,
        ),
      ).toBe(0);
      expect((await db.connectionSecrets.get(conn.id))?.passphrase).toBe("test-passphrase");
    },
  );
});

describe("Multi-network wallet persistence", () => {
  const multi = { ...conn, provider: "evm", networks: ["ethereum", "base"] };
  const balance = (network: string, amount: number) => ({
    network,
    symbol: "ETH-USD",
    ticker: "ETH",
    name: "Ethereum",
    amount,
  });
  it("saves the reviewed snapshot with its date and syncs only selected networks", async () => {
    await save("connections", [multi]);
    const date = "2026-12-26T11:00:00Z";
    await applyBalances(multi, [balance("ethereum", 1), balance("base", 2)], [], date);
    expect((await db.transactions.toArray()).every((t) => t.date === date)).toBe(true);
    const read = vi.fn(async () => ({
      ok: true as const,
      balances: [balance("ethereum", 1), balance("base", 2), balance("arbitrum", 3)],
    }));
    await syncConnection(multi, read);
    expect(read).toHaveBeenCalledWith({
      data: {
        chain: "evm",
        address: conn.address,
        networks: ["ethereum", "base"],
        customRpcs: expect.any(Object),
      },
    });
    expect(await db.transactions.count()).toBe(2);
  });
  it("flags a partial sync without deleting funds on unread networks", async () => {
    await applyBalances(multi, [balance("ethereum", 1), balance("base", 2)]);
    await syncConnection(multi, async () => ({
      ok: true,
      balances: [balance("ethereum", 1)],
      failed: ["base"],
    }));
    expect(await db.transactions.count()).toBe(2);
    expect((await db.connections.get(conn.id))?.lastError).toContain("Base");
  });
  it("syncs previously tracked contracts and stores partial-token warnings without clearing unread assets", async () => {
    const contract = "0x1111111111111111111111111111111111111111";
    const token = {
      network: "base",
      contractAddress: contract,
      decimals: 6,
      symbol: `erc20:base:${contract}`,
      ticker: "NEW",
      name: "New",
    };
    await applyBalances(multi, [{ ...token, amount: 2 }]);
    const read = vi.fn(async () => ({
      ok: true as const,
      balances: [balance("ethereum", 0)],
      warnings: ["Base token lookup unavailable"],
    }));
    await syncConnection(multi, read);
    expect(read).toHaveBeenCalledWith({
      data: {
        chain: "evm",
        address: conn.address,
        networks: ["ethereum", "base"],
        customRpcs: expect.any(Object),
        tokens: [token],
      },
    });
    expect(await db.transactions.count()).toBe(1);
    expect((await db.connections.get(conn.id))?.lastError).toBe("Base token lookup unavailable");
  });
  it("removes only the dropped network and can re-add it under a new row id", async () => {
    await applyBalances(multi, [balance("ethereum", 1), balance("base", 2)]);
    const next = await setConnectionNetworks(multi, ["ethereum"]);
    expect(
      (await db.transactions.toArray()).filter((t) => !t.deleted).map((t) => t.network),
    ).toEqual(["ethereum"]);
    await applyBalances({ ...next, networks: ["ethereum", "base"] }, [
      balance("ethereum", 1),
      balance("base", 2),
    ]);
    const base = (await db.transactions.toArray()).filter((t) => t.network === "base");
    expect(base).toHaveLength(2);
    expect(base.filter((t) => !t.deleted)).toHaveLength(1);
  });
  it("labels a legacy wallet's rows before extending it without duplicating its balances", async () => {
    await syncConnection(conn, async () => ({
      ok: true,
      balances: [balance("ethereum", 1)].map(({ network: _, ...b }) => b),
    }));
    const next = await setConnectionNetworks(conn, ["ethereum", "base"]);
    await applyBalances(next, [balance("ethereum", 1), balance("base", 2)]);
    expect(await db.transactions.count()).toBe(2);
    expect((await db.transactions.toArray()).map((t) => [t.network, t.amount])).toEqual(
      expect.arrayContaining([
        ["ethereum", 1],
        ["base", 2],
      ]),
    );
  });
});
