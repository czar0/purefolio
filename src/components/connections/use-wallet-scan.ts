import { useEffect, useRef, useState } from "react";
import { EVM_NETWORKS, EVM_WALLET, isValidAddress } from "@/lib/connection-catalog";
import type { FetchBalances } from "@/lib/connection-sync";
import type { WalletToken } from "@/lib/wallet-sources";
import type { WalletBalance } from "@/lib/types";

export interface NetworkRead {
  id: string;
  status: "reading" | "ready" | "failed";
  balances: WalletBalance[];
  warnings?: string[];
}

/** Results belong to one address and consent state; stale lookups never replace a new scan. */
export function useWalletScan(
  provider: string,
  address: string,
  enabled: boolean,
  read: FetchBalances,
  claimed: Map<string, string>,
  initialNetworks?: string[],
  tracked: WalletToken[] = [],
  customRpcs?: Record<string, string[]>,
) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    key: string;
    reads: NetworkRead[];
    selected: string[];
    date: string;
  }>({
    key: "",
    reads: [],
    selected: [],
    date: "",
  });
  const multi = provider === EVM_WALLET.id;
  const addressValue = address.trim();
  const key =
    enabled && isValidAddress(provider, addressValue)
      ? `${provider}|${addressValue}|${attempt}`
      : "";
  const blocked = [...claimed.keys()].sort().join(",");
  const initial = initialNetworks?.join(",");
  const tokenKey = JSON.stringify(tracked);
  const rpcKey = JSON.stringify(customRpcs ?? {});
  const blockedRef = useRef(new Set<string>());
  const retrySnapshot = useRef<NetworkRead[] | null>(null);
  const retryIds = useRef<string[] | null>(null);
  const scanDate = useRef("");
  // A saved connection changes which networks are claimed; that must not start a second lookup.
  useEffect(() => {
    blockedRef.current = new Set(blocked.split(",").filter(Boolean));
    setState((prev) => ({
      ...prev,
      selected: prev.selected.filter((id) => !blockedRef.current.has(id)),
    }));
  }, [blocked]);
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const allIds = multi ? EVM_NETWORKS.map((c) => c.id) : [provider];
    const ids = retryIds.current ?? allIds;
    const prior = retrySnapshot.current;
    retryIds.current = null;
    retrySnapshot.current = null;
    const reads0 = allIds.map((id) =>
      ids.includes(id)
        ? { id, status: "reading" as const, balances: [] }
        : (prior?.find((r) => r.id === id) ?? { id, status: "failed" as const, balances: [] }),
    );
    if (!prior) scanDate.current = new Date().toISOString();
    setState({
      key,
      reads: reads0,
      selected: prior?.filter((r) => r.status === "ready").map((r) => r.id) ?? [],
      date: scanDate.current,
    });
    void (async () => {
      for (const id of ids) {
        let balances: WalletBalance[] = [];
        let warnings: string[] = [];
        let status: NetworkRead["status"] = "failed";
        try {
          const tokens = (JSON.parse(tokenKey) as WalletToken[]).filter(
            (t) => !t.network || t.network === id,
          );
          const result = await read({
            data: {
              chain: id,
              address: addressValue,
              ...(tokens.length ? { tokens } : {}),
              ...(customRpcs ? { customRpcs } : {}),
            },
          });
          if (result.ok) {
            balances = result.balances.map((b) => (multi ? { ...b, network: id } : b));
            status = "ready";
            warnings = result.warnings ?? [];
          }
        } catch {
          /* This network stays retryable rather than appearing empty. */
        }
        if (cancelled) return;
        const suggested =
          initial !== undefined
            ? initial.split(",").includes(id)
            : balances.some((b) => b.amount > 0);
        setState((prev) => ({
          ...prev,
          reads: prev.reads.map((r) => (r.id === id ? { id, status, balances, warnings } : r)),
          selected:
            status === "ready" && suggested && !blockedRef.current.has(id)
              ? [...prev.selected, id]
              : prev.selected,
        }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key, multi, provider, addressValue, read, initial, tokenKey, rpcKey, customRpcs]);

  const current = state.key === key && !!key;
  const reads = current ? state.reads : [];
  const selected = current ? state.selected : [];
  const complete = reads.length > 0 && reads.every((r) => r.status !== "reading");
  const selectedBalances = reads
    .filter((r) => !multi || selected.includes(r.id))
    .flatMap((r) => r.balances);
  return {
    warnings: reads
      .filter((r) => !multi || selected.includes(r.id))
      .flatMap((r) => r.warnings ?? []),
    reads,
    selected,
    complete,
    balances: selectedBalances,
    date: current ? state.date : "",
    ready:
      complete &&
      (multi
        ? selected.length > 0 &&
          selected.every((id) => reads.some((r) => r.id === id && r.status === "ready"))
        : reads.every((r) => r.status === "ready")),
    select: (ids: string[]) => setState((prev) => ({ ...prev, selected: ids })),
    retry: () => {
      const failed = reads.filter((r) => r.status === "failed").map((r) => r.id);
      if (!failed.length) return;
      retrySnapshot.current = reads;
      retryIds.current = failed;
      setAttempt((n) => n + 1);
    },
  };
}
