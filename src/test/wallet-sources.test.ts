import { afterEach, describe, expect, it, vi } from "vitest";
import { readWalletRpc } from "@/lib/wallet-rpc.server";
import { discoverWalletTokens } from "@/lib/wallet-tokens.server";
import { readEvmBalances } from "@/lib/wallet-balances.server";
import {
  contractSymbol,
  isEnsName,
  WALLET_RPCS,
  normalizeRpcUrl,
  normalizeRpcList,
} from "@/lib/wallet-sources";
import { reconcileBalances } from "@/lib/connection-sync";
import { getQuote, getHistory, getAssetDetails } from "@/lib/market.server";
const owner = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const contract = "0x1111111111111111111111111111111111111111";
const other = "0x2222222222222222222222222222222222222222";
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
afterEach(() => vi.unstubAllGlobals());
describe("Public wallet sources", () => {
  it("accepts only bounded public HTTPS RPC URLs", () => {
    expect(normalizeRpcUrl("https://rpc.example/")).toBe("https://rpc.example");
    for (const value of [
      "http://rpc.example",
      "https://user:pass@rpc.example",
      "https://localhost",
      "https://192.168.1.1",
      "https://rpc.example/#x",
    ])
      expect(normalizeRpcUrl(value)).toBeNull();
    expect(
      normalizeRpcList(["https://rpc.example", "https://rpc.example", "http://bad.example"]),
    ).toEqual(["https://rpc.example"]);
  });
  it("switches providers after HTTP 429 instead of repeating the same failed node", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json({}, 429))
      .mockResolvedValueOnce(json([{ id: 0, result: "0x5" }]));
    vi.stubGlobal("fetch", fetcher);
    expect(
      (
        await readWalletRpc("ethereum", [
          { jsonrpc: "2.0", id: 0, method: "eth_getBalance", params: [owner, "latest"] },
        ])
      ).get(0),
    ).toBe(5n);
    expect(fetcher.mock.calls.map((c) => c[0])).toEqual(WALLET_RPCS["ethereum"]?.slice(0, 2));
  });
  it("retries only missing token calls and preserves a successful native balance", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        json([
          { id: 0, result: "0x5" },
          { id: 1, error: { code: 429 } },
        ]),
      )
      .mockResolvedValueOnce(json([{ id: 1, result: "0x7" }]));
    vi.stubGlobal("fetch", fetcher);
    const raw = await readWalletRpc("base", [
      { jsonrpc: "2.0", id: 0, method: "eth_getBalance", params: [owner, "latest"] },
      {
        jsonrpc: "2.0",
        id: 1,
        method: "eth_call",
        params: [{ to: contract, data: "0x70a08231" }, "latest"],
      },
    ]);
    expect([...raw]).toEqual([
      [0, 5n],
      [1, 7n],
    ]);
    expect(JSON.parse(fetcher.mock.calls[1]?.[1].body)).toHaveLength(1);
  });
  it("does not turn malformed, absent or errored replies into zero balances", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json([{ id: 0, result: "garbage" }])));
    expect(
      (
        await readWalletRpc("ethereum", [
          { jsonrpc: "2.0", id: 0, method: "eth_getBalance", params: [] },
        ])
      ).size,
    ).toBe(0);
  });
  it("discovers ERC-20 contracts beyond the list, paginates and excludes NFTs", async () => {
    const item = (hash: string, type = "ERC-20") => ({
      value: "12",
      token: { address_hash: hash, type, decimals: "6", symbol: "ETH", name: "Not Ethereum" },
    });
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        json({
          items: [item(contract), item(other, "ERC-721")],
          next_page_params: { items_count: 50, value: "12" },
        }),
      )
      .mockResolvedValueOnce(json({ items: [item(other)], next_page_params: null }));
    vi.stubGlobal("fetch", fetcher);
    const read = await discoverWalletTokens("base", owner);
    expect(read.complete).toBe(true);
    expect(read.tokens.map((t) => t.symbol)).toEqual([
      contractSymbol("base", contract),
      contractSymbol("base", other),
    ]);
    expect(String(fetcher.mock.calls[1]?.[0])).toContain("items_count=50");
  });
  it("falls back to Routescan after a blocked Ethereum index and follows only opaque cursors", async () => {
    const row = {
      chainId: "1",
      tokenAddress: contract,
      tokenQuantity: "15",
      tokenDecimals: 6,
      tokenSymbol: "NEW",
    };
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json({}, 403))
      .mockResolvedValueOnce(
        json({ items: [row], link: { next: "https://evil.example/", nextToken: "page2" } }),
      )
      .mockResolvedValueOnce(json({ items: [], link: {} }));
    vi.stubGlobal("fetch", fetcher);
    const read = await discoverWalletTokens("ethereum", owner);
    expect(read.complete).toBe(true);
    expect(read.tokens[0]?.contractAddress).toBe(contract);
    expect(String(fetcher.mock.calls[2]?.[0])).toContain("api.routescan.io");
    expect(String(fetcher.mock.calls[2]?.[0])).toContain("next=page2");
  });
  it("marks blocked discovery as partial, not an empty complete wallet", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({}, 403)));
    expect(await discoverWalletTokens("base", owner)).toEqual({ tokens: [], complete: false });
  });
  it("reads indexed token balances on-chain and does not map counterfeit tickers to native ETH", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: URL | string, init?: RequestInit) => {
        if (String(url).includes("blockscout"))
          return json({
            items: [
              {
                value: "99999",
                token: {
                  address_hash: contract,
                  type: "ERC-20",
                  decimals: "6",
                  symbol: "ETH",
                  name: "Counterfeit",
                },
              },
            ],
            next_page_params: null,
          });
        const calls = JSON.parse(String(init?.body)) as { id: number }[];
        return json(
          calls.map((c) => ({
            id: c.id,
            result: c.id === 0 ? "0x0" : c.id === 1 ? "0x1e8480" : "0x0",
          })),
        );
      }),
    );
    const read = await readEvmBalances("base", owner);
    expect(read.balances.find((b) => b.contractAddress === contract)).toMatchObject({
      amount: 2,
      symbol: contractSymbol("base", contract),
      ticker: "ETH",
      decimals: 6,
    });
    expect(read.balances[0]?.amount).toBe(0);
    expect(read.warnings).toEqual([]);
  });
  it("checks previously tracked contracts at zero even when discovery is unavailable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: URL | string, init?: RequestInit) => {
        if (String(url).includes("blockscout")) return json({}, 403);
        return json(
          (JSON.parse(String(init?.body)) as { id: number }[]).map((c) => ({
            id: c.id,
            result: "0x0",
          })),
        );
      }),
    );
    const tracked = {
      contractAddress: contract,
      ticker: "NEW",
      name: "New",
      decimals: 6,
      symbol: contractSymbol("base", contract),
      network: "base",
    };
    const read = await readEvmBalances("base", owner, [tracked]);
    expect(read.warnings.join(" ").toLowerCase()).toContain("full erc-20 discovery unavailable");
    const conn = { id: "w", name: "Wallet", portfolioId: "p" };
    const first = reconcileBalances(conn, [], [{ ...tracked, amount: 2 }], "2026-12-29T00:00:00Z");
    const rows = reconcileBalances(
      conn,
      first,
      read.balances.map((b) => ({ ...b, network: "base" })),
      "2026-12-29T01:00:00Z",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      transferDirection: "OUT",
      amount: 2,
      contractAddress: contract,
    });
  });
  it("keeps different contracts with the same ticker separate with unique transfer ids", () => {
    const balances = [contract, other].map((c) => ({
      contractAddress: c,
      symbol: contractSymbol("base", c),
      ticker: "ETH",
      name: "Unknown",
      decimals: 6,
      amount: 1,
      network: "base",
    }));
    const rows = reconcileBalances(
      { id: "w", name: "Wallet", portfolioId: "p" },
      [],
      balances,
      "2026-12-29T00:00:00Z",
    );
    expect(new Set(rows.map((r) => r.id)).size).toBe(2);
    expect(new Set(rows.map((r) => r.symbol)).size).toBe(2);
  });
  it("never prices an unknown ERC-20 as another asset with the same ticker", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const symbol = contractSymbol("base", contract);
    expect(await getQuote(symbol)).toBeNull();
    expect(await getHistory(symbol, "1D")).toEqual([]);
    expect((await getAssetDetails(symbol, "Counterfeit ETH", "CRYPTO")).profile).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("accepts .eth names and subdomains but never URLs or private phrases", () => {
    expect(isEnsName("vitalik.eth")).toBe(true);
    expect(isEnsName("wallet.name.eth")).toBe(true);
    expect(isEnsName("VITALIK.ETH")).toBe(true);
    expect(isEnsName("https://vitalik.eth")).toBe(false);
    expect(isEnsName("secret words.eth")).toBe(false);
    expect(isEnsName(".eth")).toBe(false);
  });
});
