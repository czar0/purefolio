import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { AssetSearch } from "@/components/app/AddTransaction";
import { tickerOf } from "@/components/app/asset-search-utils";
import { AssetIcon, Card, Change, SectionTitle, Sparkline } from "@/components/app/bits";
import { useMoney } from "@/hooks/use-money";
import { useQuotes } from "@/hooks/use-portfolio";
import type { AssetType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useNavigate } from "@tanstack/react-router";

const TABS = ["Overview", "Crypto", "Stocks", "Funds", "Indices"] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/markets")({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab; q?: string } => {
    const out: { tab?: Tab; q?: string } = {};
    if (typeof s["tab"] === "string" && (TABS as readonly string[]).includes(s["tab"]))
      out.tab = s["tab"] as Tab;
    if (typeof s["q"] === "string") out.q = s["q"];
    return out;
  },
  head: () => ({
    meta: [
      { title: "Markets — Purefolio" },
      { name: "description", content: "Live prices for indices, crypto, stocks and funds." },
      { property: "og:title", content: "Markets — Purefolio" },
      { property: "og:description", content: "Live prices for indices, crypto, stocks and funds." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Markets,
});

const INDICES: [string, string][] = [
  ["^GSPC", "SPX"],
  ["^DJI", "DJI"],
  ["^IXIC", "NDX"],
  ["^FTSE", "FTSE100"],
  ["^STOXX50E", "SX5E"],
  ["^GDAXI", "DAX"],
  ["^N225", "N225"],
];
const LISTS: Record<
  Exclude<Tab, "Overview" | "Indices">,
  { type: AssetType; symbols: string[] }
> = {
  Crypto: {
    type: "CRYPTO",
    symbols: [
      "BTC-USD",
      "ETH-USD",
      "SOL-USD",
      "XRP-USD",
      "BNB-USD",
      "DOGE-USD",
      "ADA-USD",
      "LINK-USD",
      "XMR-USD",
      "AVAX-USD",
    ],
  },
  Stocks: {
    type: "STOCK",
    symbols: ["AAPL", "NVDA", "MSFT", "AMZN", "META", "TSLA", "GOOGL", "AMD", "NFLX", "JPM"],
  },
  Funds: {
    type: "ETF",
    symbols: ["SPY", "QQQ", "VOO", "VTI", "IWDA.AS", "VWCE.DE", "EEM", "GLD", "ARKK", "TLT"],
  },
};

function Markets() {
  const { tab = "Overview", q } = Route.useSearch();
  const navigate = useNavigate({ from: "/markets" });
  return (
    <AppShell title="Markets">
      <div className="-mx-4 mt-3 flex gap-1 overflow-x-auto px-4 pb-1">
        {TABS.map((t) => (
          <Link
            key={t}
            to="/markets"
            search={{ tab: t }}
            className={cn(
              "shrink-0 rounded-full px-4 py-1.5 text-sm font-bold",
              t === tab ? "bg-secondary" : "text-muted-foreground",
            )}
          >
            {t}
          </Link>
        ))}
      </div>
      {q !== undefined && (
        <Card className="mt-4 p-4">
          <AssetSearch
            onPick={(a) => void navigate({ to: "/asset/$id", params: { id: a.symbol } })}
          />
        </Card>
      )}
      {(tab === "Overview" || tab === "Indices") && <IndexCards />}
      {tab === "Overview" && (
        <>
          <SectionTitle title="Most Active" />
          <QuoteList symbols={["BTC-USD", "ETH-USD", "NVDA", "TSLA", "AAPL", "SOL-USD", "SPY"]} />
        </>
      )}
      {tab !== "Overview" && tab !== "Indices" && (
        <>
          <SectionTitle title={`Top ${tab}`} />
          <QuoteList symbols={LISTS[tab].symbols} type={LISTS[tab].type} />
        </>
      )}
    </AppShell>
  );
}

function IndexCards() {
  const q = useQuotes(INDICES.map((i) => i[0]));
  const { fmt } = useMoney();
  return (
    <div className="-mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-1">
      {INDICES.map(([sym, label]) => {
        const d = q.data?.find((x) => x.symbol === sym);
        return (
          <Link key={sym} to="/asset/$id" params={{ id: sym }} className="w-32 shrink-0">
            <Card className="p-3 hover:bg-accent/50">
              <p className="text-xs font-bold">{label}</p>
              <p className="tabular text-sm">
                {d ? d.price.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "—"}
              </p>
              {d && <Change pctValue={d.changePct} />}
              <Sparkline
                data={d?.spark ?? []}
                up={(d?.changePct ?? 0) >= 0}
                className="mt-2 h-8 w-full"
              />
              <span className="sr-only">{d ? fmt(d.priceUsd, { hide: false }) : ""}</span>
            </Card>
          </Link>
        );
      })}
    </div>
  );
}

export function QuoteList({ symbols, type }: { symbols: string[]; type?: AssetType }) {
  const q = useQuotes(symbols);
  const { fmt } = useMoney();
  if (q.isLoading) return <Card className="h-80 animate-pulse" />;
  return (
    <Card className="divide-y divide-border">
      {symbols.map((s) => {
        const d = q.data?.find((x) => x.symbol === s);
        if (!d) return null;
        const t: AssetType =
          type ?? (s.endsWith("-USD") ? "CRYPTO" : s.startsWith("^") ? "INDEX" : "STOCK");
        const ticker = tickerOf(s, t);
        return (
          <Link
            key={s}
            to="/asset/$id"
            params={{ id: s }}
            className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 hover:bg-accent/50"
          >
            <AssetIcon ticker={ticker} type={t} />
            <div className="min-w-0">
              <p className="truncate font-bold">{ticker}</p>
              <p className="truncate text-xs text-muted-foreground">{d.name}</p>
            </div>
            <div className="text-right">
              <p className="tabular font-bold">{fmt(d.priceUsd, { hide: false })}</p>
              <Change pctValue={d.changePct} />
            </div>
          </Link>
        );
      })}
    </Card>
  );
}
