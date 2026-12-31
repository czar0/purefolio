import { describe, expect, it } from "vitest";
import { canSync, connectionStatus, filterConnections, relativeTime, explorerUrl } from "../lib/connection-view";
import type { Connection } from "../lib/types";
const wallet: Connection = { id: "w", updatedAt: 1, kind: "WALLET", provider: "bitcoin", portfolioId: "p", name: "Cold storage", address: "bc1-wallet" };
const exchange: Connection = { ...wallet, id: "e", kind: "EXCHANGE", provider: "kraken", name: "Trading" };
const ready = { hasPortfolio: true, hasKeys: true };
describe("Connections controls", () => {
  it("opens only known wallet explorers and encodes the address", () => {
    expect(explorerUrl(wallet)).toBe("https://mempool.space/address/bc1-wallet");
    expect(explorerUrl(exchange)).toBeUndefined();
    expect(explorerUrl({ ...wallet, provider: "custom" })).toBeUndefined();
    expect(explorerUrl({ ...wallet, address: "a?x=y" })).toBe("https://mempool.space/address/a%3Fx%3Dy");
  });
  it("wallet sync needs an existing portfolio, not exchange keys", () => {
    expect(canSync(wallet, { ...ready, hasKeys: false })).toBe(true);
    expect(canSync(wallet, { ...ready, hasPortfolio: false })).toBe(false);
  });
  it("sync all includes only live exchanges with keys on this device", () => {
    expect(canSync(exchange, ready)).toBe(true);
    expect(canSync(exchange, { ...ready, hasKeys: false })).toBe(false);
    expect(canSync({ ...exchange, provider: "coinbase" }, ready)).toBe(false);
    expect(canSync(exchange, { ...ready, hasPortfolio: false })).toBe(false);
  });
  it("missing local keys cannot be shown as synced", () => {
    expect(connectionStatus({ ...exchange, lastSyncedAt: 100 }, { ...ready, hasKeys: false }, false)).toBe("needs-keys");
  });
  it("in progress wins over an old error, then errors are actionable", () => {
    expect(connectionStatus({ ...wallet, lastError: "error" }, ready, true)).toBe("syncing");
    expect(connectionStatus({ ...wallet, lastError: "error" }, ready, false)).toBe("attention");
  });
  it("unsupported exchange is setup only, not needs keys", () => {
    expect(connectionStatus({ ...exchange, provider: "coinbase" }, { ...ready, hasKeys: false }, false)).toBe("setup-only");
  });
  it("searches names, providers and addresses within the selected category", () => {
    expect(filterConnections([wallet, exchange], "wallets", " BITCOIN ")).toEqual([wallet]);
    expect(filterConnections([wallet, exchange], "all", "cold")).toEqual([wallet]);
    expect(filterConnections([wallet, exchange], "all", "bc1")).toEqual([wallet, exchange]);
    expect(filterConnections([wallet, exchange], "exchanges", "cold")).toEqual([]);
    expect(filterConnections([wallet, exchange], "exchanges", "kraken")).toEqual([exchange]);
  });
  it("shows relative timestamps without negative times", () => {
    expect(relativeTime(120000, 60000)).toBe("just now");
    expect(relativeTime(0, 120000)).toBe("2 min ago");
    expect(relativeTime(0, 3600000)).toBe("1 h ago");
  });
});
