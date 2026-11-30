import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { pct } from "@/hooks/use-money";
import { Button } from "@/components/ui/button";

export function SectionTitle({
  eyebrow,
  title,
  right,
}: {
  eyebrow?: string;
  title: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="mb-3 mt-8 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
      <div className="min-w-0">
        {eyebrow && (
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {eyebrow}
          </p>
        )}
        <h2 className="truncate text-xl font-extrabold tracking-tight">{title}</h2>
      </div>
      {right}
    </div>
  );
}

export function Card({ className, children }: { className?: string; children?: ReactNode }) {
  return (
    <div className={cn("rounded-2xl bg-card text-card-foreground", className)}>{children}</div>
  );
}

export function Change({
  value,
  pctValue,
  className,
  hidePercent = false,
}: {
  value?: string;
  pctValue: number;
  className?: string;
  hidePercent?: boolean;
}) {
  const up = pctValue >= 0;
  return (
    <span
      className={cn(
        "tabular inline-flex items-center gap-1 text-xs font-semibold",
        up ? "text-gain" : "text-loss",
        className,
      )}
    >
      {value && <span>{value}</span>}
      <span className={cn("rounded px-1 py-0.5", up ? "bg-gain-soft" : "bg-loss-soft")}>
        {hidePercent ? "••••" : pct(pctValue)}
      </span>
    </span>
  );
}

const HUES = [268, 150, 25, 200, 330, 85, 300, 180];

export function AssetIcon({
  ticker,
  type,
  size = 36,
}: {
  ticker: string;
  type?: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const hue = HUES[[...ticker].reduce((s, c) => s + c.charCodeAt(0), 0) % HUES.length] ?? 268;
  const src =
    type === "CRYPTO"
      ? `https://assets.coincap.io/assets/icons/${ticker.toLowerCase()}@2x.png`
      : type === "STOCK" || type === "ETF"
        ? `https://financialmodelingprep.com/image-stock/${ticker.toUpperCase()}.png`
        : null;
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full text-[11px] font-bold"
      style={{
        width: size,
        height: size,
        background: `oklch(0.6 0.15 ${hue} / 0.2)`,
        color: `oklch(0.6 0.17 ${hue})`,
      }}
    >
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          width={size}
          height={size}
          className="h-full w-full object-contain p-0.5"
          onError={() => setFailed(true)}
        />
      ) : (
        ticker.replace(/[^A-Z0-9]/gi, "").slice(0, 3)
      )}
    </span>
  );
}

export function Sparkline({
  data,
  up,
  className,
}: {
  data: number[];
  up: boolean;
  className?: string;
}) {
  if (data.length < 2) return <div className={className} />;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const pts = data
    .map(
      (v, i) => `${(i / (data.length - 1)) * 100},${30 - ((v - min) / (max - min || 1)) * 28 - 1}`,
    )
    .join(" ");
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className={className} aria-hidden>
      <polyline
        points={pts}
        fill="none"
        strokeWidth="1.6"
        vectorEffect="non-scaling-stroke"
        className={up ? "stroke-gain" : "stroke-loss"}
      />
    </svg>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex gap-1 overflow-x-auto", className)} role="tablist">
      {options.map((o) => (
        <Button
          variant="ghost"
          key={o}
          role="tab"
          aria-selected={o === value}
          onClick={() => onChange(o)}
          className={cn(
            "min-w-0 flex-1 rounded-full px-1.5 py-1.5 text-xs font-bold transition-colors",
            o === value
              ? "bg-secondary text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o}
        </Button>
      ))}
    </div>
  );
}

export function Empty({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <Card className="p-6 text-center">
      <p className="font-bold">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </Card>
  );
}
