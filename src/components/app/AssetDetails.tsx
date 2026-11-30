import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchAnalystRating } from "@/lib/market.functions";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AssetDetails } from "@/lib/types";
import type { Transaction } from "@/lib/types";
import type { ValuedHolding } from "@/hooks/use-portfolio";
import { qty } from "@/hooks/use-money";
import { transactionAverages } from "@/lib/portfolio-tools";
import { cn } from "@/lib/utils";
import { Card, Change, SectionTitle } from "./bits";

export type MoneyFormatter = (
  usd: number,
  opts?: { hide?: boolean; sign?: boolean; compact?: boolean },
) => string;

function compact(value: number) {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(
    value,
  );
}

function DetailStat({ label, value, tone }: { label: string; value: string; tone?: number }) {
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

export function AssetGeneralDetails({
  details,
  loading,
  ticker,
  symbol,
  name,
  assetType,
  fmt,
}: {
  details: AssetDetails | undefined;
  loading: boolean;
  ticker: string;
  symbol: string;
  name: string;
  assetType: string;
  fmt: MoneyFormatter;
}) {
  const [allNews, setAllNews] = useState(false);
  const [readMore, setReadMore] = useState(false);
  const market = details?.market;
  const news = details?.news ?? [];
  const profile = details?.profile;
  const ratingQuery = useQuery({
    queryKey: ["analyst-rating", "html-v2", symbol, name],
    queryFn: () => fetchAnalystRating({ data: { symbol, name } }),
    enabled: assetType === "CRYPTO",
    staleTime: 30 * 60_000,
  });
  const rating = ratingQuery.data?.rating;
  return (
    <>
      <SectionTitle
        title="Market Data"
        right={
          market?.rank ? <span className="text-xl font-extrabold">#{market.rank}</span> : undefined
        }
      />
      {loading && !details ? (
        <div className="h-36 animate-pulse rounded-lg bg-muted" />
      ) : (
        <div className="grid grid-cols-2 gap-x-5 gap-y-4 border-b border-border pb-6">
          <div className="col-span-2">
            <p className="text-xs text-muted-foreground">Market cap</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <p className="tabular text-sm font-bold">
                {market?.marketCapUsd !== null && market?.marketCapUsd !== undefined
                  ? fmt(market.marketCapUsd, { compact: true, hide: false })
                  : "—"}
              </p>
              {market?.marketCapChangePct !== null && market?.marketCapChangePct !== undefined && (
                <Change pctValue={market.marketCapChangePct} />
              )}
            </div>
          </div>
          <DetailStat
            label="Low (24h)"
            value={
              market?.low24hUsd !== null && market?.low24hUsd !== undefined
                ? fmt(market.low24hUsd, { hide: false })
                : "—"
            }
          />
          <DetailStat
            label="High (24h)"
            value={
              market?.high24hUsd !== null && market?.high24hUsd !== undefined
                ? fmt(market.high24hUsd, { hide: false })
                : "—"
            }
          />
          <DetailStat
            label="Volume (24h)"
            value={
              market?.volume24hUsd !== null && market?.volume24hUsd !== undefined
                ? fmt(market.volume24hUsd, { compact: true, hide: false })
                : market?.volume24hUnits !== null && market?.volume24hUnits !== undefined
                  ? compact(market.volume24hUnits)
                  : "—"
            }
          />
          <DetailStat
            label="Circulating supply"
            value={
              market?.circulatingSupply !== null && market?.circulatingSupply !== undefined
                ? `${compact(market.circulatingSupply)} ${ticker}`
                : "—"
            }
          />
          <DetailStat
            label="52-week low"
            value={
              market?.low52wUsd !== null && market?.low52wUsd !== undefined
                ? fmt(market.low52wUsd, { hide: false })
                : "—"
            }
          />
          <DetailStat
            label="52-week high"
            value={
              market?.high52wUsd !== null && market?.high52wUsd !== undefined
                ? fmt(market.high52wUsd, { hide: false })
                : "—"
            }
          />
        </div>
      )}

      <SectionTitle title={`${ticker} News`} />
      {loading && !details ? (
        <div className="h-48 animate-pulse rounded-lg bg-muted" />
      ) : news.length > 0 ? (
        <div className="space-y-4">
          {news.slice(0, allNews ? news.length : 4).map((item) => (
            <a
              key={`${item.link}:${item.time}`}
              href={item.link}
              target="_blank"
              rel="noreferrer"
              className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {item.thumb ? (
                <img
                  src={item.thumb}
                  alt=""
                  className="h-16 w-16 rounded-lg object-cover"
                  loading="lazy"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-secondary text-xs font-bold">
                  {ticker.slice(0, 3)}
                </div>
              )}
              <span className="min-w-0">
                <span className="line-clamp-3 text-sm font-bold leading-snug">{item.title}</span>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {item.publisher}
                  {item.time
                    ? ` · ${new Date(item.time).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`
                    : ""}
                </span>
              </span>
            </a>
          ))}
          {news.length > 4 && (
            <Button variant="secondary" className="w-full" onClick={() => setAllNews(!allNews)}>
              {allNews ? "Show less news" : `See all ${ticker} news`}
            </Button>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No recent news is available for this asset.</p>
      )}

      <SectionTitle title="Analyst Rating" />
      <Card className="border border-border p-5">
        {ratingQuery.data?.source === "saved" && (
          <p className="mb-4 text-xs text-muted-foreground">
            Saved TokenInsight page · supplied {ratingQuery.data.suppliedDate} · not live
          </p>
        )}
        {rating ? (
          <>
            <div className="flex items-center justify-between gap-3">
              <p className="text-3xl font-extrabold">{rating.grade ?? "Rated"}</p>
              <div className="text-right">
                <p className="tabular text-xl font-bold">{rating.score.toFixed(2)} / 100</p>
                <p className="text-xs text-muted-foreground">{rating.outlook}</p>
              </div>
            </div>
            {rating.reviewDate && (
              <p className="mt-3 text-xs text-muted-foreground">
                Last rating review: {rating.reviewDate}
              </p>
            )}
            <div className="mt-5 grid grid-cols-2 gap-4">
              {rating.breakdown.map((item) => (
                <DetailStat
                  key={item.label}
                  label={item.label}
                  value={`${item.score.toFixed(2)}%`}
                />
              ))}
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {assetType !== "CRYPTO"
              ? "TokenInsight ratings cover cryptocurrencies only."
              : ratingQuery.isLoading
                ? "Loading TokenInsight rating…"
                : (ratingQuery.data?.error ?? "TokenInsight rating is currently unavailable.")}
          </p>
        )}
        <Button asChild variant="secondary" className="mt-5 w-full">
          <a
            href={ratingQuery.data?.url ?? "https://tokeninsight.com/"}
            target="_blank"
            rel="noreferrer"
          >
            View rating on TokenInsight
            <ExternalLink />
          </a>
        </Button>
        <p className="mt-3 text-center text-xs text-muted-foreground">Powered by TokenInsight</p>
      </Card>

      <SectionTitle title="Asset & Team Info" />
      {profile?.description ? (
        <>
          <p
            className={cn(
              "text-sm leading-relaxed text-muted-foreground",
              !readMore && "line-clamp-4",
            )}
          >
            {profile.description}
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="mt-1 px-0"
            onClick={() => setReadMore(!readMore)}
          >
            {readMore ? "Show less" : "Read more"}
          </Button>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          Asset and team information is not available from the current public source.
        </p>
      )}
      {profile && profile.links.length > 0 && (
        <div className="mt-5 grid grid-cols-2 gap-3">
          {profile.links.map((link) => (
            <Button key={link.url} asChild variant="outline" className="justify-between">
              <a href={link.url} target="_blank" rel="noreferrer">
                <span className="truncate">{link.label}</span>
                <ExternalLink />
              </a>
            </Button>
          ))}
        </div>
      )}
      <div className="pb-6" />
    </>
  );
}

function AnalysisCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="border border-border p-5">
      <h3 className="text-lg font-extrabold">{title}</h3>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</p>
      <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-5">{children}</div>
    </Card>
  );
}

export function AssetAnalysis({
  transactions,
  holding,
  realizedUsd,
  priceUsd,
  portfolioTotalUsd,
  fx,
  fmt,
  hideBalances,
}: {
  transactions: Transaction[];
  holding: ValuedHolding | undefined;
  realizedUsd: number;
  priceUsd: number;
  portfolioTotalUsd: number;
  fx: (currency: string) => number;
  fmt: MoneyFormatter;
  hideBalances: boolean;
}) {
  const active = transactions.filter((t) => !t.deleted);
  const buys = active.filter((t) => t.way === "BUY");
  const sells = active.filter((t) => t.way === "SELL");
  const transfersIn = active
    .filter(
      (t) =>
        t.way === "TRANSFER" && (t.transferDirection === "IN" || t.transferDirection === undefined),
    )
    .reduce((sum, t) => sum + t.amount, 0);
  const transfersOut = active
    .filter((t) => t.way === "TRANSFER" && t.transferDirection === "OUT")
    .reduce((sum, t) => sum + t.amount, 0);
  const netFlow = transfersIn - transfersOut;
  const grossBuy = buys.reduce(
    (sum, t) => sum + (t.quoteAmount ?? 0) * fx(t.quoteCurrency ?? "USD"),
    0,
  );
  const grossSell = sells.reduce(
    (sum, t) => sum + (t.quoteAmount ?? 0) * fx(t.quoteCurrency ?? "USD"),
    0,
  );
  const sold = sells.reduce((sum, t) => sum + t.amount, 0);
  const fees = active.reduce((sum, t) => sum + (t.feeAmount ?? 0) * fx(t.feeCurrency ?? "USD"), 0);
  const avg = transactionAverages(active, fx);
  const cost = holding?.costUsd ?? 0;
  const value = holding?.valueUsd ?? 0;
  const unrealized = holding?.unrealizedUsd ?? 0;
  const totalReturn = grossBuy > 0 ? ((realizedUsd + unrealized) / grossBuy) * 100 : 0;
  const weight = portfolioTotalUsd > 0 ? (value / portfolioTotalUsd) * 100 : 0;
  return (
    <div className="space-y-4 py-6">
      <AnalysisCard
        title="Profit Taking"
        description="Your recorded sale proceeds and realized gains, rather than blockchain-wide SOPR."
      >
        <DetailStat
          label="Realized P/L"
          value={fmt(realizedUsd, { sign: true })}
          tone={realizedUsd}
        />
        <DetailStat label="Total received (sells)" value={fmt(grossSell)} />
        <DetailStat
          label="Quantity sold"
          value={hideBalances ? "••••" : `${qty(sold)} ${holding?.ticker ?? ""}`.trim()}
        />
        <DetailStat label="Avg. sell price" value={avg.sell ? fmt(avg.sell.priceUsd) : "—"} />
        <DetailStat label="Total invested (buys)" value={fmt(grossBuy)} />
        <DetailStat label="Total fees" value={fmt(fees)} />
      </AnalysisCard>
      <AnalysisCard
        title="Market Valuation"
        description="Your current position value and return, rather than blockchain-wide MVRV."
      >
        <DetailStat label="Market value" value={fmt(value)} />
        <DetailStat label="Remaining cost basis" value={fmt(cost)} />
        <DetailStat
          label="Unrealized P/L"
          value={fmt(unrealized, { sign: true })}
          tone={unrealized}
        />
        <DetailStat
          label="Total return"
          value={hideBalances ? "••••" : grossBuy > 0 ? `${totalReturn.toFixed(2)}%` : "—"}
          tone={totalReturn}
        />
        <DetailStat
          label="Current price"
          value={priceUsd > 0 ? fmt(priceUsd, { hide: false }) : "—"}
        />
        <DetailStat
          label="Portfolio weight"
          value={hideBalances ? "••••" : `${weight.toFixed(2)}%`}
        />
      </AnalysisCard>
      <AnalysisCard
        title="Exchange Flows"
        description="Net position changes from your recorded transfer transactions, not blockchain-wide exchange flows."
      >
        <DetailStat label="Transferred in" value={hideBalances ? "••••" : qty(transfersIn)} />
        <DetailStat label="Transferred out" value={hideBalances ? "••••" : qty(transfersOut)} />
        <DetailStat
          label="Net position change"
          value={hideBalances ? "••••" : `${netFlow > 0 ? "+" : ""}${qty(netFlow)}`}
          tone={netFlow}
        />
        <DetailStat
          label="Current value of net flow"
          value={fmt(netFlow * priceUsd, { sign: true })}
          tone={netFlow * priceUsd}
        />
      </AnalysisCard>
      <AnalysisCard
        title="Futures Sentiment"
        description="Funding Rate (7d) requires a derivatives-market data source."
      >
        <div className="col-span-2 rounded-lg bg-muted p-4">
          <p className="text-sm font-semibold">Funding data unavailable</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            No futures sentiment is estimated from your spot transactions.
          </p>
        </div>
      </AnalysisCard>
    </div>
  );
}
