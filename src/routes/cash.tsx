import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app/AppShell";
import { AddTransactionDialog } from "@/components/app/AddTransaction";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePortfolio } from "@/hooks/use-portfolio";
import { useMoney } from "@/hooks/use-money";
import { availableCash, availableCashMovements, CURRENCIES } from "@/lib/portfolio-tools";
import { remove } from "@/lib/db";
import { formatNativeAmount } from "@/lib/format-money";
import type { Transaction } from "@/lib/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/cash")({
  head: () => ({
    meta: [
      { title: "Available Cash — Purefolio" },
      {
        name: "description",
        content: "Your cash balances and deposits, withdrawals and trade movements by currency.",
      },
      { property: "og:title", content: "Available Cash — Purefolio" },
      {
        property: "og:description",
        content: "Manage cash balances and transaction history across your portfolios.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CashPage,
});
function CashPage() {
  const p = usePortfolio();
  const { fmt, hideBalances, currency: displayCurrency } = useMoney();
  const [selected, setSelected] = useState("all");
  const [currency, setCurrency] = useState("USD");
  const [add, setAdd] = useState(false);
  const [edit, setEdit] = useState<Transaction | undefined>();
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const balances = availableCash(p.txs ?? []);
  const movements = availableCashMovements(p.txs ?? []);
  const fx = (c: string) => (c === "USD" ? 1 : (p.quotes.get(c)?.priceUsd ?? 0));
  const missingRates = [...balances.keys()].filter((c) => fx(c) === 0);
  const total = [...balances].reduce((s, [c, v]) => s + v * fx(c), 0);
  const otherBalances = [...balances].filter(([c]) => c !== displayCurrency);
  const native = (v: number, c: string) => (hideBalances ? "••••" : formatNativeAmount(v, c));
  // Fees and trades in the same currency appear as one net ledger entry.
  const grouped = new Map<
    string,
    { t: Transaction; currency: string; amount: number; reasons: string[] }
  >();
  movements
    .filter((m) => selected === "all" || m.currency === selected)
    .forEach((m) => {
      const key = `${m.transaction.id}:${m.currency}`;
      const item = grouped.get(key) ?? {
        t: m.transaction,
        currency: m.currency,
        amount: 0,
        reasons: [],
      };
      item.amount += m.amount;
      item.reasons.push(m.reason);
      grouped.set(key, item);
    });
  return (
    <AppShell
      title="Available Cash"
      action={
        <Button asChild size="icon" variant="ghost" aria-label="Back to portfolio">
          <Link to="/portfolio">
            <ArrowLeft />
          </Link>
        </Button>
      }
    >
      <section className="pt-6">
        <p className="text-xs font-semibold uppercase text-muted-foreground">
          Total balance · {displayCurrency}
        </p>
        <p className="tabular mt-2 break-words text-3xl font-extrabold">
          {missingRates.length ? "—" : fmt(total)}
        </p>
        {missingRates.length > 0 && (
          <p className="mt-1 text-xs text-muted-foreground">
            Exchange rates unavailable for {missingRates.join(", ")}.
          </p>
        )}
      </section>
      {otherBalances.length > 0 && (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {otherBalances.map(([c, amount]) => (
            <Button
              variant={selected === c ? "secondary" : "outline"}
              key={c}
              onClick={() => setSelected(selected === c ? "all" : c)}
              className="h-auto flex-col items-start gap-2 p-4 text-left"
            >
              <span className="text-xs text-muted-foreground">Available {c}</span>
              <span
                className={cn(
                  "tabular w-full break-words whitespace-normal text-lg font-bold",
                  amount < 0 && "text-loss",
                )}
              >
                {native(amount, c)}
              </span>
            </Button>
          ))}
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <select
          aria-label="Cash transaction currency"
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
        >
          {CURRENCIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <Button variant="secondary" onClick={() => setAdd(true)}>
          <Plus />
          New Transaction
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setSelected("all")} className="ml-auto">
          All currencies
        </Button>
      </div>
      <div className="my-6 space-y-5">
        {[...grouped.values()].map((m) => (
          <article key={`${m.t.id}:${m.currency}`} className="border-l border-border pl-4">
            <div className="mb-2 flex items-center gap-2">
              <span
                className={cn(
                  "rounded border px-2 py-1 text-xs font-bold",
                  m.amount >= 0 ? "border-gain/50 text-gain" : "border-loss/50 text-loss",
                )}
              >
                {m.amount >= 0 ? "Deposit" : "Withdrawal"}
              </span>
              <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                {new Date(m.t.date).toLocaleString()}
                {m.t.exchange ? ` · ${m.t.exchange}` : ""}
              </p>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Edit cash transaction ${m.t.id}`}
                title="Edit transaction"
                onClick={() => setEdit(m.t)}
              >
                <Pencil />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Delete cash transaction ${m.t.id}`}
                title="Delete transaction"
                onClick={() => setDeleting(m.t)}
              >
                <Trash2 />
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-border p-4">
              <div>
                <p className="text-xs text-muted-foreground">Amount</p>
                <p className="tabular mt-1 font-bold">{native(Math.abs(m.amount), m.currency)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Currency</p>
                <p className="mt-1 font-bold">{m.currency}</p>
              </div>
              <p className="col-span-2 text-sm text-muted-foreground">{m.reasons.join(" · ")}</p>
              {m.t.notes && (
                <p className="col-span-2 break-words text-xs text-muted-foreground">{m.t.notes}</p>
              )}
            </div>
          </article>
        ))}
      </div>
      {!p.loading && grouped.size === 0 && (
        <p className="my-10 text-center text-sm text-muted-foreground">No cash movements yet.</p>
      )}
      <AddTransactionDialog
        open={add || !!edit}
        onOpenChange={(v) => {
          if (!v) {
            setAdd(false);
            setEdit(undefined);
          }
        }}
        preset={{ symbol: currency, ticker: currency, name: `${currency} Cash`, assetType: "FIAT" }}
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
            This also removes the associated trade and fee, if any.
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
    </AppShell>
  );
}
