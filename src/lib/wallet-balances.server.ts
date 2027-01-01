import { chainById } from "./connection-catalog";
import { EVM_NETWORKS } from "./evm-networks";
import { VERIFIED_EVM_TOKENS } from "./evm-verified-tokens.server";
import type { WalletBalance } from "./types";
import { readWalletRpc, type RpcCall } from "./wallet-rpc.server";
import { discoverWalletTokens } from "./wallet-tokens.server";
import type { WalletToken } from "./wallet-sources";

/** Verified contract identities live in evm-verified-tokens.server.ts. */
type Token = [string, string, string, number];

interface EvmChain {
  rpc: string;
  native: [string, string];
  tokens: Token[];
}

const EVM: Record<string, EvmChain> = Object.fromEntries(
  EVM_NETWORKS.map((network) => [
    network.id,
    {
      rpc: network.rpcs[0]!,
      native: [network.ticker, network.nativeName],
      tokens: (VERIFIED_EVM_TOKENS[network.id] ?? []) as Token[],
    },
  ]),
);

const SOLANA_TOKENS: Token[] = [
  ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "USDC", "USDC", 6],
  ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", "USDT", "Tether", 6],
  ["JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", "JUP", "Jupiter", 6],
  ["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", "BONK", "Bonk", 5],
  ["EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", "WIF", "dogwifhat", 6],
  ["jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", "JTO", "Jito", 9],
  ["HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", "PYTH", "Pyth Network", 6],
  ["4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", "RAY", "Raydium", 6],
  ["mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", "MSOL", "Marinade Staked SOL", 9],
  ["J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", "JITOSOL", "Jito Staked SOL", 9],
];

const balance = (ticker: string, name: string, amount: number): WalletBalance => ({
  symbol: `${ticker}-USD`,
  ticker,
  name,
  amount,
});

/** Whole units from a raw integer amount without losing precision on large balances. */
export function fromUnits(raw: bigint, decimals: number): number {
  if (decimals === 0) return Number(raw);
  const s = raw.toString().padStart(decimals + 1, "0");
  return Number(`${s.slice(0, -decimals)}.${s.slice(-decimals)}`);
}

async function postJson(url: string, body: unknown): Promise<unknown> {
  const r = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return r.json();
}

export interface WalletRead {
  balances: WalletBalance[];
  warnings: string[];
}

export async function readEvmBalances(
  network: string,
  address: string,
  tracked: WalletToken[] = [],
  customRpcs?: string[],
): Promise<WalletRead> {
  const chain = EVM[network];
  if (!chain) throw new Error("Unknown network");
  const discoveryController = new AbortController();
  const discoveryTimeout = setTimeout(() => discoveryController.abort(), 12_000);
  const discoveryPromise = discoverWalletTokens(
    network,
    address,
    discoveryController.signal,
  ).finally(() => clearTimeout(discoveryTimeout));
  const nativeCalls: RpcCall[] = [
    { jsonrpc: "2.0", id: 0, method: "eth_getBalance", params: [address, "latest"] },
  ];
  const nativeRead = readWalletRpc(network, nativeCalls, customRpcs);
  const discovery = await discoveryPromise;
  const tokens = new Map<string, WalletToken>();
  for (const t of discovery.tokens) tokens.set(t.contractAddress.toLowerCase(), t);
  for (const t of tracked.filter((t) => !t.network || t.network === network))
    tokens.set(t.contractAddress.toLowerCase(), t);
  // Only verified contract mappings get a familiar price ticker (never trust an indexer's ticker alone).
  for (const [contractAddress, ticker, name, decimals] of chain.tokens)
    tokens.set(contractAddress.toLowerCase(), {
      contractAddress,
      ticker,
      name,
      decimals,
      symbol: `${ticker}-USD`,
    });
  const list = [...tokens.values()];
  const owner = address.slice(2).toLowerCase().padStart(64, "0");
  const calls: RpcCall[] = list.map((t, i): RpcCall => ({
    jsonrpc: "2.0",
    id: i + 1,
    method: "eth_call",
    params: [{ to: t.contractAddress, data: `0x70a08231${owner}` }, "latest"],
  }));
  const [nativeResults, tokenResults] = await Promise.all([
    nativeRead,
    readWalletRpc(network, calls, customRpcs),
  ]);
  const raw = new Map([...nativeResults, ...tokenResults]);
  const native = nativeResults.get(0);
  if (native === undefined) throw new Error("All public nodes failed to read the native balance");
  const warnings: string[] = [];
  if (!discovery.complete)
    warnings.push(
      "Full ERC-20 discovery unavailable. Only verified, discovered and previously tracked tokens were checked.",
    );
  const balances = [balance(chain.native[0], chain.native[1], fromUnits(native, 18))];
  let missing = 0;
  list.forEach((t, i) => {
    const value = raw.get(i + 1);
    if (value === undefined) {
      missing++;
      return;
    }
    const amount = fromUnits(value, t.decimals);
    if (!Number.isFinite(amount)) {
      missing++;
      return;
    }
    balances.push({
      symbol: t.symbol,
      ticker: t.ticker,
      name: t.name,
      amount,
      contractAddress: t.contractAddress.toLowerCase(),
      decimals: t.decimals,
    });
  });
  if (missing)
    warnings.push(
      `${chainById(network)?.name ?? network}: ${missing} token balances could not be read. Previous amounts are unchanged.`,
    );
  return { balances, warnings };
}

