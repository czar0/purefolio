import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, ChevronDown, ChevronUp, Star } from "lucide-react";
import { useState } from "react";
import { AppShell } from "@/components/app/AppShell";
import { AddTransactionButton } from "@/components/app/AddTransaction";
import { tickerOf } from "@/components/app/asset-search-utils";
import { AssetAnalysis, AssetGeneralDetails } from "@/components/app/AssetDetails";
import { TransactionTimeline } from "@/components/app/TransactionTimeline";
import { AssetIcon, Change, Segmented } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { ValueChart } from "@/components/app/ValueChart";
import { RANGES, useCurrencyHistory } from "@/hooks/use-history";
import { setSettings, useSettings } from "@/hooks/use-settings";
import { CurrencySelector } from "@/components/app/CurrencySelector";
import { qty, useMoney } from "@/hooks/use-money";
import { usePortfolio, useQuotes } from "@/hooks/use-portfolio";
import { db, remove, save } from "@/lib/db";
import { computeHoldings } from "@/lib/holdings";
import { matchesAsset } from "@/lib/asset-transactions";
import { currencySymbol } from "@/lib/transaction-legs";
import { fetchAssetDetails, fetchHistory } from "@/lib/market.functions";
import type { AssetType } from "@/lib/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/asset/$id")({
  head: ({ params }) => ({
    meta: [
      { title: `${params.id} — Purefolio` },
      {
        name: "description",
        content: `Price chart, market data, news, cost and gains breakdown and transactions for ${params.id}.`,
      },
      { property: "og:title", content: `${params.id} — Purefolio` },
      {
        property: "og:description",
        content: `Your position, market data, returns and transaction history in ${params.id}.`,
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AssetPage,
});

function AssetPage() {
  const { id } = Route.useParams();
  const { range } = useSettings();
  const [tab, setTab] = useState("General");
  const [breakdown, setBreakdown] = useState(false);
  const { fmt, hideBalances } = useMoney();
  const q = useQuotes([id]);
  const quote = q.data?.[0];
  const { providers } = useSettings();
  const h = useQuery({
    queryKey: ["hist", id, range, providers],
    queryFn: () => fetchHistory({ data: { symbol: id, range, providers } }),
    staleTime: 5 * 60_000,
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[1] === id ? prev : undefined),
  });
  const p = usePortfolio();
  const fx = (c: string) => (c === "USD" ? 1 : (p.quotes.get(currencySymbol(c))?.priceUsd ?? 1));
  const holding = p.holdings.find((x) => x.symbol === id);
  const closedHolding = computeHoldings(p.countedTxs ?? [], fx).find((x) => x.symbol === id);
  const txs = (p.txs ?? []).filter((t) => matchesAsset(t, id));
  const watched = useLiveQuery(() => db.watchlist.get(id), [id]);
  const following = watched && !watched.deleted;
  const source = holding ?? txs[0] ?? watched;
  const type: AssetType =
    source?.assetType ?? (id.endsWith("-USD") ? "CRYPTO" : id.startsWith("^") ? "INDEX" : "STOCK");
  const ticker = source?.ticker ?? tickerOf(id, type);
  const name = source?.name ?? quote?.name ?? id;
  const details = useQuery({
    queryKey: ["asset-details", id, name, type],
    queryFn: () => fetchAssetDetails({ data: { symbol: id, name, assetType: type } }),
    staleTime: 120_000,
  });
  const denomination = useCurrencyHistory(range);
  const points = denomination.available
    ? (h.data ?? []).map((point) => ({ ...point, v: denomination.convert(point.t, point.v) }))
    : [];
  const first = points[0]?.v ?? 0;
  const priceUsd = p.quotes.get(id)?.priceUsd ?? quote?.priceUsd ?? holding?.priceUsd ?? 0;
  const rc = first ? ((priceUsd - first) / first) * 100 : 0;
  const realized = holding?.realizedUsd ?? closedHolding?.realizedUsd ?? 0;
  const profit = (holding?.unrealizedUsd ?? 0) + realized;
  const cost = holding?.costUsd ?? 0;
  const toggleFollow = () =>
    following
      ? remove("watchlist", [id])
      : save("watchlist", [{ id, symbol: id, ticker, name, assetType: type, updatedAt: 0 }]);
  return (
    <AppShell
      title={ticker}
      action={
        <>
          <Button variant="ghost" size="icon" asChild aria-label="Back to portfolio">
            <Link to="/portfolio">
              <ArrowLeft />
            </Link>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={following ? "Unfollow" : "Follow"}
            onClick={() => void toggleFollow()}
          >
            <Star className={cn(following && "fill-foreground")} />
          </Button>
        </>
      }
      hideSearch
    >
      <div className="mt-5 flex items-center gap-3">
        <AssetIcon ticker={ticker} type={type} size={44} />
        <div className="min-w-0">
          <p className="truncate text-lg font-bold">{name}</p>
          <p className="text-xs text-muted-foreground">{id}</p>
        </div>
      </div>
      {(txs.length > 0 || holding) && (
        <>
          <div className="mt-5 grid grid-cols-3 gap-2 border-b border-border pb-4 text-center">
            <Stat label="Owned" value={hideBalances ? "••••" : qty(holding?.quantity ?? 0)} />
            <Stat label="Market Value" value={fmt(holding?.valueUsd ?? 0)} />
            <Stat
              label={profit >= 0 ? "Total Gain" : "Total Loss"}
              value={fmt(profit, { sign: true })}
              tone={profit}
            />
          </div>
          <Button
            variant="ghost"
            className="mt-3 h-auto w-full whitespace-normal py-3 text-sm"
            onClick={() => setBreakdown(!breakdown)}
            aria-expanded={breakdown}
          >
            Cost & Gains Breakdown{breakdown ? <ChevronUp /> : <ChevronDown />}
          </Button>
          {breakdown && (
            <div className="grid grid-cols-2 gap-4 border-y border-border py-4">
              <Stat label="Remaining cost basis" value={fmt(cost)} />
              <Stat
                label="Avg. buy price (held)"
                value={holding?.quantity && cost > 0 ? fmt(cost / holding.quantity) : "—"}
              />
              <Stat
                label="Unrealized P/L"
                value={fmt(holding?.unrealizedUsd ?? 0, { sign: true })}
                tone={holding?.unrealizedUsd ?? 0}
              />
              <Stat label="Realized P/L" value={fmt(realized, { sign: true })} tone={realized} />
            </div>
          )}
        </>
      )}
      <div className="mt-5 flex border-b border-border" role="tablist">
        {["General", "Analysis", "Transactions"].map((v) => (
          <Button
            key={v}
            variant="ghost"
            role="tab"
            aria-selected={tab === v}
            onClick={() => setTab(v)}
            className={cn(
              "flex-1 rounded-none px-1 text-sm",
              tab === v ? "border-b-2 border-foreground font-bold" : "text-muted-foreground",
            )}
          >
            {v}
          </Button>
        ))}
      </div>
      {tab === "General" && (
        <section role="tabpanel" className="pt-5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="tabular min-w-0 break-words text-4xl font-extrabold">
              {quote || holding ? fmt(priceUsd, { hide: false }) : "—"}
            </p>
            <CurrencySelector />
          </div>
          {first ? (
            <Change pctValue={rc} className="mt-1 text-sm" />
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">
              {h.isLoading || denomination.loading
                ? "Loading performance…"
                : "No price history for this period"}
            </p>
          )}
          <div className="-mx-4 mt-4">
            <ValueChart points={points} format={(v) => fmt(v, { hide: false })} height={220} />
          </div>
          <Segmented
            options={RANGES}
            value={range}
            onChange={(value) => setSettings({ range: value })}
            className="mt-3 overflow-x-auto [&>button]:min-w-11"
          />
          <AssetGeneralDetails
            details={details.data}
            loading={details.isLoading}
            ticker={ticker}
            symbol={id}
            name={name}
            assetType={type}
            fmt={fmt}
          />
        </section>
      )}
      {tab === "Analysis" && (
        <section role="tabpanel">
          <AssetAnalysis
            transactions={txs}
            holding={holding}
            realizedUsd={realized}
            priceUsd={priceUsd}
            portfolioTotalUsd={p.totalUsd}
            fx={fx}
            fmt={fmt}
            hideBalances={hideBalances}
          />
        </section>
      )}
      {tab === "Transactions" && (
        <section role="tabpanel">
          <TransactionTimeline
            transactions={txs}
            validationTransactions={p.txs ?? []}
            priceUsd={priceUsd}
            fx={fx}
            preset={{ symbol: id, ticker, name, assetType: type }}
          />
        </section>
      )}
      <AddTransactionButton preset={{ symbol: id, ticker, name, assetType: type }} />
    </AppShell>
  );
}
function Stat({ label, value, tone }: { label: string; value: string; tone?: number }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={cn(
          "tabular mt-1 break-words text-sm font-bold",
          tone !== undefined && (tone >= 0 ? "text-gain" : "text-loss"),
        )}
      >
        {value}
      </p>
    </div>
  );
}
