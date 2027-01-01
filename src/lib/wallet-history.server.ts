import { z } from "zod";
import { BLOCKSCOUT_HOSTS, contractSymbol } from "./wallet-sources";
import { chainById } from "./connection-catalog";
import type { Transaction } from "./types";

const address = z
  .object({ hash: z.string().regex(/^0x[0-9a-f]{40}$/i) })
  .nullable()
  .optional();
const pageSchema = z.object({
  items: z.array(z.record(z.string(), z.unknown())),
  next_page_params: z
    .record(z.string(), z.union([z.string(), z.number()]))
    .nullable()
    .optional(),
});
const MAX_PAGES = 20;

async function getPage(url: URL) {
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Explorer answered ${response.status}`);
  return pageSchema.parse(await response.json());
}

function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}
function amount(value: unknown, decimals: unknown): number | undefined {
  const raw = str(value);
  const d = typeof decimals === "number" ? decimals : Number(decimals);
  if (!raw || !/^\d+$/.test(raw) || !Number.isInteger(d) || d < 0 || d > 255) return;
  const result = Number(
    `${raw.slice(0, Math.max(0, raw.length - d)) || "0"}.${d ? raw.padStart(d + 1, "0").slice(-d) : "0"}`,
  );
  return Number.isFinite(result) && result > 0 ? result : undefined;
}
function nestedAddress(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return;
  return address.safeParse(value).success ? (value as { hash: string }).hash : undefined;
}
function dateValue(value: unknown): string | undefined {
  const s = str(value);
  if (!s || !Number.isFinite(Date.parse(s))) return;
  return new Date(s).toISOString();
}

/** Reads recent direct native and verified ERC-20 movements from a Blockscout instance. */
export async function readEvmHistory(
  input: {
    connectionId: string;
    portfolioId: string;
    name: string;
    address: string;
    network: string;
  },
  since: string,
  maxPages = MAX_PAGES,
): Promise<{ rows: Transaction[]; complete: boolean }> {
  const host = BLOCKSCOUT_HOSTS[input.network];
  if (!host) return { rows: [], complete: false };
  const found: Transaction[] = [];
  let complete = true;
  for (const feed of ["transactions", "token-transfers"] as const) {
    let cursor: Record<string, string | number> | null = {};
    const seen = new Set<string>();
    for (let pageNo = 0; cursor && pageNo < maxPages; pageNo++) {
      const key = JSON.stringify(cursor);
      if (seen.has(key)) break;
      seen.add(key);
      const url = new URL(`/api/v2/addresses/${input.address}/${feed}`, host);
      for (const [k, v] of Object.entries(cursor)) url.searchParams.set(k, String(v));
      const data = await getPage(url);
      let reachedSince = false;
      data.items.forEach((raw) => {
        const row = raw as Record<string, unknown>;
        const date = dateValue(row["timestamp"] ?? row["block_timestamp"]);
        if (!date) return;
        if (date < since) {
          reachedSince = true;
          return;
        }
        const from = nestedAddress(row["from"]);
        const to = nestedAddress(row["to"]);
        const owner = input.address.toLowerCase();
        const direction =
          to?.toLowerCase() === owner ? "IN" : from?.toLowerCase() === owner ? "OUT" : undefined;
        if (!direction || (row["status"] && row["status"] !== "ok") || row["result"] === "error")
          return;
        const hash = str(row["transaction_hash"]) ?? str(row["hash"]);
        if (!hash) return;
        let ticker = "";
        let name = "";
        let symbol = "";
        let contractAddress: string | undefined;
        let decimals = 18;
        let value: number | undefined;
        if (feed === "transactions") {
          value = amount(row["value"], 18);
          ticker = chainById(input.network)?.ticker ?? "ETH";
          name = chainById(input.network)?.name ?? "Native coin";
          symbol = `${ticker}-USD`;
        } else {
          const tokenValue = row["token"];
          const token =
            tokenValue && typeof tokenValue === "object"
              ? (tokenValue as Record<string, unknown>)
              : {};
          if (token["type"] !== "ERC-20" || token["is_verified"] !== true) return;
          contractAddress = str(token["address_hash"])?.toLowerCase();
          ticker = (str(token["symbol"]) ?? "").trim().slice(0, 40);
          name = (str(token["name"]) ?? "").trim().slice(0, 120);
          const totalValue = row["total"];
          const total =
            totalValue && typeof totalValue === "object"
              ? (totalValue as Record<string, unknown>)
              : {};
          decimals = Number(token["decimals"] ?? total["decimals"]);
          value = amount(total["value"], decimals);
          if (!contractAddress || !ticker || !value) return;
          symbol = contractSymbol(input.network, contractAddress);
        }
        if (!value) return;
        const eventIndex =
          feed === "token-transfers"
            ? (str(row["log_index"]) ??
              str(row["index"]) ??
              `${contractAddress}:${from}:${to}:${value}`)
            : "native";
        found.push({
          id: `${input.connectionId}:${input.network}:${hash}:${feed}:${eventIndex}`,
          updatedAt: 0,
          portfolioId: input.portfolioId,
          date,
          way: "TRANSFER",
          symbol,
          ticker,
          name,
          assetType: "CRYPTO",
          amount: value,
          exchange: input.name,
          notes: `On-chain ${feed === "transactions" ? "native" : "ERC-20"} transfer · ${hash}`,
          externalUrl: `${host}/tx/${encodeURIComponent(hash)}`,
          connectionId: input.connectionId,
          network: input.network,
          transferDirection: direction,
          transferFrom: direction === "IN" ? (from ?? "OTHER") : "MY_WALLET",
          transferTo: direction === "OUT" ? (to ?? "OTHER") : "MY_WALLET",
          ...(contractAddress ? { contractAddress, decimals } : {}),
        });
      });
      if (reachedSince || !data.next_page_params) {
        cursor = null;
        break;
      }
      cursor = data.next_page_params;
      if (pageNo === maxPages - 1) complete = false;
    }
  }
  return { rows: found, complete };
}
