import { useQuotes } from "./use-portfolio";
import { useSettings } from "./use-settings";
import { displayRate, formatDisplayAmount } from "@/lib/display-currency";

/** Formats USD amounts in the chosen display currency, honouring "hide balances". */
export function useMoney() {
  const { currency, hideBalances } = useSettings();
  const q = useQuotes(["EUR", "ETH-USD", "BTC-USD"]);
  const rate = displayRate(
    currency,
    new Map((q.data ?? []).map((quote) => [quote.symbol, quote.priceUsd])),
  );
  const fmt = (usd: number, opts: { hide?: boolean; sign?: boolean; compact?: boolean } = {}) => {
    if ((opts.hide ?? true) && hideBalances) return "••••";
    if (rate === null) return "—";
    const v = usd * rate;
    const s = formatDisplayAmount(v, currency, opts.compact);
    return opts.sign && v > 0 ? `+${s}` : s;
  };
  return { fmt, currency, rate: rate ?? 0, hideBalances };
}

export function pct(v: number) {
  return `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;
}

export function qty(v: number) {
  return v >= 1000
    ? v.toLocaleString("en-US", { maximumFractionDigits: 2 })
    : v.toLocaleString("en-US", { maximumSignificantDigits: 6 });
}
