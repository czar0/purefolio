import { Area, AreaChart, ResponsiveContainer, Tooltip, YAxis } from "recharts";

export function ValueChart({
  points,
  format,
  height = 200,
}: {
  points: { t: number; v: number }[];
  format: (v: number) => string;
  height?: number;
}) {
  if (points.length < 2)
    return (
      <div
        style={{ height }}
        className="flex items-center justify-center text-sm text-muted-foreground"
      >
        No chart data yet
      </div>
    );
  const up = (points.at(-1)?.v ?? 0) >= (points[0]?.v ?? 0);
  const color = up ? "var(--gain)" : "var(--loss)";
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 8, bottom: 0, left: 0, right: 0 }}>
          <defs>
            <linearGradient id="vc" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <YAxis hide domain={["dataMin", "dataMax"]} />
          <Tooltip
            cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
            contentStyle={{
              background: "var(--popover)",
              border: "1px solid var(--border)",
              borderRadius: 12,
              fontSize: 12,
            }}
            labelFormatter={(_, p) =>
              new Date((p[0]?.payload as { t: number } | undefined)?.t ?? 0).toLocaleString()
            }
            formatter={(v: number) => [format(v), "Value"]}
          />
          <Area
            type="monotone"
            dataKey="v"
            stroke={color}
            strokeWidth={2}
            fill="url(#vc)"
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
