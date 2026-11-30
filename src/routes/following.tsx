import { createFileRoute, Link } from "@tanstack/react-router";
import { useLiveQuery } from "dexie-react-hooks";
import { AppShell } from "@/components/app/AppShell";
import { AssetIcon, Card, Change, Empty } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { useMoney } from "@/hooks/use-money";
import { useQuotes } from "@/hooks/use-portfolio";

export const Route = createFileRoute("/following")({
  head: () => ({
    meta: [
      { title: "Following — Purefolio" },
      { name: "description", content: "Your watchlist with live prices." },
      { property: "og:title", content: "Following — Purefolio" },
      { property: "og:description", content: "Your watchlist with live prices." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Following,
});

function Following() {
  const list = useLiveQuery(
    async () =>
      (await db.watchlist.toArray())
        .filter((w) => !w.deleted)
        .sort((a, b) => a.ticker.localeCompare(b.ticker)),
    [],
  );
  const q = useQuotes((list ?? []).map((w) => w.symbol));
  const { fmt } = useMoney();
  return (
    <AppShell title="Following">
      <div className="mt-6">
        {list && list.length === 0 ? (
          <Empty
            title="Nothing followed yet"
            body="Open any asset and tap the star to follow it here."
            action={
              <Button asChild variant="secondary">
                <Link to="/markets">Browse markets</Link>
              </Button>
            }
          />
        ) : (
          <Card className="divide-y divide-border">
            {(list ?? []).map((w) => {
              const d = q.data?.find((x) => x.symbol === w.symbol);
              return (
                <Link
                  key={w.id}
                  to="/asset/$id"
                  params={{ id: w.symbol }}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 hover:bg-accent/50"
                >
                  <AssetIcon ticker={w.ticker} type={w.assetType} />
                  <div className="min-w-0">
                    <p className="truncate font-bold">{w.ticker}</p>
                    <p className="truncate text-xs text-muted-foreground">{w.name}</p>
                  </div>
                  <div className="text-right">
                    <p className="tabular font-bold">
                      {d ? fmt(d.priceUsd, { hide: false }) : "—"}
                    </p>
                    {d && (
                      <Change
                        value={fmt(d.change * (d.priceUsd / (d.price || 1)), {
                          hide: false,
                          sign: true,
                        })}
                        pctValue={d.changePct}
                      />
                    )}
                  </div>
                </Link>
              );
            })}
          </Card>
        )}
      </div>
    </AppShell>
  );
}
