import { useQuery } from "@tanstack/react-query";
import { useLiveQuery } from "dexie-react-hooks";
import { Plus, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { isWalletDividend } from "@/lib/asset-transactions";
import { db, ensureDefaultPortfolio, save, uid } from "@/lib/db";
import { searchMarket } from "@/lib/market.functions";
import type { AssetType, Transaction, Way } from "@/lib/types";
import { CURRENCIES, WAY_LABELS, WAYS } from "@/lib/portfolio-tools";
import { useSettings } from "@/hooks/use-settings";
import { AssetIcon } from "./bits";
import { cn } from "@/lib/utils";
import {
  directionFor,
  ENDPOINT_LABELS,
  FROM_OPTIONS,
  TO_OPTIONS,
  WAY_SOLID,
  WAY_TAG,
} from "./way-tag";

const norm = (v?: string) => (v ? v.toUpperCase().replace(/[\s/-]+/g, "_") : "");

export interface PickedAsset {
  symbol: string;
  ticker: string;
  name: string;
  assetType: AssetType;
}
export function typeFromYahoo(t: string): AssetType {
  if (t === "CRYPTOCURRENCY") return "CRYPTO";
  if (t === "ETF" || t === "MUTUALFUND") return "ETF";
  if (t === "INDEX") return "INDEX";
  return "STOCK";
}
export function tickerOf(symbol: string, type: AssetType) {
  return type === "CRYPTO" ? symbol.replace(/-[A-Z]+$/, "") : symbol.replace(/^\^/, "");
}

export function AssetSearch({ onPick }: { onPick: (a: PickedAsset) => void }) {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const recent = useLiveQuery(async () => {
    const txs = (await db.transactions.toArray())
      .filter((t) => !t.deleted && t.assetType !== "FIAT")
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const watched = (await db.watchlist.toArray()).filter((t) => !t.deleted);
    return [...new Map([...txs, ...watched].map((t) => [t.symbol, t])).values()].slice(0, 8);
  }, []);
  const res = useQuery({
    queryKey: ["search", debounced],
    queryFn: () => searchMarket({ data: { q: debounced } }),
    enabled: debounced.length > 0,
  });
  const assets: PickedAsset[] = debounced
    ? (res.data?.hits ?? []).map((h) => {
        const assetType = typeFromYahoo(h.type);
        return { symbol: h.symbol, ticker: tickerOf(h.symbol, assetType), name: h.name, assetType };
      })
    : (recent ?? []);
  return (
    <div>
      <Input
        autoFocus
        placeholder="Search BTC, Apple, VWCE…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search assets"
      />
      {!debounced && assets.length > 0 && (
        <p className="mt-4 text-xs font-semibold uppercase text-muted-foreground">Your assets</p>
      )}
      <div className="mt-2 max-h-72 space-y-1 overflow-y-auto">
        {res.isFetching && <p className="p-2 text-sm text-muted-foreground">Searching…</p>}
        {assets.map((a) => (
          <Button
            key={a.symbol}
            variant="ghost"
            onClick={() => onPick(a)}
            className="grid h-auto w-full grid-cols-[auto_minmax(0,1fr)_auto] gap-3 p-3 text-left"
          >
            <AssetIcon ticker={a.ticker} type={a.assetType} size={32} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold">{a.ticker}</span>
              <span className="block truncate text-xs text-muted-foreground">{a.name}</span>
            </span>
            <span className="text-[10px] text-muted-foreground">{a.assetType}</span>
          </Button>
        ))}
        {debounced && !res.isFetching && assets.length === 0 && (
          <p className="p-2 text-sm text-muted-foreground">
            {res.isError ? "Search unavailable. Try again shortly." : "No matches."}
          </p>
        )}
      </div>
    </div>
  );
}

export function AddTransactionButton({ preset }: { preset?: PickedAsset }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        aria-label="Add transaction"
        size="icon"
        onClick={() => setOpen(true)}
        className="fixed bottom-20 right-[max(1rem,calc(50%-21rem))] z-30 h-14 w-14 rounded-full bg-foreground text-background shadow-lg min-[900px]:right-[max(1rem,calc(50%-25rem))]"
      >
        <Plus />
      </Button>
      <AddTransactionDialog open={open} onOpenChange={setOpen} {...(preset ? { preset } : {})} />
    </>
  );
}

