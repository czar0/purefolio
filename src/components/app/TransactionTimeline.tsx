import { useMemo, useState } from "react";
import { Filter, MoreVertical, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { endpointLabel, WAY_TAG } from "./way-tag";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { remove } from "@/lib/db";
import { formatNativeAmount } from "@/lib/format-money";
import { isWalletDividend } from "@/lib/asset-transactions";
import {
  invalidTransactionIds,
  transactionAverages,
  WAY_LABELS,
  WAYS,
} from "@/lib/portfolio-tools";
import type { Transaction, Way } from "@/lib/types";
import { qty, useMoney } from "@/hooks/use-money";
import { cn } from "@/lib/utils";
import { AddTransactionDialog } from "./AddTransaction";
import type { PickedAsset } from "./asset-search-utils";

export function TransactionTimeline({
  transactions,
  validationTransactions = transactions,
  priceUsd = 0,
  fx = () => 1,
  preset,
}: {
  transactions: Transaction[];
  validationTransactions?: Transaction[];
  priceUsd?: number;
  fx?: (c: string) => number;
  preset: PickedAsset;
}) {
  const { fmt, hideBalances } = useMoney();
  const [filterOpen, setFilterOpen] = useState(false);
  const [selected, setSelected] = useState<Way[]>([...WAYS]);
  const [onlyInvalid, setOnlyInvalid] = useState(false);
  const [edit, setEdit] = useState<Transaction | undefined>();
  const [add, setAdd] = useState(false);
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const invalid = useMemo(
    () => invalidTransactionIds(validationTransactions),
    [validationTransactions],
  );
  const rows = [...transactions]
    .filter((t) => !t.deleted && selected.includes(t.way) && (!onlyInvalid || invalid.has(t.id)))
    .sort((a, b) => b.date.localeCompare(a.date));
  const avg = transactionAverages(transactions, fx);
  const native = (v: number, c: string) => (hideBalances ? "••••" : formatNativeAmount(v, c));
  const cash = preset.assetType === "FIAT";
  return (
    <div className="py-5">
      {!cash && (
        <div className="mb-5 grid grid-cols-3 gap-2 text-center text-xs text-muted-foreground">
          <div>
            Avg. Buy Price
            <p className="tabular mt-1 font-bold text-foreground">
              {avg.buy ? fmt(avg.buy.priceUsd) : "—"}
            </p>
          </div>
          <div>
            Avg. Sell Price
            <p className="tabular mt-1 font-bold text-foreground">
              {avg.sell ? fmt(avg.sell.priceUsd) : "—"}
            </p>
          </div>
          <div>
            Transactions
            <p className="tabular mt-1 font-bold text-foreground">
              {transactions.filter((t) => !t.deleted).length}
            </p>
          </div>
        </div>
      )}
      <div className="mb-5 flex items-center justify-between gap-2">
        <Button variant="ghost" onClick={() => setAdd(true)}>
          <Plus />
          New Transaction
        </Button>
        <Button variant="outline" size="sm" onClick={() => setFilterOpen(true)}>
          <Filter />
          Filter{selected.length !== WAYS.length || onlyInvalid ? " · Active" : ""}
        </Button>
      </div>
      <div className="space-y-5">
        {rows.map((t) => {
          const internal = t.way === "TRANSFER" && t.transferDirection === "INTERNAL";
          const walletDividend = isWalletDividend(t);
          const incoming =
            t.way === "BUY" ||
            t.way === "DEPOSIT" ||
            t.way === "DIVIDEND" ||
            t.way === "AUTO_DIVIDEND" ||
            (t.way === "TRANSFER" && t.transferDirection !== "OUT");
          const cost =
            (t.quoteAmount ?? 0) * fx(t.quoteCurrency ?? "USD") +
            (t.feeAmount ?? 0) * fx(t.feeCurrency ?? "USD");
          const worth = t.amount * priceUsd;
          const delta = cost > 0 ? (worth / cost - 1) * 100 : null;
          const amt = hideBalances
            ? "••••"
            : cash
              ? native(t.amount, t.symbol)
              : `${qty(t.amount)} ${t.ticker}`;
          const pair = `${t.ticker}/${t.quoteCurrency ?? "USD"}`;
          const price =
            t.amount > 0 && t.quoteAmount !== undefined
              ? native(t.quoteAmount / t.amount, t.quoteCurrency ?? "USD")
              : "—";
          const fee =
            (t.feeAmount ?? 0) > 0 ? native(t.feeAmount ?? 0, t.feeCurrency ?? "USD") : "-";
          const worthNow = priceUsd > 0 ? fmt(worth) : "—";
          const worthThen =
            t.quoteAmount !== undefined
              ? fmt((t.quoteAmount ?? 0) * fx(t.quoteCurrency ?? "USD"))
              : "—";
          const d = new Date(t.date);
          const when = `${d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })} at ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}${t.exchange ? ` via ${t.exchange}` : ""}`;
          const fromLabel = endpointLabel(
            t.transferFrom ??
              (t.way === "DIVIDEND" || t.way === "AUTO_DIVIDEND"
                ? "DIVIDENDS"
                : incoming
                  ? "OTHER"
                  : undefined),
            t.exchange,
          );
          const toLabel = endpointLabel(
            t.transferTo ?? (incoming ? (t.exchange ? "EXCHANGE" : "MY_WALLET") : "OTHER"),
            t.exchange,
          );
          let fields: [string, string, number?][];
          if (cash)
            fields = [
              ["Amount", amt],
              ["Currency", t.symbol],
              ["Fee", fee],
            ];
          else if (t.way === "BUY")
            fields = [
              [`Buy Price (${pair})`, price],
              ["Amount Added", amt],
              ["Due to sell of", t.quoteCurrency ?? "—"],
              ["Cost (incl. Fee)", t.quoteAmount !== undefined ? fmt(cost) : "—"],
              ["Worth", worthNow],
              ...(delta !== null && !hideBalances
                ? [
                    ["Delta", `${delta > 0 ? "+" : ""}${delta.toFixed(2)}%`, delta] as [
                      string,
                      string,
                      number,
                    ],
                  ]
                : []),
            ];
          else if (t.way === "SELL")
            fields = [
              [`Sell Price (${pair})`, price],
              ["Amount Deducted", amt],
              [
                "Proceeds",
                t.quoteAmount !== undefined
                  ? fmt(
                      (t.quoteAmount ?? 0) * fx(t.quoteCurrency ?? "USD") -
                        (t.feeAmount ?? 0) * fx(t.feeCurrency ?? "USD"),
                    )
                  : "—",
              ],
              ["Due to buy of", t.quoteCurrency ?? "—"],
            ];
          else if (t.way === "AUTO_SPLIT") fields = [["Split multiplier", `${t.amount}×`]];
          else if (t.way === "TRANSFER")
            fields = [
              ["From", fromLabel],
              ["Amount Transferred", amt],
              ["To", toLabel],
              ["Fee", fee],
              ["Worth Now", worthNow],
              ["Worth Then", worthThen],
            ];
          else if ((t.way === "DIVIDEND" || t.way === "AUTO_DIVIDEND") && !walletDividend)
            fields = [
              ["From", fromLabel],
              [
                "Dividend",
                t.quoteAmount !== undefined ? native(t.quoteAmount, t.quoteCurrency ?? "USD") : "—",
              ],
              ["Worth Then", worthThen],
              ["Fee", fee],
            ];
          else
            fields = [
              ["From", fromLabel],
              [incoming ? "Amount Deposited" : "Amount Withdrawn", amt],
              ["To", toLabel],
              ["Fee", fee],
              ["Worth Now", worthNow],
              ["Worth Then", worthThen],
            ];
          return (
            <article key={t.id}>
              <div className="mb-2 flex items-center gap-2">
                <span
                  className={cn(
                    "shrink-0 rounded border px-1.5 py-0.5 text-xs font-bold",
                    WAY_TAG[t.way],
                  )}
                >
                  {internal
                    ? "Transfer · My Wallet"
                    : walletDividend
                      ? `${WAY_LABELS[t.way]} · My Wallet`
                      : WAY_LABELS[t.way]}
                </span>
                {t.externalUrl ? (
                  <a
                    className="min-w-0 flex-1 truncate text-xs text-muted-foreground underline-offset-2 hover:underline"
                    href={t.externalUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {when}
                  </a>
                ) : (
                  <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{when}</p>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Actions for transaction ${t.id}`}
                    >
                      <MoreVertical />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setEdit(t)}>
                      <Pencil />
                      Edit transaction
                    </DropdownMenuItem>
                    <DropdownMenuItem className="text-loss" onSelect={() => setDeleting(t)}>
                      <Trash2 />
                      Delete transaction
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border border-border bg-card p-4 text-sm">
                {fields.map(([l, v, tone]) => (
                  <Field key={l} label={l} value={v} {...(tone !== undefined ? { tone } : {})} />
                ))}
                {t.notes && (
                  <div className="col-span-2">
                    <p className="text-xs text-muted-foreground">Notes</p>
                    <p className="mt-1 break-words text-xs font-bold">{t.notes}</p>
                  </div>
                )}
                {invalid.has(t.id) && (
                  <div className="col-span-2 flex gap-3 rounded-md bg-muted p-3 text-xs text-muted-foreground">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-tag-withdraw" />
                    <p>
                      This transaction causes a negative asset balance. You can keep it or edit it
                      so your holdings never dip below zero; Settings decides whether it is counted.
                    </p>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {rows.length === 0 && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          No transactions match these filters.
        </p>
      )}
      <Dialog open={filterOpen} onOpenChange={setFilterOpen}>
        <DialogContent
          className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-sm overflow-y-auto"
          aria-describedby={undefined}
        >
          <DialogHeader>
            <DialogTitle>Filter transactions</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {WAYS.map((w) => (
              <label key={w} className="flex items-center justify-between gap-3 py-1 text-sm">
                {WAY_LABELS[w]}
                <Checkbox
                  checked={selected.includes(w)}
                  onCheckedChange={(v) =>
                    setSelected(v ? [...selected, w] : selected.filter((x) => x !== w))
                  }
                />
              </label>
            ))}
            <label className="flex items-center justify-between gap-4 border-t border-border pt-4 text-sm">
              Only invalid transactions
              <Switch checked={onlyInvalid} onCheckedChange={setOnlyInvalid} />
            </label>
            <div className="flex justify-between gap-2 pt-3">
              <Button
                variant="ghost"
                onClick={() => {
                  setSelected([...WAYS]);
                  setOnlyInvalid(false);
                }}
              >
                Reset
              </Button>
              <Button onClick={() => setFilterOpen(false)}>Done</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <AddTransactionDialog
        open={add || !!edit}
        onOpenChange={(v) => {
          if (!v) {
            setAdd(false);
            setEdit(undefined);
          }
        }}
        preset={preset}
        {...(edit ? { edit } : {})}
      />
      <Dialog
        open={!!deleting}
        onOpenChange={(v) => {
          if (!v) setDeleting(null);
        }}
      >
        <DialogContent className="w-[calc(100%-2rem)] max-w-sm" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Delete transaction?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Your balances will be recalculated. This cannot be undone.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                if (!deleting) return;
                try {
                  await remove("transactions", [deleting.id]);
                  setDeleting(null);
                  toast.success("Transaction deleted");
                } catch {
                  toast.error("Transaction could not be deleted");
                }
              }}
            >
              Delete transaction
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, value, tone }: { label: string; value: string; tone?: number }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={cn(
          "tabular mt-0.5 break-words font-bold",
          tone !== undefined && (tone >= 0 ? "text-gain" : "text-loss"),
        )}
      >
        {value}
      </p>
    </div>
  );
}
