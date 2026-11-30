import { useQuery } from "@tanstack/react-query";
import { useLiveQuery } from "dexie-react-hooks";
import { useMemo } from "react";
import { db } from "@/lib/db";
import { computeHoldings, type Holding } from "@/lib/holdings";
import { currencySymbol } from "@/lib/transaction-legs";
import { fetchQuotes } from "@/lib/market.functions";
import type { Quote, Transaction } from "@/lib/types";
import { useSettings } from "./use-settings";
import { countedTransactions } from "@/lib/portfolio-tools";

export function useQuotes(symbols: string[]) {
  const { providers } = useSettings();
  const key = [...new Set(symbols)].sort();
  return useQuery({
    queryKey: ["quotes", key, providers],
    queryFn: () => fetchQuotes({ data: { symbols: key, providers } }),
    enabled: key.length > 0,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}

export interface ValuedHolding extends Holding {
  priceUsd: number;
  valueUsd: number;
  changePct: number;
  dayChangeUsd: number;
  unrealizedUsd: number;
  quote?: Quote;
}

export function useTransactions(): Transaction[] | undefined {
  const { portfolioId } = useSettings();
  return useLiveQuery(async () => {
    const all = await db.transactions.toArray();
    return all.filter(
      (t) => !t.deleted && (portfolioId === "all" || t.portfolioId === portfolioId),
    );
  }, [portfolioId]);
}

export function usePortfolio() {
  const allTxs = useTransactions();
  const { countNegativeTransactions } = useSettings();
  const txs = useMemo(
    () => allTxs && countedTransactions(allTxs, countNegativeTransactions),
    [allTxs, countNegativeTransactions],
  );
  const symbols = useMemo(() => {
    const s = new Set<string>(["EUR"]);
    txs?.forEach((t) => {
      s.add(t.symbol);
      if (t.quoteCurrency) s.add(currencySymbol(t.quoteCurrency));
      if (t.feeCurrency) s.add(currencySymbol(t.feeCurrency));
    });
    return [...s];
  }, [txs]);
  const quotesQ = useQuotes(symbols);
  const benchmarksQ = useQuotes(["EUR", "ETH-USD", "BTC-USD"]);
  const quotes = useMemo(
    () => new Map([...(quotesQ.data ?? []), ...(benchmarksQ.data ?? [])].map((q) => [q.symbol, q])),
    [quotesQ.data, benchmarksQ.data],
  );
  const fx = useMemo(
    () => (c: string) => (c === "USD" ? 1 : (quotes.get(currencySymbol(c))?.priceUsd ?? 1)),
    [quotes],
  );

  const holdings: ValuedHolding[] = useMemo(() => {
    if (!txs) return [];
    return computeHoldings(txs, fx)
      .filter((h) => h.quantity > 1e-10)
      .map((h) => {
        const q = quotes.get(h.symbol);
        const priceUsd = q?.priceUsd ?? (h.assetType === "FIAT" ? fx(h.symbol) : 0);
        const valueUsd = priceUsd * h.quantity;
        const changePct = q?.changePct ?? 0;
        const dayChangeUsd = valueUsd - valueUsd / (1 + changePct / 100);
        const v: ValuedHolding = {
          ...h,
          priceUsd,
          valueUsd,
          changePct,
          dayChangeUsd,
          unrealizedUsd: h.costUsd > 0 ? valueUsd - h.costUsd : 0,
        };
        if (q) v.quote = q;
        return v;
      })
      .sort((a, b) => b.valueUsd - a.valueUsd);
  }, [txs, quotes, fx]);

  const totalUsd = holdings.reduce((s, h) => s + h.valueUsd, 0);
  const dayChangeUsd = holdings.reduce((s, h) => s + h.dayChangeUsd, 0);
  const costUsd = holdings.reduce((s, h) => s + h.costUsd, 0);
  const pricedCost = holdings.filter((h) => h.costUsd > 0).reduce((s, h) => s + h.valueUsd, 0);
  return {
    txs: allTxs,
    countedTxs: txs,
    holdings,
    quotes,
    eurUsd: quotes.get("EUR")?.priceUsd ?? 1.08,
    loading: txs === undefined || quotesQ.isLoading,
    totalUsd,
    dayChangeUsd,
    dayChangePct: totalUsd ? (dayChangeUsd / (totalUsd - dayChangeUsd)) * 100 : 0,
    unrealizedUsd: pricedCost - costUsd,
    realizedUsd: holdings.reduce((s, h) => s + h.realizedUsd, 0),
  };
}
