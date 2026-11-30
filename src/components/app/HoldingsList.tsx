import { Link } from "@tanstack/react-router";
import type { ValuedHolding } from "@/hooks/use-portfolio";
import { qty, useMoney } from "@/hooks/use-money";
import { AssetIcon, Card, Change } from "./bits";

export function HoldingsList({
  holdings,
  periodChanges,
}: {
  holdings: ValuedHolding[];
  periodChanges?: ReadonlyMap<string, { usd: number; pct: number } | null>;
}) {
  const { fmt, hideBalances } = useMoney();
  return (
    <Card className="divide-y divide-border overflow-hidden">
      {holdings.map((h) => {
        const pl = h.costUsd > 0 ? (h.unrealizedUsd / h.costUsd) * 100 : null;
        return (
          <Link
            key={h.symbol}
            to="/asset/$id"
            params={{ id: h.symbol }}
            className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 hover:bg-accent/50"
          >
            <AssetIcon ticker={h.ticker} type={h.assetType} />
            <div className="min-w-0">
              <p className="truncate font-bold">{h.ticker}</p>
              <p className="tabular truncate text-xs text-muted-foreground">
                {hideBalances ? "••••" : qty(h.quantity)} | {fmt(h.priceUsd, { hide: false })}
              </p>
            </div>
            <div className="text-right">
              <p className="tabular font-bold">{fmt(h.valueUsd)}</p>
              {periodChanges ? (
                periodChanges.get(h.symbol) ? (
                  <Change
                    value={fmt(periodChanges.get(h.symbol)?.usd ?? 0, { sign: true })}
                    pctValue={periodChanges.get(h.symbol)?.pct ?? 0}
                    hidePercent={hideBalances}
                  />
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )
              ) : pl !== null ? (
                <Change
                  value={fmt(h.unrealizedUsd, { sign: true })}
                  pctValue={pl}
                  hidePercent={hideBalances}
                />
              ) : (
                <Change pctValue={h.changePct} />
              )}
            </div>
          </Link>
        );
      })}
    </Card>
  );
}
