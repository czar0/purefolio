import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Banknote, BriefcaseBusiness, Filter, Search } from "lucide-react";
import { CurrencySelector } from "@/components/app/CurrencySelector";
import { AppShell } from "@/components/app/AppShell";
import { AddPortfolioEntry } from "@/components/app/AddPortfolioEntry";
import { PortfolioManagement } from "@/components/app/PortfolioManagement";
import { AssetSearch } from "@/components/app/AddTransaction";
import { Change, Segmented } from "@/components/app/bits";
import { HoldingsList } from "@/components/app/HoldingsList";
import { ValueChart } from "@/components/app/ValueChart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { RANGES, usePortfolioHistory, useCurrencyHistory } from "@/hooks/use-history";
import { useMoney } from "@/hooks/use-money";
import { usePortfolio } from "@/hooks/use-portfolio";
import { setSettings, useSettings } from "@/hooks/use-settings";
import { db } from "@/lib/db";
import { computeHoldings, quantityAt } from "@/lib/holdings";
import { currencySymbol } from "@/lib/transaction-legs";
import { periodChange } from "@/lib/period-performance";
import {
  availableCash,
  HOLDING_SORTS,
  sortHoldings,
  type HoldingSort,
} from "@/lib/portfolio-tools";

export const Route = createFileRoute("/portfolio")({
  head: () => ({
    meta: [
      { title: "Portfolio — Purefolio" },
      {
        name: "description",
        content: "Manage portfolios, holdings, returns, transactions and available cash.",
      },
      { property: "og:title", content: "Portfolio — Purefolio" },
      {
        property: "og:description",
        content: "Your investments, performance and cash in one private portfolio.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PortfolioPage,
});

function PortfolioPage() {
  const p = usePortfolio();
  const { fmt, hideBalances } = useMoney();
  const { portfolioId, range, includeCashInTotal } = useSettings();
  const navigate = useNavigate();
  const portfolios = useLiveQuery(
    async () => (await db.portfolios.toArray()).filter((pf) => !pf.deleted),
    [],
  );
  const pf = portfolios?.find((row) => row.id === portfolioId);
  const [sort, setSort] = useState<HoldingSort>("Highest Holdings");
  const [management, setManagement] = useState(false);
  const [search, setSearch] = useState(false);
  const [filters, setFilters] = useState(false);
  const [query, setQuery] = useState("");
  const [assetType, setAssetType] = useState("all");
  const [closed, setClosed] = useState(false);
  const [performance, setPerformance] = useState("period");
  const fx = (c: string) => (c === "USD" ? 1 : (p.quotes.get(currencySymbol(c))?.priceUsd ?? 0));
  const cash = availableCash(p.txs ?? []);
  const includedCashRows = includeCashInTotal ? (p.txs ?? []) : [];
  const includedCash = availableCash(includedCashRows);
  const missingCashRates = [...includedCash.keys()].some((c) => fx(c) === 0);
  const cashValue = [...cash].reduce((s, [c, v]) => s + v * fx(c), 0);
  const includedValue = [...includedCash].reduce((s, [c, v]) => s + v * fx(c), 0);
  const assets = p.holdings.filter((h) => h.assetType !== "FIAT");
  const hist = usePortfolioHistory(assets, p.countedTxs, range);
  const denomination = useCurrencyHistory(range);
  const history = denomination.available
    ? hist.points.map((point) => ({
        ...point,
        v: denomination.convert(
          point.t,
          point.v +
            [
              ...availableCash(includedCashRows.filter((t) => Date.parse(t.date) <= point.t)),
            ].reduce((s, [c, v]) => s + v * fx(c), 0),
        ),
      }))
    : [];
  const total = assets.reduce((s, h) => s + h.valueUsd, 0) + includedValue;
  const first = history[0]?.v ?? 0;
  const allHoldings = computeHoldings(p.countedTxs ?? [], fx);
  const realized = allHoldings
    .filter((h) => h.assetType !== "FIAT")
    .reduce((s, h) => s + h.realizedUsd, 0);
  const totalProfit = assets.reduce((s, h) => s + h.unrealizedUsd, 0) + realized;
  const totalCost = assets.reduce((s, h) => s + h.costUsd, 0);
  const rangeChange = total - first;
  const rangePct = first ? (rangeChange / Math.abs(first)) * 100 : 0;
  const periodChanges = useMemo(
    () =>
      new Map(
        assets.map((holding) => {
          const start = hist.series.find((series) => series.symbol === holding.symbol)?.points[0];
          const startingValue =
            start && denomination.available
              ? denomination.convert(
                  start.t,
                  start.v * quantityAt(p.countedTxs ?? [], holding.symbol, start.t),
                )
              : undefined;
          return [holding.symbol, periodChange(holding.valueUsd, startingValue)] as const;
        }),
      ),
    [assets, hist.series, denomination, p.countedTxs],
  );
  const sorted = useMemo(() => {
    const extra = closed
      ? allHoldings
          .filter((h) => h.quantity <= 1e-10 && h.assetType !== "FIAT")
          .map((h) => ({
            ...h,
            priceUsd: p.quotes.get(h.symbol)?.priceUsd ?? 0,
            valueUsd: 0,
            changePct: 0,
            dayChangeUsd: 0,
            unrealizedUsd: 0,
          }))
      : [];
    const rows = [...assets, ...extra].filter(
      (h) =>
        (assetType === "all" || h.assetType === assetType) &&
        `${h.name} ${h.ticker}`.toLowerCase().includes(query.toLowerCase()),
    );
    const sortedRows = sortHoldings(rows, sort);
    if (performance === "period" && (sort.includes("Gainer") || sort.includes("Loser"))) {
      const metric = (symbol: string) =>
        sort.includes("Relative")
          ? (periodChanges.get(symbol)?.pct ?? 0)
          : (periodChanges.get(symbol)?.usd ?? 0);
      sortedRows.sort((a, b) =>
        sort.includes("Gainer")
          ? metric(b.symbol) - metric(a.symbol)
          : metric(a.symbol) - metric(b.symbol),
      );
    }
    return sortedRows;
  }, [allHoldings, assets, closed, assetType, query, sort, p.quotes, performance, periodChanges]);
  return (
    <AppShell
      title={pf?.name ?? "Portfolios"}
      action={
        <>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Portfolio management"
            title="Portfolio management"
            onClick={() => setManagement(true)}
          >
            <BriefcaseBusiness />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Search portfolio assets"
            title="Search assets"
            onClick={() => setSearch(true)}
          >
            <Search />
          </Button>
        </>
      }
      hideSearch
    >
      <section className="pt-6">
        <p className="text-xs font-semibold uppercase text-muted-foreground">Portfolio value</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <p className="tabular min-w-0 break-words text-4xl font-extrabold sm:text-5xl">
            {missingCashRates ? "—" : fmt(total)}
          </p>
          <CurrencySelector />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          {performance === "total" ? (
            <Change
              value={fmt(totalProfit, { sign: true })}
              pctValue={hideBalances ? 0 : totalCost ? (totalProfit / totalCost) * 100 : 0}
              className="text-sm"
              hidePercent={hideBalances}
            />
          ) : first !== 0 ? (
            <Change
              value={fmt(rangeChange, { sign: true })}
              pctValue={rangePct}
              hidePercent={hideBalances}
              className="text-sm"
            />
          ) : (
            <span className="text-xs text-muted-foreground">
              {hist.loading || denomination.loading
                ? "Loading performance…"
                : history.length > 0
                  ? "No starting balance for this period"
                  : "No price history for this period"}
            </span>
          )}
          <select
            aria-label="Performance metric"
            className="border-0 bg-background text-xs text-muted-foreground"
            value={performance}
            onChange={(e) => setPerformance(e.target.value)}
          >
            <option value="period">{range} value change</option>
            <option value="total">Total gain / loss</option>
          </select>
        </div>
      </section>
      <div className="-mx-4 mt-4">
        <ValueChart points={history} format={(v) => fmt(v)} height={220} />
      </div>
      <Segmented
        options={RANGES}
        value={range}
        onChange={(value) => setSettings({ range: value })}
        className="mt-3"
      />
      <div className="mb-3 mt-6 flex items-center justify-between gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Filter holdings"
          title="Filter holdings"
          onClick={() => setFilters(true)}
        >
          <Filter />
        </Button>
        <p className="flex-1 text-xs text-muted-foreground">{sorted.length} assets</p>
        <select
          aria-label="Sort holdings"
          value={sort}
          onChange={(e) => setSort(e.target.value as HoldingSort)}
          className="h-9 max-w-[65%] rounded-md border border-border bg-card px-2 text-xs font-semibold"
        >
          {HOLDING_SORTS.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {p.loading && assets.length === 0 ? (
        <div className="h-32 animate-pulse rounded-lg bg-muted" />
      ) : sorted.length > 0 ? (
        <HoldingsList holdings={sorted} {...(performance === "period" ? { periodChanges } : {})} />
      ) : (
        <div className="border-y border-border py-8 text-center">
          <p className="font-semibold">
            {p.txs?.length ? "No matching holdings" : "No holdings yet"}
          </p>
          {!p.txs?.length && (
            <Button asChild variant="outline" className="mt-4">
              <Link to="/import">Import portfolio</Link>
            </Button>
          )}
        </div>
      )}
      <Button
        variant="secondary"
        asChild
        className="mt-6 grid h-auto w-full grid-cols-2 gap-3 whitespace-normal py-4 pr-20"
      >
        <Link to="/cash">
          <span className="flex min-w-0 items-center gap-2">
            <Banknote />
            <span>Available Cash</span>
          </span>
          <span className="tabular min-w-0 break-words text-right">
            {[...cash.keys()].some((c) => fx(c) === 0) ? "—" : fmt(cashValue)}
          </span>
        </Link>
      </Button>
      <PortfolioManagement open={management} onOpenChange={setManagement} />
      <Dialog open={search} onOpenChange={setSearch}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Search assets</DialogTitle>
          </DialogHeader>
          <AssetSearch
            onPick={(a) => {
              setSearch(false);
              void navigate({ to: "/asset/$id", params: { id: a.symbol } });
            }}
          />
        </DialogContent>
      </Dialog>
      <Dialog open={filters} onOpenChange={setFilters}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-sm" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Filter holdings</DialogTitle>
          </DialogHeader>
          <Input
            aria-label="Filter by name or ticker"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name or ticker"
          />
          <select
            aria-label="Asset type"
            value={assetType}
            onChange={(e) => setAssetType(e.target.value)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="all">All asset types</option>
            {["CRYPTO", "STOCK", "ETF", "INDEX", "OTHER"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <label className="flex items-center justify-between gap-2 text-sm">
            Show closed positions
            <Switch checked={closed} onCheckedChange={setClosed} />
          </label>
          <div className="flex justify-between">
            <Button
              variant="ghost"
              onClick={() => {
                setQuery("");
                setAssetType("all");
                setClosed(false);
              }}
            >
              Reset
            </Button>
            <Button onClick={() => setFilters(false)}>Done</Button>
          </div>
        </DialogContent>
      </Dialog>
      <AddPortfolioEntry />
    </AppShell>
  );
}
