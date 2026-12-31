import { useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EVM_NETWORKS, EVM_WALLET, chainById, isValidAddress } from "@/lib/connection-catalog";
import type { FetchBalances } from "@/lib/connection-sync";
import type { WalletToken } from "@/lib/wallet-sources";
import type { Transaction, WalletBalance } from "@/lib/types";
import { ProviderLogo } from "./ProviderLogo";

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

const quantity = (amount: number) =>
  amount.toLocaleString("en-US", { maximumSignificantDigits: 12 });

export function NetworkSelector({
  reads,
  selected,
  onSelect,
  claimed,
  onRetry,
  disabled = false,
}: {
  reads: NetworkRead[];
  selected: string[];
  onSelect: (ids: string[]) => void;
  claimed: Map<string, string>;
  onRetry?: () => void;
  disabled?: boolean;
}) {
  const available = reads
    .filter((r) => r.status === "ready" && !claimed.has(r.id))
    .map((r) => r.id);
  const all = available.length > 0 && available.every((id) => selected.includes(id));
  return (
    <section
      aria-label="Networks to include"
      className="overflow-hidden rounded-xl border border-border"
    >
      <div className="flex items-center justify-between gap-3 bg-muted/40 px-3 py-3">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <Checkbox
            aria-label="Select all networks"
            checked={all ? true : selected.length ? "indeterminate" : false}
            disabled={disabled || !available.length}
            onCheckedChange={() => onSelect(all ? [] : available)}
          />
          Select all
        </label>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {selected.length} of {reads.length} selected
          </span>
          {onRetry && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={onRetry}
              className="h-7 gap-1 px-2 text-xs"
            >
              <RefreshCw className="h-3 w-3" />
              Recheck
            </Button>
          )}
        </div>
      </div>
      <div className="divide-y divide-border">
        {reads.map((r) => {
          const chain = chainById(r.id);
          const positive = r.balances.filter((b) => b.amount > 0);
          const owner = claimed.get(r.id);
          return (
            <label
              key={r.id}
              className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-3 px-3 py-3"
            >
              <Checkbox
                aria-label={`Include ${chain?.name ?? r.id}`}
                checked={selected.includes(r.id)}
                disabled={disabled || r.status !== "ready" || !!owner}
                onCheckedChange={(checked) =>
                  onSelect(checked ? [...selected, r.id] : selected.filter((id) => id !== r.id))
                }
              />
              <ProviderLogo group="chain" id={r.id} name={chain?.name ?? r.id} size="sm" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{chain?.name ?? r.id}</span>
                <span className="mt-0.5 block break-words text-[11px] leading-relaxed text-muted-foreground">
                  {owner
                    ? `Already tracked by ${owner}`
                    : r.status === "reading"
                      ? "Checking balances…"
                      : r.status === "failed"
                        ? "Couldn't check — retry to include"
                        : positive.length
                          ? positive
                              .slice(0, 3)
                              .map((b) => `${quantity(b.amount)} ${b.ticker}`)
                              .join(" + ") +
                            (positive.length > 3 ? ` + ${positive.length - 3} more tokens` : "")
                          : "No supported funds detected"}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </section>
  );
}

export function WalletReadStatus({
  reads,
  complete,
  retry,
  disabled = false,
}: {
  reads: NetworkRead[];
  complete: boolean;
  retry: () => void;
  disabled?: boolean;
}) {
  if (!reads.length) return null;
  if (!complete)
    return (
      <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
        <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
        Checking networks… {reads.filter((r) => r.status !== "reading").length} of {reads.length}
      </p>
    );
  const failed = reads.filter((r) => r.status === "failed");
  return (
    <div className="space-y-2">
      <p role="status" className="text-xs text-muted-foreground">
        {failed.length
          ? `${failed.length} networks couldn't be checked. You can continue with the others.`
          : "Balance check complete"}
      </p>
    </div>
  );
}

export function TransactionPreview({
  rows,
  portfolioName,
  date,
  emptyMessage = "No initial transfers will be added. This connection can be synced later to check for funds.",
}: {
  rows: Transaction[];
  portfolioName: string;
  date: string;
  emptyMessage?: string;
}) {
  return (
    <section
      aria-label="Transactions to be added"
      className="overflow-hidden rounded-xl border border-primary/25 bg-primary/5"
    >
      <div className="border-b border-primary/15 p-3">
        <h3 className="text-sm font-bold">Transactions to be added</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          {rows.length} {rows.length === 1 ? "transfer" : "transfers"} · {portfolioName}
        </p>
      </div>
      {rows.length ? (
        <ul className="max-h-64 divide-y divide-border overflow-y-auto">
          {rows.map((t) => (
            <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 p-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {t.ticker}{" "}
                  {t.network && (
                    <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-normal text-muted-foreground">
                      {chainById(t.network)?.name ?? t.network}
                    </span>
                  )}
                </p>
                {t.contractAddress && (
                  <p className="mt-1 break-all font-mono text-[10px] text-muted-foreground">
                    {t.contractAddress}
                  </p>
                )}
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Transfer {t.transferDirection} · Current balance ·{" "}
                  {new Date(t.date).toLocaleDateString()}
                </p>
              </div>
              <span className="self-center text-right font-mono text-xs font-semibold">
                {t.transferDirection === "OUT" ? "−" : "+"}
                {quantity(t.amount)} {t.ticker}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="p-3 text-xs leading-relaxed text-muted-foreground">{emptyMessage}</p>
      )}
    </section>
  );
}
