import { describe, expect, it } from "vitest";
import {
  claimedNetworks,
  connectionNetworks,
  EVM_NETWORKS,
  WALLET_OPTIONS,
} from "@/lib/connection-catalog";
import { balancesForNetworks, reconcileBalances } from "@/lib/connection-sync";
import { filterConnections } from "@/lib/connection-view";
import { computeHoldings } from "@/lib/holdings";
import type { Connection, WalletBalance } from "@/lib/types";
const conn: Connection = {
  id: "evm1",
  updatedAt: 0,
  portfolioId: "p",
  name: "EVM Wallet",
  kind: "WALLET",
  provider: "evm",
  address: "0x123",
  networks: ["ethereum", "arbitrum"],
};
const b = (network: string, amount: number): WalletBalance => ({
  network,
  ticker: "ETH",
  name: "Ethereum",
  symbol: "ETH-USD",
  amount,
});
const date = "2026-12-26T11:00:00.000Z";
describe("Ethereum-style wallet family", () => {
  it("offers one entry for all configured EVM networks, separate from Bitcoin, Solana and Cardano", () => {
    expect(WALLET_OPTIONS.map((c) => c.id)).toEqual(["evm", "bitcoin", "solana", "cardano"]);
    expect(EVM_NETWORKS.map((c) => c.id)).toEqual([
      "ethereum",
      "base",
      "arbitrum",
      "optimism",
      "polygon",
      "bsc",
      "avalanche",
      "linea",
      "zksync",
      "scroll",
      "mantle",
      "gnosis",
      "celo",
      "mode",
      "zora",
      "opbnb",
      "sonic",
      "unichain",
      "berachain",
      "cronos",
      "sei",
      "taiko",
    ]);
  });
  it("keeps legacy wallets on their one network until users choose more", () => {
    expect(connectionNetworks({ ...conn, provider: "arbitrum" })).toEqual(["arbitrum"]);
    expect(connectionNetworks({ ...conn, networks: ["unknown", "ethereum", "ethereum"] })).toEqual([
      "ethereum",
    ]);
  });
  it("detects already tracked networks for the same case-insensitive address", () => {
    const old = { ...conn, id: "old", provider: "ethereum", address: "0X123", name: "Existing" };
    expect([...claimedNetworks([old], " 0x123 ")]).toEqual([["ethereum", "Existing"]]);
    expect(claimedNetworks([{ ...old, deleted: true }], "0x123").size).toBe(0);
    expect(claimedNetworks([old], "0x123", "old").size).toBe(0);
  });
  it("previews and imports only selected networks", () => {
    const selected = balancesForNetworks(
      [b("ethereum", 1), b("arbitrum", 2), b("base", 4)],
      ["ethereum", "arbitrum"],
    );
    const rows = reconcileBalances(conn, [], selected, date);
    expect(rows.map((t) => [t.network, t.amount, t.transferDirection, t.date])).toEqual([
      ["ethereum", 1, "IN", date],
      ["arbitrum", 2, "IN", date],
    ]);
    expect(computeHoldings(rows, () => 1)[0]?.quantity).toBe(3);
  });
  it("tracks the same coin on different networks without colliding or double counting on re-sync", () => {
    const balances = [b("ethereum", 1), b("arbitrum", 2)];
    const first = reconcileBalances(conn, [], balances, date);
    expect(new Set(first.map((t) => t.id)).size).toBe(2);
    expect(reconcileBalances(conn, first, balances, date)).toEqual([]);
    const change = reconcileBalances(conn, first, [b("ethereum", 0.5), b("arbitrum", 2.5)], date);
    expect(change.map((t) => [t.network, t.transferDirection, t.amount])).toEqual([
      ["ethereum", "OUT", 0.5],
      ["arbitrum", "IN", 0.5],
    ]);
  });
  it("leaves an unread network untouched rather than zeroing its funds", () => {
    const first = reconcileBalances(conn, [], [b("ethereum", 1), b("arbitrum", 2)], date);
    expect(reconcileBalances(conn, first, [b("ethereum", 1)], date)).toEqual([]);
  });
  it("creates no preview transfers for zero balances but records when those funds arrive", () => {
    expect(reconcileBalances(conn, [], [b("base", 0)], date)).toEqual([]);
    expect(reconcileBalances(conn, [], [b("base", 0.1)], date)[0]).toMatchObject({
      network: "base",
      amount: 0.1,
      transferDirection: "IN",
    });
  });
  it("finds the family wallet by a tracked network's name", () => {
    expect(filterConnections([conn], "wallets", "arbitrum")).toEqual([conn]);
    expect(filterConnections([conn], "wallets", "polygon")).toEqual([]);
  });
});
