import { createFileRoute } from "@tanstack/react-router";
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { AppShell } from "@/components/app/AppShell";
import { AssetIcon, Card, Empty, SectionTitle } from "@/components/app/bits";
import { qty, useMoney } from "@/hooks/use-money";
import { usePortfolio } from "@/hooks/use-portfolio";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/insights")({
  head: () => ({
    meta: [
      { title: "Insights — Purefolio" },
      { name: "description", content: "Allocation, performance and gains of your portfolio." },
      { property: "og:title", content: "Insights — Purefolio" },
      {
        property: "og:description",
        content: "Allocation, performance and gains of your portfolio.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Insights,
});

const COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];
const TYPE_LABEL: Record<string, string> = {
  CRYPTO: "Crypto",
  STOCK: "Stocks",
  ETF: "Funds",
  INDEX: "Indices",
  FIAT: "Cash",
  OTHER: "Other",
};

function Insights() {
  const p = usePortfolio();
  const { fmt } = useMoney();
  if (p.txs && p.txs.length === 0)
    return (
      <AppShell title="Portfolio Insights">
        <div className="mt-8">
          <Empty title="No insights yet" body="Add transactions to see allocation and gains." />
        </div>
      </AppShell>
    );

  const byType = Object.entries(
    p.holdings.reduce<Record<string, number>>((a, h) => {
      a[h.assetType] = (a[h.assetType] ?? 0) + h.valueUsd;
      return a;
    }, {}),
  ).map(([k, v]) => ({ name: TYPE_LABEL[k] ?? k, value: v }));
  const topAssets = p.holdings.slice(0, 6).map((h) => ({ name: h.ticker, value: h.valueUsd }));
  const rest = p.holdings.slice(6).reduce((s, h) => s + h.valueUsd, 0);
  if (rest > 0) topAssets.push({ name: "Others", value: rest });
  const perf = p.holdings
    .filter((h) => h.costUsd > 0)
    .map((h) => ({ name: h.ticker, pct: (h.unrealizedUsd / h.costUsd) * 100 }));
  const best = [...perf].sort((a, b) => b.pct - a.pct).slice(0, 8);

  return (
    <AppShell title="Portfolio Insights">
      <div className="mt-6 grid grid-cols-3 gap-3">
        <Kpi label="Value" value={fmt(p.totalUsd)} />
        <Kpi
          label="Unrealized"
          value={fmt(p.unrealizedUsd, { sign: true })}
          tone={p.unrealizedUsd}
        />
        <Kpi label="Realized" value={fmt(p.realizedUsd, { sign: true })} tone={p.realizedUsd} />
      </div>

      <SectionTitle eyebrow="Diversity" title="Allocation" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Donut title="By asset type" data={byType} fmt={fmt} />
        <Donut title="By asset" data={topAssets} fmt={fmt} />
      </div>

      {best.length > 0 && (
        <>
          <SectionTitle eyebrow="Performance" title="Return per asset" />
          <Card className="h-56 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={best}>
                <XAxis
                  dataKey="name"
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  stroke="var(--muted-foreground)"
                />
                <Tooltip
                  cursor={{ fill: "var(--accent)" }}
                  contentStyle={{
                    background: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                  formatter={(v: number) => [`${v.toFixed(1)}%`, "Return"]}
                />
                <Bar dataKey="pct" radius={[6, 6, 6, 6]}>
                  {best.map((b) => (
                    <Cell key={b.name} fill={b.pct >= 0 ? "var(--gain)" : "var(--loss)"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </Card>
        </>
      )}

      <SectionTitle eyebrow="Gains reporting" title="Per asset" />
      <Card className="overflow-x-auto">
        <table className="tabular w-full text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="text-left">
              <th className="p-3 font-semibold">Asset</th>
              <th className="p-3 text-right font-semibold">Owned</th>
              <th className="p-3 text-right font-semibold">Realized</th>
              <th className="p-3 text-right font-semibold">Unrealized</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {p.holdings.map((h) => (
              <tr key={h.symbol}>
                <td className="p-3">
                  <span className="flex items-center gap-2 font-bold">
                    <AssetIcon ticker={h.ticker} type={h.assetType} size={22} /> {h.ticker}
                  </span>
                </td>
                <td className="p-3 text-right">{qty(h.quantity)}</td>
                <td
                  className={cn("p-3 text-right", h.realizedUsd >= 0 ? "text-gain" : "text-loss")}
                >
                  {fmt(h.realizedUsd, { sign: true })}
                </td>
                <td
                  className={cn("p-3 text-right", h.unrealizedUsd >= 0 ? "text-gain" : "text-loss")}
                >
                  {h.costUsd > 0 ? fmt(h.unrealizedUsd, { sign: true }) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </AppShell>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone?: number }) {
  return (
    <Card className="min-w-0 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <p
        className={cn(
          "tabular truncate text-sm font-extrabold",
          tone !== undefined && (tone >= 0 ? "text-gain" : "text-loss"),
        )}
      >
        {value}
      </p>
    </Card>
  );
}

function Donut({
  title,
  data,
  fmt,
}: {
  title: string;
  data: { name: string; value: number }[];
  fmt: (v: number) => string;
}) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  return (
    <Card className="p-4">
      <p className="text-sm font-bold">{title}</p>
      <div className="h-44">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="58%"
              outerRadius="90%"
              stroke="none"
              paddingAngle={2}
            >
              {data.map((d, i) => (
                <Cell key={d.name} fill={COLORS[i % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                background: "var(--popover)",
                border: "1px solid var(--border)",
                borderRadius: 12,
                fontSize: 12,
              }}
              formatter={(v: number) => fmt(v)}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {data.map((d, i) => (
          <span key={d.name} className="flex items-center gap-1 text-xs">
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: COLORS[i % COLORS.length] }}
            />
            {d.name}{" "}
            <span className="text-muted-foreground">{((d.value / total) * 100).toFixed(0)}%</span>
          </span>
        ))}
      </div>
    </Card>
  );
}
