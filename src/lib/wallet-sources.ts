import { EVM_NETWORKS } from "./evm-networks";

/** Default public destinations. Custom destinations stay on this device until a scan. */
export const DEFAULT_WALLET_RPCS: Record<string, string[]> = Object.fromEntries(
  EVM_NETWORKS.map(({ id, rpcs }) => [id, rpcs]),
);
export const WALLET_RPCS_STORAGE_KEY = "purefolio-custom-rpcs";
export const WALLET_RPCS = DEFAULT_WALLET_RPCS;
const PRIVATE_HOST =
  /(^localhost$|\.localhost$|\.local$|^127\.|^10\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\.|^0\.|^\[?(::1|fc[0-9a-f]{2}:|fd[0-9a-f]{2}:|fe80:))/i;
export function normalizeRpcUrl(value: string): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value.trim());
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.hash ||
      PRIVATE_HOST.test(url.hostname)
    )
      return null;
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}
export function normalizeRpcList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value
        .slice(0, 8)
        .map((v) => normalizeRpcUrl(v))
        .filter((v): v is string => !!v),
    ),
  ];
}
export function getCustomRpcs(): Record<string, string[]> {
  const output = { ...DEFAULT_WALLET_RPCS };
  if (typeof window === "undefined") return output;
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(WALLET_RPCS_STORAGE_KEY) ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return output;
    for (const network of Object.keys(DEFAULT_WALLET_RPCS)) {
      const entries = normalizeRpcList((raw as Record<string, unknown>)[network]);
      if (entries.length) output[network] = entries;
    }
  } catch {
    /* Bad storage falls back to defaults per network. */
  }
  return output;
}
export function saveCustomRpcs(rpcs: Record<string, string[]>): void {
  const stored: Record<string, string[]> = {};
  for (const [network, defaults] of Object.entries(DEFAULT_WALLET_RPCS)) {
    const entries = normalizeRpcList(rpcs[network]);
    if (entries.length && JSON.stringify(entries) !== JSON.stringify(defaults))
      stored[network] = entries;
  }
  localStorage.setItem(WALLET_RPCS_STORAGE_KEY, JSON.stringify(stored));
}
export function resetCustomRpcs(): void {
  localStorage.removeItem(WALLET_RPCS_STORAGE_KEY);
}
export const CHAIN_IDS: Record<string, number> = Object.fromEntries(
  EVM_NETWORKS.map(({ id, chainId }) => [id, chainId]),
);
export const BLOCKSCOUT_HOSTS: Record<string, string> = Object.fromEntries(
  EVM_NETWORKS.filter((network) => network.blockscout).map(({ id, blockscout }) => [
    id,
    blockscout!,
  ]),
);
export const ROUTESCAN_APIS: Record<string, string> = Object.fromEntries(
  EVM_NETWORKS.filter((network) => network.routescanApi).map(({ id, routescanApi }) => [
    id,
    routescanApi!,
  ]),
);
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
