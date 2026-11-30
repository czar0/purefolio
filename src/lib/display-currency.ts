export const DISPLAY_CURRENCIES = ["EUR", "USD", "ETH", "BTC"] as const;
export type DisplayCurrency = (typeof DISPLAY_CURRENCIES)[number];

export function displayRate(
  currency: DisplayCurrency,
  prices: ReadonlyMap<string, number>,
): number | null {
  if (currency === "USD") return 1;
  const price = prices.get(currency === "EUR" ? "EUR" : `${currency}-USD`);
  return price && Number.isFinite(price) && price > 0 ? 1 / price : null;
}

export function formatDisplayAmount(value: number, currency: DisplayCurrency, compact = false) {
  const crypto = currency === "BTC" || currency === "ETH";
  const abs = Math.abs(value);
  const digits = crypto ? 8 : abs !== 0 && abs < 1 ? (abs < 0.01 ? 6 : 4) : 2;
  const formatted = new Intl.NumberFormat("en-US", {
    ...(crypto ? {} : { style: "currency", currency }),
    maximumFractionDigits: digits,
    minimumFractionDigits: crypto ? 2 : Math.min(2, digits),
    ...(compact ? { notation: "compact" as const } : {}),
  }).format(value);
  return crypto ? `${formatted} ${currency}` : formatted;
}

/** Convert a historical USD value to today's USD-equivalent of its historical denomination. */
export function benchmarkValue(
  valueUsd: number,
  historicPrice: number | undefined,
  currentPrice: number,
) {
  return historicPrice && historicPrice > 0 ? (valueUsd / historicPrice) * currentPrice : valueUsd;
}