async function bitcoinBalance(address: string): Promise<WalletBalance[]> {
  type Stats = { funded_txo_sum: number; spent_txo_sum: number };
  let lastError: unknown;
  for (const host of ["https://mempool.space/api", "https://blockstream.info/api"]) {
    try {
      const r = await fetch(`${host}/address/${encodeURIComponent(address)}`, {
        signal: AbortSignal.timeout(15_000),
      });
      if (!r.ok) throw new Error(`${host} answered ${r.status}`);
      const d = (await r.json()) as { chain_stats: Stats; mempool_stats: Stats };
      const sats =
        d.chain_stats.funded_txo_sum -
        d.chain_stats.spent_txo_sum +
        d.mempool_stats.funded_txo_sum -
        d.mempool_stats.spent_txo_sum;
      return [balance("BTC", "Bitcoin", fromUnits(BigInt(sats), 8))];
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

async function solanaBalances(address: string): Promise<WalletBalance[]> {
  const hosts = ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"];
  const rpc = async (host: string, method: string, params: unknown[]) => {
    const d = (await postJson(host, { jsonrpc: "2.0", id: 1, method, params })) as {
      result?: { value: unknown };
      error?: unknown;
    };
    if (d.error || !d.result) throw new Error(`${method} failed`);
    return d.result.value;
  };
  let lamports: number | undefined;
  let lastError: unknown;
  for (const host of hosts) {
    try {
      lamports = (await rpc(host, "getBalance", [address])) as number;
      break;
    } catch (e) {
      lastError = e;
    }
  }
  if (lamports === undefined) throw lastError;
  const out = [balance("SOL", "Solana", fromUnits(BigInt(lamports), 9))];
  try {
    type Account = {
      account: {
        data: { parsed: { info: { mint: string; tokenAmount: { amount: string } } } };
      };
    };
    const accounts = (await rpc(hosts[0]!, "getTokenAccountsByOwner", [
      address,
      { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" },
      { encoding: "jsonParsed" },
    ])) as Account[];
    const held = new Map<string, bigint>();
    for (const a of accounts) {
      const { mint, tokenAmount } = a.account.data.parsed.info;
      held.set(mint, (held.get(mint) ?? 0n) + BigInt(tokenAmount.amount));
    }
    for (const [mint, ticker, name, decimals] of SOLANA_TOKENS)
      out.push(balance(ticker, name, fromUnits(held.get(mint) ?? 0n, decimals)));
  } catch (e) {
    // Token lookups are rate-limited on public nodes; leaving tokens out keeps their
    // last known amounts instead of reporting them as emptied.
    console.error("Solana token lookup failed", e);
  }
  return out;
}

async function cardanoBalance(address: string): Promise<WalletBalance[]> {
  const rows = (await postJson("https://api.koios.rest/api/v1/address_info", {
    _addresses: [address],
  })) as { balance?: string }[];
  if (!Array.isArray(rows)) throw new Error("Unexpected Koios reply");
  return [balance("ADA", "Cardano", fromUnits(BigInt(rows[0]?.balance ?? "0"), 6))];
}

/**
 * Reads several 0x… networks side by side. Each balance carries its network; networks that
 * could not be read are listed instead of being reported as empty.
 */
export async function getEvmWalletBalances(
  networks: string[],
  address: string,
  tracked: WalletToken[] = [],
  customRpcs?: Record<string, string[]>,
): Promise<WalletRead & { failed: string[] }> {
  const balances: WalletBalance[] = [];
  const failed: string[] = [];
  const warnings: string[] = [];
  for (const network of networks) {
    try {
      const read = await readEvmBalances(network, address, tracked, customRpcs?.[network]);
      balances.push(...read.balances.map((b) => ({ ...b, network })));
      warnings.push(...read.warnings);
    } catch {
      failed.push(network);
    }
  }
  return { balances, failed, warnings };
}

/** Zeros are included only for assets actually checked. */
export async function getWalletBalances(
  chainId: string,
  address: string,
): Promise<WalletBalance[]> {
  return (await getWalletRead(chainId, address)).balances;
}
export async function getWalletRead(
  chainId: string,
  address: string,
  tracked: WalletToken[] = [],
): Promise<WalletRead> {
  const chain = chainById(chainId);
  if (!chain) throw new Error(`Unknown chain ${chainId}`);
  if (chain.family === "bitcoin") return { balances: await bitcoinBalance(address), warnings: [] };
  if (chain.family === "solana") return { balances: await solanaBalances(address), warnings: [] };
  if (chain.family === "cardano") return { balances: await cardanoBalance(address), warnings: [] };
  return readEvmBalances(chainId, address, tracked);
}
