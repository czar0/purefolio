import { chainById } from "./connection-catalog";
import type { WalletBalance } from "./types";
import { readWalletRpc, type RpcCall } from "./wallet-rpc.server";
import { discoverWalletTokens } from "./wallet-tokens.server";
import type { WalletToken } from "./wallet-sources";

/** [contract or mint, ticker used for prices, display name, decimals] — verified on-chain. */
type Token = [string, string, string, number];

interface EvmChain {
  rpc: string;
  native: [string, string];
  tokens: Token[];
}

// Verified contracts retain their price-feed identities; indexed discovery extends this list.
const EVM: Record<string, EvmChain> = {
  ethereum: {
    rpc: "https://ethereum-rpc.publicnode.com",
    native: ["ETH", "Ethereum"],
    tokens: [
      ["0xdAC17F958D2ee523a2206206994597C13D831ec7", "USDT", "Tether", 6],
      ["0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", "USDC", "USDC", 6],
      ["0x6B175474E89094C44Da98b954EedeAC495271d0F", "DAI", "Dai", 18],
      ["0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", "WETH", "WETH", 18],
      ["0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", "WBTC", "Wrapped Bitcoin", 8],
      ["0x514910771AF9Ca656af840dff83E8264EcF986CA", "LINK", "Chainlink", 18],
      ["0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", "UNI", "Uniswap", 18],
      ["0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9", "AAVE", "Aave", 18],
      ["0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", "STETH", "Lido Staked ETH", 18],
      ["0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE", "SHIB", "Shiba Inu", 18],
      ["0x6982508145454Ce325dDbE47a25d4ec3d2311933", "PEPE", "Pepe", 18],
      ["0xB50721BCf8d664c30412Cfbc6cf7a15145234ad1", "ARB", "Arbitrum", 18],
      ["0x5A98FcBEA516Cf06857215779Fd812CA3beF1B32", "LDO", "Lido DAO", 18],
      ["0xD533a949740bb3306d119CC777fa900bA034cd52", "CRV", "Curve DAO Token", 18],
      ["0xfAbA6f8e4a5E8Ab82F62fe7C39859FA577269BE3", "ONDO", "Ondo", 18],
    ],
  },
  base: {
    rpc: "https://base-rpc.publicnode.com",
    native: ["ETH", "Ethereum"],
    tokens: [
      ["0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", "USDC", "USDC", 6],
      ["0x4200000000000000000000000000000000000006", "WETH", "WETH", 18],
      ["0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf", "CBBTC", "Coinbase Wrapped BTC", 8],
      ["0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb", "DAI", "Dai", 18],
      ["0x940181a94A35A4569E4529A3CDfB74e38FD98631", "AERO", "Aerodrome", 18],
      ["0x2Ae3F1Ec7F1F5012CFEab0185bfc7aa3cf0DEc22", "CBETH", "Coinbase Wrapped Staked ETH", 18],
    ],
  },
  arbitrum: {
    rpc: "https://arbitrum-one-rpc.publicnode.com",
    native: ["ETH", "Ethereum"],
    tokens: [
      ["0xaf88d065e77c8cC2239327C5EDb3A432268e5831", "USDC", "USDC", 6],
      ["0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", "USDT", "Tether", 6],
      ["0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", "WETH", "WETH", 18],
      ["0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f", "WBTC", "Wrapped Bitcoin", 8],
      ["0x912CE59144191C1204E64559FE8253a0e49E6548", "ARB", "Arbitrum", 18],
      ["0xf97f4df75117a78c1A5a0DBb814Af92458539FB4", "LINK", "Chainlink", 18],
      ["0xfc5A1A6EB076a2C7aD06eD22C90d7E710E35ad0a", "GMX", "GMX", 18],
      ["0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1", "DAI", "Dai", 18],
    ],
  },
  optimism: {
    rpc: "https://optimism-rpc.publicnode.com",
    native: ["ETH", "Ethereum"],
    tokens: [
      ["0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", "USDC", "USDC", 6],
      ["0x94b008aA00579c1307B0EF2c499aD98a8ce58e58", "USDT", "Tether", 6],
      ["0x4200000000000000000000000000000000000006", "WETH", "WETH", 18],
      ["0x4200000000000000000000000000000000000042", "OP", "Optimism", 18],
      ["0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1", "DAI", "Dai", 18],
      ["0x68f180fcCe6836688e9084f035309E29Bf0A2095", "WBTC", "Wrapped Bitcoin", 8],
    ],
  },
  polygon: {
    rpc: "https://polygon-bor-rpc.publicnode.com",
    native: ["POL", "Polygon"],
    tokens: [
      ["0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", "USDC", "USDC", 6],
      ["0xc2132D05D31c914a87C6611C10748AEb04B58e8F", "USDT", "Tether", 6],
      ["0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619", "WETH", "WETH", 18],
      ["0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6", "WBTC", "Wrapped Bitcoin", 8],
      ["0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063", "DAI", "Dai", 18],
      ["0x53E0bca35eC356BD5ddDFebbD1Fc0fD03FaBad39", "LINK", "Chainlink", 18],
      ["0xD6DF932A45C0f255f85145f286eA0b292B21C90B", "AAVE", "Aave", 18],
    ],
  },
  bsc: {
    rpc: "https://bsc-rpc.publicnode.com",
    native: ["BNB", "BNB"],
    tokens: [
      ["0x55d398326f99059fF775485246999027B3197955", "USDT", "Tether", 18],
      ["0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", "USDC", "USDC", 18],
      ["0x2170Ed0880ac9A755fd29B2688956BD959F933F8", "ETH", "Ethereum", 18],
      ["0x7130d2A12B9BCbFAe4f2634d864A1Ee1Ce3Ead9c", "BTCB", "Bitcoin BEP2", 18],
      ["0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82", "CAKE", "PancakeSwap", 18],
      ["0x1AF3F329e8BE154074D8769D1FFa4eE058B1DBc3", "DAI", "Dai", 18],
      ["0x1D2F0da169ceB9fC7B3144628dB156f3F6c60dBE", "XRP", "XRP", 18],
      ["0xbA2aE424d960c26247Dd6c32edC70B295c744C43", "DOGE", "Dogecoin", 8],
      ["0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", "WBNB", "Wrapped BNB", 18],
    ],
  },
  avalanche: {
    rpc: "https://avalanche-c-chain-rpc.publicnode.com",
    native: ["AVAX", "Avalanche"],
    tokens: [
      ["0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E", "USDC", "USDC", 6],
      ["0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7", "USDT", "Tether", 6],
      ["0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7", "WAVAX", "Wrapped AVAX", 18],
      ["0x49D5c2BdFfac6CE2BFdB6640F4F80f226bc10bAB", "WETH", "WETH", 18],
      ["0x152b9d0FdC40C096757F570A51E494bd4b943E50", "BTC", "Bitcoin", 8],
      ["0x6e84a6216eA6dACC71eE8E6b0a5B7322EEbC0fDd", "JOE", "JOE", 18],
    ],
  },
};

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
  const discovery = await discoverWalletTokens(network, address);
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
  const calls: RpcCall[] = [
    { jsonrpc: "2.0", id: 0, method: "eth_getBalance", params: [address, "latest"] },
    ...list.map((t, i): RpcCall => ({
      jsonrpc: "2.0",
      id: i + 1,
      method: "eth_call",
      params: [{ to: t.contractAddress, data: `0x70a08231${owner}` }, "latest"],
    })),
  ];
  const raw = await readWalletRpc(network, calls, customRpcs);
  const native = raw.get(0);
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