function localDate(iso: string) {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
const inputClass = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
export function AddTransactionDialog({
  open,
  onOpenChange,
  preset,
  edit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  preset?: PickedAsset;
  edit?: Transaction;
}) {
  const { portfolioId, currency } = useSettings();
  const portfolios = useLiveQuery(
    async () => (await db.portfolios.toArray()).filter((p) => !p.deleted),
    [],
  );
  const [asset, setAsset] = useState<PickedAsset | null>(preset ?? null);
  const [way, setWay] = useState<Way>("BUY");
  const [amount, setAmount] = useState("");
  const [total, setTotal] = useState("");
  const [cur, setCur] = useState<string>(currency);
  const [fee, setFee] = useState("");
  const [feeCur, setFeeCur] = useState<string>(currency);
  const [date, setDate] = useState("");
  const [target, setTarget] = useState("");
  const [exchange, setExchange] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [toWallet, setToWallet] = useState(false);
  const [from, setFrom] = useState("EXCHANGE");
  const [to, setTo] = useState("MY_WALLET");
  useEffect(() => {
    if (!open) return;
    setAsset(edit ?? preset ?? null);
    setWay(edit?.way ?? (preset?.assetType === "FIAT" ? "DEPOSIT" : "BUY"));
    setAmount(edit ? String(edit.amount) : "");
    setTotal(edit?.quoteAmount !== undefined ? String(edit.quoteAmount) : "");
    setFee(edit?.feeAmount !== undefined ? String(edit.feeAmount) : "");
    setCur(edit?.quoteCurrency ?? currency);
    setFeeCur(edit?.feeCurrency ?? currency);
    setDate(localDate(edit?.date ?? new Date().toISOString()));
    setTarget(edit?.portfolioId ?? (portfolioId === "all" ? "" : portfolioId));
    setExchange(edit?.exchange ?? "");
    setNotes(edit?.notes ?? "");
    setToWallet(edit ? isWalletDividend(edit) : false);
    const dir = edit?.transferDirection ?? "IN";
    const f = norm(edit?.transferFrom),
      tt = norm(edit?.transferTo);
    setFrom(FROM_OPTIONS.includes(f) ? f : dir === "IN" ? "OTHER_WALLET" : "EXCHANGE");
    setTo(
      TO_OPTIONS.includes(tt)
        ? tt
        : dir === "OUT"
          ? "OTHER_WALLET"
          : dir === "INTERNAL"
            ? "MY_WALLET"
            : "EXCHANGE",
    );
  }, [open, edit, preset?.symbol, portfolioId, currency]);
  const walletDividend = (way === "DIVIDEND" || way === "AUTO_DIVIDEND") && toWallet;
  const dividend = (way === "DIVIDEND" || way === "AUTO_DIVIDEND") && !toWallet;
  const fiat = asset?.assetType === "FIAT";
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const a = dividend ? 0 : Number(amount),
      t = Number(total),
      f = Number(fee);
    if (
      !asset ||
      (!dividend && (!Number.isFinite(a) || a <= 0)) ||
      (dividend && !(t > 0)) ||
      !Number.isFinite(t) ||
      t < 0 ||
      !Number.isFinite(f) ||
      f < 0 ||
      !Number.isFinite(Date.parse(date))
    ) {
      toast.error("Enter valid positive amounts and a date");
      return;
    }
    setSaving(true);
    try {
      const pid = target || portfolios?.[0]?.id || (await ensureDefaultPortfolio());
      const row: Transaction = {
        ...(edit ?? {}),
        id: edit?.id ?? uid(),
        updatedAt: 0,
        portfolioId: pid,
        date: new Date(date).toISOString(),
        way,
        ...asset,
        amount: a,
      };
      delete row.quoteAmount;
      delete row.quoteCurrency;
      delete row.feeAmount;
      delete row.feeCurrency;
      delete row.exchange;
      delete row.notes;
      delete row.transferDirection;
      if (
        !(way === "TRANSFER" || way === "DIVIDEND" || way === "AUTO_DIVIDEND") ||
        (!walletDividend && isWalletDividend(row))
      ) {
        delete row.transferTo;
        delete row.transferFrom;
      }
      if (walletDividend) row.transferTo = "MY_WALLET";
      if (total !== "" && !fiat && way !== "AUTO_SPLIT") {
        row.quoteAmount = t;
        row.quoteCurrency = cur;
      }
      if (f > 0) {
        row.feeAmount = f;
        row.feeCurrency = feeCur;
      }
      if (exchange.trim()) row.exchange = exchange.trim();
      if (notes.trim()) row.notes = notes.trim();
      if (way === "TRANSFER") {
        row.transferDirection = directionFor(from, to);
        row.transferFrom = from;
        row.transferTo = to;
      }
      await save("transactions", [row]);
      toast.success(edit ? "Transaction updated" : "Transaction saved");
      onOpenChange(false);
    } catch {
      toast.error("Transaction could not be saved");
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>
            {edit ? "Edit transaction" : asset ? `${asset.ticker} transaction` : "Choose an asset"}
          </DialogTitle>
        </DialogHeader>
        {!asset ? (
          <AssetSearch onPick={setAsset} />
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="flex items-center gap-3 border-b border-border pb-3">
              <AssetIcon ticker={asset.ticker} type={asset.assetType} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{asset.name}</p>
                <p className="text-xs text-muted-foreground">{asset.symbol}</p>
              </div>
              {!preset && !edit && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Change asset"
                  onClick={() => setAsset(null)}
                >
                  <Search />
                </Button>
              )}
            </div>
            {(() => {
              const main: Way[] = fiat
                ? ["DEPOSIT", "WITHDRAW", "TRANSFER"]
                : ["BUY", "SELL", "TRANSFER"];
              const more = fiat ? [] : WAYS.filter((w) => !main.includes(w));
              return (
                <div className="space-y-2">
                  <div
                    role="radiogroup"
                    aria-label="Transaction type"
                    className="grid grid-cols-3 gap-2"
                  >
                    {main.map((w) => (
                      <button
                        key={w}
                        type="button"
                        role="radio"
                        aria-checked={way === w}
                        onClick={() => setWay(w)}
                        className={cn(
                          "h-10 rounded-md border text-sm font-bold transition-colors",
                          way === w ? WAY_TAG[w] : "border-border text-muted-foreground",
                        )}
                      >
                        {WAY_LABELS[w]}
                      </button>
                    ))}
                  </div>
                  {more.length > 0 && (
                    <div
                      role="radiogroup"
                      aria-label="Other transaction types"
                      className="flex flex-wrap gap-1.5"
                    >
                      {more.map((w) => (
                        <button
                          key={w}
                          type="button"
                          role="radio"
                          aria-checked={way === w}
                          onClick={() => setWay(w)}
                          className={cn(
                            "rounded border px-2 py-1 text-xs font-semibold",
                            way === w ? WAY_TAG[w] : "border-border text-muted-foreground",
                          )}
                        >
                          {WAY_LABELS[w]}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
            {way === "TRANSFER" && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="tx-from">Sent/Received From</Label>
                  <select
                    id="tx-from"
                    className={inputClass}
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  >
                    {FROM_OPTIONS.map((o) => (
                      <option key={o} value={o}>
                        {ENDPOINT_LABELS[o]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="tx-to">Sent To</Label>
                  <select
                    id="tx-to"
                    className={inputClass}
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                  >
                    {TO_OPTIONS.map((o) => (
                      <option key={o} value={o}>
                        {ENDPOINT_LABELS[o]}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="col-span-2 text-xs text-muted-foreground">
                  {directionFor(from, to) === "INTERNAL"
                    ? "Moved between your own accounts — your balance stays the same."
                    : directionFor(from, to) === "IN"
                      ? "Adds to your balance. Airdrop, Mining, Fork and Dividends have zero cost basis."
                      : "Removes from your balance."}
                </p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              {(way === "DIVIDEND" || way === "AUTO_DIVIDEND") && (
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="tx-wallet">Received in My Wallet (adds quantity)</Label>
                  <Switch id="tx-wallet" checked={toWallet} onCheckedChange={setToWallet} />
                </div>
              )}
              {!dividend && (
                <div>
                  <Label htmlFor="tx-amount">
                    {way === "AUTO_SPLIT"
                      ? "Split multiplier"
                      : fiat
                        ? "Amount"
                        : way === "BUY"
                          ? "Amount Bought"
                          : way === "SELL"
                            ? "Amount Sold"
                            : way === "TRANSFER"
                              ? `Amount Transferred (in ${asset.ticker})`
                              : "Quantity"}
                  </Label>
                  <Input
                    id="tx-amount"
                    required
                    type="number"
                    min="0.000000000001"
                    step="any"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder={way === "AUTO_SPLIT" ? "2 for a 2:1 split" : "0.00"}
                  />
                </div>
              )}
              {!fiat && way !== "AUTO_SPLIT" && (
                <div>
                  <Label htmlFor="tx-total">
                    {dividend
                      ? "Dividend amount"
                      : way === "SELL"
                        ? "Total received"
                        : way === "BUY"
                          ? "Total paid"
                          : "Value at the time (optional)"}
                  </Label>
                  <Input
                    id="tx-total"
                    type="number"
                    min="0"
                    step="any"
                    required={(dividend && !walletDividend) || way === "BUY" || way === "SELL"}
                    value={total}
                    onChange={(e) => setTotal(e.target.value)}
                    placeholder="0.00"
                  />
                </div>
              )}
              {!fiat && way !== "AUTO_SPLIT" && (
                <div>
                  <Label htmlFor="tx-currency">Payment currency</Label>
                  <select
                    id="tx-currency"
                    value={cur}
                    onChange={(e) => setCur(e.target.value)}
                    className={inputClass}
                  >
                    {[...new Set([...CURRENCIES, cur, feeCur])].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <Label htmlFor="tx-fee">Exchange/Transaction Fee</Label>
                <Input
                  id="tx-fee"
                  type="number"
                  min="0"
                  step="any"
                  value={fee}
                  onChange={(e) => setFee(e.target.value)}
                  placeholder="0"
                />
              </div>
              <div>
                <Label htmlFor="tx-fee-cur">Fee currency</Label>
                <select
                  id="tx-fee-cur"
                  value={feeCur}
                  onChange={(e) => setFeeCur(e.target.value)}
                  className={inputClass}
                >
                  {[...new Set([...CURRENCIES, cur, feeCur])].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <Label htmlFor="tx-date">Date and time</Label>
                <Input
                  id="tx-date"
                  required
                  type="datetime-local"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
            </div>
            {portfolios && portfolios.length > 1 && (
              <div>
                <Label htmlFor="tx-pf">Portfolio</Label>
                <select
                  id="tx-pf"
                  value={target || portfolios[0]?.id}
                  onChange={(e) => setTarget(e.target.value)}
                  className={inputClass}
                >
                  {portfolios.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <Label htmlFor="tx-exchange">Exchange / broker</Label>
              <Input
                id="tx-exchange"
                value={exchange}
                onChange={(e) => setExchange(e.target.value)}
                placeholder="Optional"
              />
            </div>
            <div>
              <Label htmlFor="tx-notes">Notes</Label>
              <Input
                id="tx-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional"
              />
            </div>
            <Button
              className={cn("h-11 w-full font-bold", WAY_SOLID[way])}
              type="submit"
              disabled={saving}
            >
              {saving ? "Saving…" : edit ? "Save changes" : "Add Transaction"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
