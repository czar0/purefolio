/**
 * Supported EVM mainnets. Keep chain identity, native asset, public RPCs and explorer URLs here.
 * To add a chain, add one record below; the picker, RPC settings, balance reader and explorer
 * links derive their network lists from this file.
 */
export interface EvmNetworkConfig {
  id: string;
  name: string;
  chainId: number;
  ticker: string;
  nativeName: string;
  rpcs: string[];
  explorer: string;
  blockscout?: string;
  routescanApi?: string;
  ensLookup?: boolean;
}

export const EVM_NETWORKS: EvmNetworkConfig[] = [
  {
    id: "ethereum",
    name: "Ethereum",
    chainId: 1,
    ticker: "ETH",
    nativeName: "Ethereum",
    rpcs: [
      "https://cloudflare-eth.com",
      "https://eth.drpc.org",
      "https://1rpc.io/eth",
      "https://ethereum-rpc.publicnode.com",
    ],
    explorer: "https://etherscan.io",
    blockscout: "https://eth.blockscout.com",
    routescanApi: "https://api.routescan.io",
    ensLookup: true,
  },
  {
    id: "base",
    name: "Base",
    chainId: 8453,
    ticker: "ETH",
    nativeName: "Ethereum",
    rpcs: [
      "https://mainnet.base.org",
      "https://base.drpc.org",
      "https://1rpc.io/base",
      "https://base-rpc.publicnode.com",
    ],
    explorer: "https://basescan.org",
    blockscout: "https://base.blockscout.com",
  },
  {
    id: "arbitrum",
    name: "Arbitrum One",
    chainId: 42161,
    ticker: "ETH",
    nativeName: "Ethereum",
    rpcs: [
      "https://arb1.arbitrum.io/rpc",
      "https://arbitrum.drpc.org",
      "https://1rpc.io/arb",
      "https://arbitrum-one-rpc.publicnode.com",
    ],
    explorer: "https://arbiscan.io",
    blockscout: "https://arbitrum.blockscout.com",
  },
  {
    id: "optimism",
    name: "OP Mainnet",
    chainId: 10,
    ticker: "ETH",
    nativeName: "Ethereum",
    rpcs: [
      "https://mainnet.optimism.io",
      "https://optimism.drpc.org",
      "https://1rpc.io/op",
      "https://optimism-rpc.publicnode.com",
    ],
    explorer: "https://optimistic.etherscan.io",
    blockscout: "https://optimism.blockscout.com",
  },
  {
    id: "polygon",
    name: "Polygon PoS",
    chainId: 137,
    ticker: "POL",
    nativeName: "Polygon",
    rpcs: [
      "https://polygon-bor-rpc.publicnode.com",
      "https://polygon.drpc.org",
      "https://1rpc.io/polygon",
    ],
    explorer: "https://polygonscan.com",
    blockscout: "https://polygon.blockscout.com",
  },
  {
    id: "bsc",
    name: "BNB Smart Chain",
    chainId: 56,
    ticker: "BNB",
    nativeName: "BNB",
    rpcs: [
      "https://bsc-dataseed.bnbchain.org",
      "https://1rpc.io/bnb",
      "https://bsc-rpc.publicnode.com",
    ],
    explorer: "https://bscscan.com",
  },
  {
    id: "avalanche",
    name: "Avalanche C-Chain",
    chainId: 43114,
    ticker: "AVAX",
    nativeName: "Avalanche",
    rpcs: [
      "https://api.avax.network/ext/bc/C/rpc",
      "https://1rpc.io/avax/c",
      "https://avalanche-c-chain-rpc.publicnode.com",
    ],
    explorer: "https://snowtrace.io",
    routescanApi: "https://api.routescan.io",
  },
  {
    id: "linea",
    name: "Linea",
    chainId: 59144,
    ticker: "ETH",
    nativeName: "Ethereum",
    rpcs: ["https://rpc.linea.build", "https://linea.drpc.org"],
    explorer: "https://lineascan.build",
    blockscout: "https://explorer.linea.build",
  },
  {
    id: "zksync",
    name: "zkSync Era",
    chainId: 324,
    ticker: "ETH",
    nativeName: "Ethereum",
    rpcs: ["https://mainnet.era.zksync.io"],
    explorer: "https://explorer.zksync.io",
  },
  {
    id: "scroll",
    name: "Scroll",
    chainId: 534352,
    ticker: "ETH",
    nativeName: "Ethereum",
    rpcs: ["https://rpc.scroll.io"],
    explorer: "https://scrollscan.com",
  },
  {
    id: "mantle",
    name: "Mantle",
    chainId: 5000,
    ticker: "MNT",
    nativeName: "Mantle",
    rpcs: ["https://rpc.mantle.xyz"],
    explorer: "https://mantlescan.xyz",
  },
  {
    id: "gnosis",
    name: "Gnosis Chain",
    chainId: 100,
    ticker: "XDAI",
    nativeName: "xDAI",
    rpcs: ["https://rpc.gnosischain.com"],
    explorer: "https://gnosisscan.io",
    blockscout: "https://gnosis.blockscout.com",
  },
  {
    id: "celo",
    name: "Celo",
    chainId: 42220,
    ticker: "CELO",
    nativeName: "Celo",
    rpcs: ["https://forno.celo.org"],
    explorer: "https://celoscan.io",
    blockscout: "https://celo.blockscout.com",
  },
  {
    id: "mode",
    name: "Mode",
    chainId: 34443,
    ticker: "ETH",
    nativeName: "Ethereum",
    rpcs: ["https://mainnet.mode.network"],
    explorer: "https://modescan.io",
  },
  {
    id: "zora",
    name: "Zora",
    chainId: 7777777,
    ticker: "ETH",
    nativeName: "Ethereum",
    rpcs: ["https://rpc.zora.energy"],
    explorer: "https://explorer.zora.energy",
  },
  {
    id: "opbnb",
    name: "opBNB",
    chainId: 204,
    ticker: "BNB",
    nativeName: "BNB",
    rpcs: ["https://opbnb-mainnet-rpc.bnbchain.org"],
    explorer: "https://opbnbscan.com",
  },
  {
    id: "sonic",
    name: "Sonic",
    chainId: 146,
    ticker: "S",
    nativeName: "Sonic",
    rpcs: ["https://rpc.soniclabs.com"],
    explorer: "https://sonicscan.org",
  },
  {
    id: "unichain",
    name: "Unichain",
    chainId: 130,
    ticker: "ETH",
    nativeName: "Ethereum",
    rpcs: ["https://mainnet.unichain.org"],
    explorer: "https://uniscan.xyz",
  },
  {
    id: "berachain",
    name: "Berachain",
    chainId: 80094,
    ticker: "BERA",
    nativeName: "Berachain",
    rpcs: ["https://rpc.berachain.com"],
    explorer: "https://berascan.com",
  },
  {
    id: "cronos",
    name: "Cronos EVM",
    chainId: 25,
    ticker: "CRO",
    nativeName: "Cronos",
    rpcs: ["https://evm.cronos.org"],
    explorer: "https://cronoscan.com",
  },
  {
    id: "sei",
    name: "Sei EVM",
    chainId: 1329,
    ticker: "SEI",
    nativeName: "Sei",
    rpcs: ["https://evm-rpc.sei-apis.com"],
    explorer: "https://seiscan.io",
  },
  {
    id: "taiko",
    name: "Taiko",
    chainId: 167000,
    ticker: "ETH",
    nativeName: "Ethereum",
    rpcs: ["https://rpc.mainnet.taiko.xyz"],
    explorer: "https://taikoscan.io",
  },
];

export const evmNetwork = (id: string) => EVM_NETWORKS.find((network) => network.id === id);
export const DEFAULT_EVM_NETWORK_ID = EVM_NETWORKS[0]!.id;
