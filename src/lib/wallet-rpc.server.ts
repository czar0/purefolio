import { WALLET_RPCS, isEnsName } from "./wallet-sources";
import { createPublicClient, fallback, http } from "viem";
import { mainnet } from "viem/chains";
import { normalize } from "viem/ens";
export type RpcCall = {
  jsonrpc: "2.0";
  id: number;
  method: "eth_getBalance" | "eth_call";
  params: unknown[];
};

/** Retry missing/failed calls at an independent provider; a failing token never hides native funds. */
export async function readWalletRpc(
  network: string,
  calls: RpcCall[],
  customEndpoints?: string[],
): Promise<Map<number, bigint>> {
  const results = new Map<number, bigint>();
  const endpoints = customEndpoints?.length ? customEndpoints : (WALLET_RPCS[network] ?? []);
  for (const url of endpoints) {
    const missing = calls.filter((c) => !results.has(c.id));
    if (!missing.length) break;
    for (let i = 0; i < missing.length; i += 40) {
      const chunk = missing.slice(i, i + 40);
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(chunk),
          signal: AbortSignal.timeout(6000),
        });
        if (!response.ok) continue;
        const raw: unknown = await response.json();
        if (!Array.isArray(raw)) continue;
        for (const row of raw) {
          if (!row || typeof row !== "object" || row.error || !chunk.some((c) => c.id === row.id))
            continue;
          if (typeof row.result !== "string" || !/^0x[0-9a-f]*$/i.test(row.result)) continue;
          // Empty return data means no deployed contract, not a successful ERC-20 balance.
          if (row.result === "0x") continue;
          results.set(row.id, BigInt(row.result));
        }
      } catch {
        continue;
      }
    }
  }
  return results;
}

export async function resolveEnsAddress(name: string): Promise<string | null> {
  if (!isEnsName(name)) throw new Error("Enter a valid .eth name.");
  const client = createPublicClient({
    chain: mainnet,
    ccipRead: false,
    transport: fallback(
      (WALLET_RPCS["ethereum"] ?? []).map((url) => http(url, { timeout: 6000, retryCount: 0 })),
      { retryCount: 0 },
    ),
  });
  // Disable caller-controlled offchain gateway requests. On-chain ENS names and subdomains are supported.
  return client.getEnsAddress({ name: normalize(name.trim()) });
}
