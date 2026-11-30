import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, EyeOff, Eye } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { AssetIcon, Card, Change, Empty, SectionTitle } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { fetchHistory, searchMarket } from "@/lib/market.functions";
import { SAMPLE_EVENTS } from "@/lib/events";
import { useMoney } from "@/hooks/use-money";
import { usePortfolio, useQuotes } from "@/hooks/use-portfolio";
import { setSettings, useSettings } from "@/hooks/use-settings";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Purefolio — portfolio tracker" },
      {
        name: "description",
        content: "Daily movers, your portfolio and market news in one place.",
      },
      { property: "og:title", content: "Purefolio — portfolio tracker" },
      {
        property: "og:description",
        content: "Daily movers, your portfolio and market news in one place.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Home,
});

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function Home() {
  const p = usePortfolio();
  const { fmt } = useMoney();
  const settings = useSettings();
  const [dir, setDir] = useState<"up" | "down">("up");
  const movers = useMemo(() => {
    const list = p.holdings.filter((h) => h.quote && h.assetType !== "FIAT");
    list.sort((a, b) => (dir === "up" ? b.changePct - a.changePct : a.changePct - b.changePct));
    return list.slice(0, 5);
  }, [p.holdings, dir]);
  const maxMove = Math.max(...movers.map((m) => Math.abs(m.changePct)), 0.01);

  return (
    <AppShell title="Home">
      <p className="mt-5 text-lg font-extrabold">{greeting()}!</p>

      {p.txs && p.txs.length === 0 && (
        <div className="mt-4">
          <Empty
            title="Start your portfolio"
            body="Everything stays on this device. Add a transaction or import transactions from an Excel or CSV export."
            action={
              <div className="flex justify-center gap-2">
                <Button asChild>
                  <Link to="/portfolio">Add assets</Link>
                </Button>
                <Button asChild variant="secondary">
                  <Link to="/import">Import portfolio</Link>
                </Button>
              </div>
            }
          />
        </div>
      )}

      {movers.length > 0 && (
        <>
          <SectionTitle
            eyebrow="Stay on top"
            title="Your Daily Movers"
            right={
              <div className="flex rounded-full bg-card p-1">
                {(["up", "down"] as const).map((d) => (
                  <button
                    key={d}
                    aria-label={d === "up" ? "Top gainers" : "Top losers"}
                    onClick={() => setDir(d)}
                    className={cn(
                      "rounded-full p-1.5",
                      dir === d ? "bg-secondary" : "text-muted-foreground",
                    )}
                  >
                    {d === "up" ? (
                      <ArrowUpRight className="h-4 w-4" />
                    ) : (
                      <ArrowDownRight className="h-4 w-4" />
                    )}
                  </button>
                ))}
              </div>
            }
          />
          <Card className="flex h-56 items-end justify-around gap-2 p-4">
            {movers.map((m) => (
              <Link
                key={m.symbol}
                to="/asset/$id"
                params={{ id: m.symbol }}
                className="flex h-full flex-1 flex-col items-center justify-end gap-2"
              >
                <span
                  className={cn(
                    "tabular text-xs font-bold",
                    m.changePct >= 0 ? "text-gain" : "text-loss",
                  )}
                >
                  {m.changePct > 0 ? "+" : ""}
                  {m.changePct.toFixed(2)}%
                </span>
                <span
                  className={cn(
                    "w-full max-w-10 rounded-t-md",
                    m.changePct >= 0 ? "bg-gain" : "bg-loss",
                  )}
                  style={{
                    height: `${Math.max((Math.abs(m.changePct) / maxMove) * 100, 4)}%`,
                    maxHeight: "60%",
                  }}
                />
                <AssetIcon ticker={m.ticker} type={m.assetType} size={28} />
                <span className="text-[11px] font-bold">{m.ticker}</span>
              </Link>
            ))}
          </Card>
        </>
      )}

      {p.txs && p.txs.length > 0 && (
        <>
          <SectionTitle
            eyebrow="Growing wealth"
            title={
              <span className="inline-flex items-center gap-2">
                Your Portfolio
                <button
                  aria-label={settings.hideBalances ? "Show balances" : "Hide balances"}
                  onClick={() => setSettings({ hideBalances: !settings.hideBalances })}
                  className="text-muted-foreground"
                >
                  {settings.hideBalances ? (
                    <Eye className="h-4 w-4" />
                  ) : (
                    <EyeOff className="h-4 w-4" />
                  )}
                </button>
              </span>
            }
          />
          <Link to="/portfolio">
            <Card className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 hover:bg-accent/50">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  {settings.portfolioId === "all" ? "All portfolios" : "Portfolio"}
                </p>
                <p className="tabular text-lg font-extrabold">{fmt(p.totalUsd)}</p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-semibold text-muted-foreground">1D</p>
                <Change value={fmt(p.dayChangeUsd, { sign: true })} pctValue={p.dayChangePct} />
              </div>
            </Card>
          </Link>
        </>
      )}

      <SectionTitle eyebrow="Looking back" title="Price Highlights" />
      <div className="grid grid-cols-2 gap-3">
        <Highlight symbol="BTC-USD" ticker="BTC" name="Bitcoin" />
        <Highlight symbol="ETH-USD" ticker="ETH" name="Ethereum" />
      </div>

      <SectionTitle
        eyebrow="Mark your calendar"
        title="Upcoming Events"
        right={
          <span className="text-[10px] font-semibold uppercase text-muted-foreground">Sample</span>
        }
      />
      <Card className="divide-y divide-border">
        {SAMPLE_EVENTS.map((e, i) => {
          const d = new Date();
          d.setMonth(d.getMonth() + 1, e.day);
          return (
            <div
              key={i}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 p-4"
            >
              <div className="w-12 text-center">
                <p className="text-lg font-extrabold leading-none">{e.day}</p>
                <p className="text-[10px] font-semibold uppercase text-muted-foreground">
                  {d.toLocaleString("en", { month: "short" })}
                </p>
              </div>
              <div className="min-w-0">
                <p className="truncate font-bold">{e.symbol}</p>
                <p className="truncate text-xs text-muted-foreground">{e.name}</p>
              </div>
              <div className="text-right">
                <span className="rounded border border-gain/50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-gain">
                  Economic
                </span>
                <p className="mt-1 text-xs text-muted-foreground">{e.title}</p>
              </div>
            </div>
          );
        })}
      </Card>

      <News />
    </AppShell>
  );
}

