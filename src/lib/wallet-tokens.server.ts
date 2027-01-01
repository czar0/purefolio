import { z } from "zod";
import {
  BLOCKSCOUT_HOSTS,
  CHAIN_IDS,
  ROUTESCAN_APIS,
  contractSymbol,
  type WalletToken,
} from "./wallet-sources";
const address = z.string().regex(/^0x[0-9a-f]{40}$/i);
const decimals = z.coerce.number().int().min(0).max(255);
const blockPage = z.object({
  items: z.array(
    z.object({
      value: z.string().regex(/^\d+$/),
      token: z.object({
        address_hash: address,
        type: z.string(),
        decimals: decimals.nullable(),
        symbol: z.string().nullable(),
        name: z.string().nullable(),
      }),
    }),
  ),
  next_page_params: z.record(z.string(), z.union([z.string(), z.number()])).nullable(),
});
const routesPage = z.object({
  items: z.array(
    z.object({
      chainId: z.string(),
      tokenAddress: address,
      tokenDecimals: decimals.optional(),
      tokenSymbol: z.string().optional(),
      tokenName: z.string().optional(),
      tokenQuantity: z.string().regex(/^\d+$/),
    }),
  ),
  link: z.object({ nextToken: z.string().optional(), next: z.string().optional() }),
});
export interface TokenDiscovery {
  tokens: WalletToken[];
  complete: boolean;
}
const token = (
  network: string,
  contractAddress: string,
  ticker: string | null | undefined,
  name: string | null | undefined,
  d: number,
): WalletToken => ({
  network,
  contractAddress: contractAddress.toLowerCase(),
  symbol: contractSymbol(network, contractAddress),
  ticker: (ticker || contractAddress.slice(0, 10)).slice(0, 40),
  name: (name || "ERC-20 token").slice(0, 120),
  decimals: d,
});
async function getJson(url: URL, signal?: AbortSignal): Promise<unknown> {
  const timeout = AbortSignal.timeout(6000);
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
  });
  if (!response.ok) throw new Error("Token indexer unavailable");
  return response.json();
}
export async function discoverWalletTokens(
  network: string,
  owner: string,
  signal?: AbortSignal,
): Promise<TokenDiscovery> {
  const tokens = new Map<string, WalletToken>();
  const host = BLOCKSCOUT_HOSTS[network];
  if (host) {
    try {
      let page: Record<string, string | number> | null = {};
      const cursors = new Set<string>();
      for (let n = 0; page && n < 10; n++) {
        const cursorKey = JSON.stringify(page);
        if (cursors.has(cursorKey)) break;
        cursors.add(cursorKey);
        const url = new URL(`/api/v2/addresses/${owner}/tokens`, host);
        url.searchParams.set("type", "ERC-20");
        for (const [k, v] of Object.entries(page)) url.searchParams.set(k, String(v));
        const data = blockPage.parse(await getJson(url, signal));
        for (const row of data.items) {
          if (row.token.type !== "ERC-20" || row.value === "0") continue;
          if (row.token.decimals === null) throw new Error("Missing token decimals");
          const t = token(
            network,
            row.token.address_hash,
            row.token.symbol,
            row.token.name,
            row.token.decimals,
          );
          tokens.set(t.contractAddress, t);
        }
        page = data.next_page_params;
      }
      return { tokens: [...tokens.values()], complete: page === null };
    } catch {
      /* Try an independent indexer where it actually indexes this chain. */
    }
  }
  const routescanApi = ROUTESCAN_APIS[network];
  if (routescanApi) {
    try {
      let cursor: string | undefined;
      for (let n = 0; n < 10; n++) {
        const url = new URL(
          `/v2/network/mainnet/evm/${CHAIN_IDS[network]}/address/${owner}/erc20-holdings`,
          routescanApi,
        );
        url.searchParams.set("limit", "100");
        if (cursor) url.searchParams.set("next", cursor);
        const data = routesPage.parse(await getJson(url, signal));
        for (const row of data.items) {
          if (row.chainId !== String(CHAIN_IDS[network]) || row.tokenQuantity === "0") continue;
          if (row.tokenDecimals === undefined) throw new Error("Missing token decimals");
          const t = token(
            network,
            row.tokenAddress,
            row.tokenSymbol,
            row.tokenName,
            row.tokenDecimals,
          );
          tokens.set(t.contractAddress, t);
        }
        cursor = data.link.nextToken;
        if (!cursor && !data.link.next) return { tokens: [...tokens.values()], complete: true };
        if (!cursor) break; // Never follow an indexer's arbitrary next URL.
      }
    } catch {
      /* A partial index must never imply that undiscovered tokens are empty. */
    }
  }
  return { tokens: [...tokens.values()], complete: false };
}
