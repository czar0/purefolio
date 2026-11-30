import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { quantityAt } from "@/lib/holdings";
import { fetchHistories, fetchHistory } from "@/lib/market.functions";
import { useSettings } from "./use-settings";
import { useQuotes } from "./use-portfolio";
import { benchmarkValue } from "@/lib/display-currency";
import type { Transaction } from "@/lib/types";
import type { ValuedHolding } from "./use-portfolio";

export type Range = "1H" | "1D" | "1W" | "1M" | "3M" | "6M" | "YTD" | "1Y" | "2Y" | "5Y" | "ALL";
export const RANGES: Range[] = ["1H", "1D", "1W", "1M", "3M", "6M", "YTD", "1Y", "2Y", "5Y", "ALL"];

/** Portfolio value over time: quantity held at each point × that point's price. */
export function usePortfolioHistory(
  holdings: ValuedHolding[],
  txs: Transaction[] | undefined,
  range: Range,
) {
  const top = holdings.filter((h) => h.assetType !== "FIAT");
  const symbols = top.map((h) => h.symbol);
  const { providers } = useSettings();
  const q = useQuery({
    queryKey: ["histories", symbols, range, providers],
    queryFn: async () => {
      const batches = Array.from({ length: Math.ceil(symbols.length / 20) }, (_, i) =>
        symbols.slice(i * 20, i * 20 + 20),
      );
      return (
        await Promise.all(
          batches.map((batch) => fetchHistories({ data: { symbols: batch, range, providers } })),
        )
      ).flat();
    },
    enabled: symbols.length > 0,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
  const points = useMemo(() => {
    if (!q.data || !txs) return [];
    const series = q.data.filter((s) => s.points.length > 1);
    const base = series.reduce<{ t: number; v: number }[]>(
      (a, s) => (s.points.length > a.length ? s.points : a),
      [],
    );
    const fiat = holdings.filter((h) => h.assetType === "FIAT" || !symbols.includes(h.symbol));
    const idx = new Map(series.map((s) => [s.symbol, 0]));
    return base.map(({ t }) => {
      let v = 0;
      for (const s of series) {
        let i = idx.get(s.symbol) ?? 0;
        while (i + 1 < s.points.length && (s.points[i + 1]?.t ?? Infinity) <= t) i++;
        idx.set(s.symbol, i);
        v += (s.points[i]?.v ?? 0) * quantityAt(txs, s.symbol, t);
      }
      for (const h of fiat) v += h.priceUsd * quantityAt(txs, h.symbol, t);
      return { t, v };
    });
  }, [q.data, txs, holdings, symbols]);
  return { points, series: q.data ?? [], loading: q.isLoading };
}

/** Crypto-denominated history uses the benchmark price at each timestamp, not today's price throughout. */
export function useCurrencyHistory(range: Range) {
  const { currency, providers } = useSettings();
  const symbol = currency === "ETH" || currency === "BTC" ? `${currency}-USD` : "";
  const quotes = useQuotes(["EUR", "ETH-USD", "BTC-USD"]);
  const history = useQuery({
    queryKey: ["hist", symbol, range, providers],
    queryFn: () => fetchHistory({ data: { symbol, range, providers } }),
    enabled: !!symbol,
    staleTime: 60_000,
  });
  const currentPrice = quotes.data?.find((quote) => quote.symbol === symbol)?.priceUsd ?? 0;
  const convert = (t: number, valueUsd: number) => {
    if (!symbol) return valueUsd;
    const points = history.data ?? [];
    let low = 0,
      high = points.length - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if ((points[mid]?.t ?? Infinity) <= t) low = mid;
      else high = mid - 1;
    }
    return currentPrice > 0 ? benchmarkValue(valueUsd, points[low]?.v, currentPrice) : valueUsd;
  };
  return {
    convert,
    loading: !!symbol && (history.isLoading || quotes.isLoading),
    available: !symbol || (currentPrice > 0 && (history.data?.length ?? 0) > 0),
  };
}
