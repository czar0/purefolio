import { useState } from "react";
import { cn } from "@/lib/utils";
import { EVM_NETWORKS, EVM_WALLET, WALLET_OPTIONS } from "@/lib/connection-catalog";

export type LogoGroup = "chain" | "exchange" | "broker";

const images = import.meta.glob<string>("../../assets/logos/*.png", {
  eager: true,
  query: "?url",
  import: "default",
});
const LOGOS = new Map<string, string>();
for (const [path, url] of Object.entries(images)) {
  const key = /\/([a-z0-9-]+)\.png$/.exec(path)?.[1];
  if (key) LOGOS.set(key, url);
}

const SIZES = {
  xs: "h-6 w-6 rounded-md text-[9px]",
  sm: "h-8 w-8 rounded-lg text-[10px]",
  md: "h-10 w-10 rounded-xl text-xs",
  lg: "h-12 w-12 rounded-2xl text-sm",
} as const;

/** Brand mark for a network, exchange or broker; falls back to its initials. */
export function ProviderLogo({
  group,
  id,
  name,
  size = "md",
  className,
}: {
  group: LogoGroup;
  id: string;
  name: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const logoId = group === "chain" && id === EVM_WALLET.id ? (EVM_NETWORKS[0]?.id ?? id) : id;
  const url = LOGOS.get(`${group}-${logoId}`);
  const box = cn(
    "flex shrink-0 items-center justify-center overflow-hidden border border-border bg-card",
    SIZES[size],
    className,
  );
  if (!url || failed) {
    const initials = name
      .split(/[\s.*]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w.charAt(0).toUpperCase())
      .join("");
    return (
      <span aria-hidden className={cn(box, "bg-primary/10 font-extrabold text-primary")}>
        {initials || "?"}
      </span>
    );
  }
  return (
    <span aria-hidden className={box}>
      <img
        src={url}
        alt=""
        width={48}
        height={48}
        loading="lazy"
        decoding="async"
        className="h-full w-full object-cover"
        onError={() => setFailed(true)}
      />
    </span>
  );
}

/** A few overlapping logos, used to show what a choice covers. */
export function LogoStack({
  group,
  items,
  size = "sm",
}: {
  group: LogoGroup;
  items: { id: string; name: string }[];
  size?: keyof typeof SIZES;
}) {
  return (
    <span className="flex shrink-0 items-center">
      {items.map((item, i) => (
        <ProviderLogo
          key={item.id}
          group={group}
          id={item.id}
          name={item.name}
          size={size}
          className={cn("ring-2 ring-background", i > 0 && "-ml-2.5")}
        />
      ))}
    </span>
  );
}

export const FEATURED = {
  chain: WALLET_OPTIONS.slice(0, 3).map(({ id, name }) => ({ id, name })),
  exchange: [
    { id: "binance", name: "Binance" },
    { id: "kraken", name: "Kraken" },
    { id: "kucoin", name: "KuCoin" },
  ],
  broker: [
    { id: "ibkr", name: "Interactive Brokers" },
    { id: "trade-republic", name: "Trade Republic" },
    { id: "robinhood", name: "Robinhood" },
  ],
} satisfies Record<LogoGroup, { id: string; name: string }[]>;