function Highlight({ symbol, ticker, name }: { symbol: string; ticker: string; name: string }) {
  const { providers } = useSettings();
  const h = useQuery({
    queryKey: ["hist", symbol, "1M", providers],
    queryFn: () => fetchHistory({ data: { symbol, range: "1M", providers } }),
  });
  const q = useQuotes([symbol]);
  const { fmt } = useMoney();
  const first = h.data?.[0]?.v;
  const price = q.data?.[0]?.priceUsd;
  const change = first && price ? ((price - first) / first) * 100 : null;
  return (
    <Link to="/asset/$id" params={{ id: symbol }}>
      <Card className="p-4 hover:bg-accent/50">
        <div className="flex items-center gap-2">
          <AssetIcon ticker={ticker} type="CRYPTO" size={32} />
          <div className="min-w-0">
            <p className="font-bold leading-tight">{ticker}</p>
            <p className="truncate text-xs text-muted-foreground">{name}</p>
          </div>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">In the last month</p>
        {change !== null ? (
          <>
            <p
              className={cn(
                "tabular mt-1 rounded-md py-1 text-center text-sm font-bold",
                change >= 0 ? "bg-gain-soft text-gain" : "bg-loss-soft text-loss",
              )}
            >
              {change > 0 ? "+" : ""}
              {change.toFixed(2)}%
            </p>
            <p className="tabular mt-2 text-sm font-bold">{fmt(price ?? 0, { hide: false })}</p>
          </>
        ) : (
          <div className="mt-1 h-14 animate-pulse rounded-md bg-muted" />
        )}
      </Card>
    </Link>
  );
}

function News() {
  const q = useQuery({
    queryKey: ["news"],
    queryFn: () => searchMarket({ data: { q: "stock market crypto" } }),
    staleTime: 300_000,
  });
  if (!q.data?.news.length) return null;
  return (
    <>
      <SectionTitle eyebrow="Must reads" title="News & Analysis" />
      <Card className="divide-y divide-border">
        {q.data.news.map((n) => (
          <a
            key={n.link}
            href={n.link}
            target="_blank"
            rel="noreferrer"
            className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 p-4 hover:bg-accent/50"
          >
            {n.thumb ? (
              <img
                src={n.thumb}
                alt=""
                loading="lazy"
                width={56}
                height={56}
                className="h-14 w-14 rounded-lg object-cover"
              />
            ) : (
              <span className="h-14 w-14 rounded-lg bg-muted" />
            )}
            <span className="min-w-0">
              <span className="line-clamp-2 text-sm font-bold">{n.title}</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {n.publisher} · {new Date(n.time).toLocaleDateString()}
              </span>
            </span>
          </a>
        ))}
      </Card>
    </>
  );
}
