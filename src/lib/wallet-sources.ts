/** Default public destinations. Custom destinations stay on this device until a scan. */
export const DEFAULT_WALLET_RPCS: Record<string, string[]> = {
  ethereum: [
    "https://cloudflare-eth.com",
    "https://eth.drpc.org",
    "https://1rpc.io/eth",
    "https://ethereum-rpc.publicnode.com",
  ],
  base: [
    "https://mainnet.base.org",
    "https://base.drpc.org",
    "https://1rpc.io/base",
    "https://base-rpc.publicnode.com",
  ],
  arbitrum: [
    "https://arb1.arbitrum.io/rpc",
    "https://arbitrum.drpc.org",
    "https://1rpc.io/arb",
    "https://arbitrum-one-rpc.publicnode.com",
  ],
  optimism: [
    "https://mainnet.optimism.io",
    "https://optimism.drpc.org",
    "https://1rpc.io/op",
    "https://optimism-rpc.publicnode.com",
  ],
  polygon: [
    "https://polygon-bor-rpc.publicnode.com",
    "https://polygon.drpc.org",
    "https://1rpc.io/polygon",
  ],
  bsc: [
    "https://bsc-dataseed.bnbchain.org",
    "https://1rpc.io/bnb",
    "https://bsc-rpc.publicnode.com",
  ],
  avalanche: [
    "https://api.avax.network/ext/bc/C/rpc",
    "https://1rpc.io/avax/c",
    "https://avalanche-c-chain-rpc.publicnode.com",
  ],
};
export const WALLET_RPCS_STORAGE_KEY = "purefolio-custom-rpcs";
export const WALLET_RPCS = DEFAULT_WALLET_RPCS;
export function getCustomRpcs(): Record<string, string[]> {
  if (typeof window === "undefined") return DEFAULT_WALLET_RPCS;
  try {
    const raw = localStorage.getItem(WALLET_RPCS_STORAGE_KEY);
    return raw ? { ...DEFAULT_WALLET_RPCS, ...JSON.parse(raw) } : DEFAULT_WALLET_RPCS;
  } catch {
    return DEFAULT_WALLET_RPCS;
  }
}
export function saveCustomRpcs(rpcs: Record<string, string[]>): void {
  localStorage.setItem(WALLET_RPCS_STORAGE_KEY, JSON.stringify(rpcs));
}
export function resetCustomRpcs(): void {
  localStorage.removeItem(WALLET_RPCS_STORAGE_KEY);
}
export const CHAIN_IDS: Record<string, number> = {
  ethereum: 1,
  base: 8453,
  arbitrum: 42161,
  optimism: 10,
  polygon: 137,
  bsc: 56,
  avalanche: 43114,
};
export const BLOCKSCOUT_HOSTS: Record<string, string> = {
  ethereum: "https://eth.blockscout.com",
  base: "https://base.blockscout.com",
  arbitrum: "https://arbitrum.blockscout.com",
  optimism: "https://optimism.blockscout.com",
  polygon: "https://polygon.blockscout.com",
};
export const EVM_SOURCE_NOTICE =
  "Blockscout, Routescan, dRPC, 1RPC, PublicNode and official chain nodes";
export function isEnsName(value: string): boolean {
  return (
    value.trim().toLowerCase().endsWith(".eth") &&
    value.trim().length > 4 &&
    !/[\s/:?#]/.test(value.trim())
  );
}
/** Unknown contracts must not be merged with a familiar asset just because they reuse its ticker. */
export const contractSymbol = (network: string, contract: string) =>
  `erc20:${network}:${contract.toLowerCase()}`;
export interface WalletToken {
  contractAddress: string;
  symbol: string;
  ticker: string;
  name: string;
  decimals: number;
  network?: string | undefined;
}
