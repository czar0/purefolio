import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { EVM_WALLET, isEvmNetwork, isValidAddress } from "./connection-catalog";
import { isEnsName, normalizeRpcUrl } from "./wallet-sources";
import { resolveEnsAddress } from "./wallet-rpc.server";
import type { WalletBalance } from "./types";
import { getEvmWalletBalances, getWalletRead } from "./wallet-balances.server";
import { readEvmHistory } from "./wallet-history.server";

export type WalletBalancesResult =
  | { ok: true; balances: WalletBalance[]; failed?: string[]; warnings?: string[] }
  | { ok: false; error: string };

const UNREADABLE = "This wallet couldn't be read right now. Try again in a moment.";

/** Reads public balances for a public address; nothing about the wallet is stored. */
export const fetchWalletBalances = createServerFn({ method: "POST" })
  .validator((d) =>
    z
      .object({
        chain: z.string().min(1).max(20),
        address: z.string().min(20).max(120),
        tokens: z
          .array(
            z.object({
              contractAddress: z.string().regex(/^0x[0-9a-f]{40}$/i),
              symbol: z.string().max(120),
              ticker: z.string().max(40),
              name: z.string().max(120),
              decimals: z.number().int().min(0).max(255),
              network: z.string().max(20).optional(),
            }),
          )
          .max(10000)
          .optional(),
        networks: z.array(z.string().min(1).max(20)).max(20).optional(),
        customRpcs: z
          .record(
            z.string().max(20),
            z
              .array(
                z
                  .string()
                  .max(2048)
                  .refine(
                    (url) => normalizeRpcUrl(url) === url,
                    "Use a public HTTPS RPC URL without credentials or fragments.",
                  ),
              )
              .max(8),
          )
          .optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<WalletBalancesResult> => {
    const address = data.address.trim();
    if (!isValidAddress(data.chain, address))
      return { ok: false, error: "That doesn't look like a valid address for this network." };
    try {
      if (data.chain === EVM_WALLET.id) {
        const networks = [...new Set(data.networks ?? [])].filter(isEvmNetwork);
        if (!networks.length) return { ok: false, error: "Choose at least one network to read." };
        const read = await getEvmWalletBalances(networks, address, data.tokens, data.customRpcs);
        if (read.failed.length === networks.length) return { ok: false, error: UNREADABLE };
        return { ok: true, balances: read.balances, failed: read.failed, warnings: read.warnings };
      }
      return { ok: true, ...(await getWalletRead(data.chain, address, data.tokens)) };
    } catch (e) {
      console.error("Wallet balance lookup failed", data.chain, e);
      return { ok: false, error: UNREADABLE };
    }
  });

export const resolveWalletName = createServerFn({ method: "POST" })
  .validator((d) => z.object({ name: z.string().min(5).max(120) }).parse(d))
  .handler(
    async ({ data }): Promise<{ ok: true; address: string } | { ok: false; error: string }> => {
      if (!isEnsName(data.name)) return { ok: false, error: "Enter a valid .eth name." };
      try {
        const address = await resolveEnsAddress(data.name);
        return address && !/^0x0{40}$/i.test(address)
          ? { ok: true, address }
          : { ok: false, error: "This .eth name has no Ethereum address record." };
      } catch {
        return {
          ok: false,
          error:
            "This .eth name could not be resolved. Check its spelling or use the public 0x address and try again.",
        };
      }
    },
  );

export const fetchWalletHistory = createServerFn({ method: "POST" })
  .validator((data) =>
    z
      .object({
        connectionId: z.string().min(1).max(120),
        portfolioId: z.string().min(1).max(120),
        name: z.string().min(1).max(120),
        address: z.string().regex(/^0x[0-9a-f]{40}$/i),
        network: z.string().min(1).max(40),
        since: z.string().datetime(),
        maxPages: z.number().int().min(1).max(20).optional(),
      })
      .parse(data),
  )
  .handler(({ data }) => readEvmHistory(data, data.since, data.maxPages));
