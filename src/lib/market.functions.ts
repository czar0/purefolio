import { createServerFn } from "@tanstack/react-start";
import { Capacitor } from "@capacitor/core";
import { z } from "zod";
import { getAnalystRating, getAssetDetails, getHistory, getQuotes, search } from "./market.server";
import * as mobile from "./market-client";

const rangeSchema = z.enum(["1H", "1D", "1W", "1M", "3M", "6M", "YTD", "1Y", "2Y", "5Y", "ALL"]);
const providersSchema = z
  .object({ crypto: z.enum(["coingecko", "yahoo"]), market: z.enum(["yahoo"]) })
  .optional();
const assetTypeSchema = z.enum(["CRYPTO", "STOCK", "ETF", "INDEX", "FIAT", "OTHER"]);

const serverFetchQuotes = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z.object({ symbols: z.array(z.string().max(30)).max(60), providers: providersSchema }).parse(d),
  )
  .handler(async ({ data }) => getQuotes(data.symbols, data.providers));

const serverFetchHistory = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z
      .object({ symbol: z.string().max(30), range: rangeSchema, providers: providersSchema })
      .parse(d),
  )
  .handler(async ({ data }) => getHistory(data.symbol, data.range, data.providers));

const serverFetchHistories = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z
      .object({
        symbols: z.array(z.string().max(30)).max(20),
        range: rangeSchema,
        providers: providersSchema,
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const res = await Promise.all(
      data.symbols.map(async (s) => ({
        symbol: s,
        points: await getHistory(s, data.range, data.providers),
      })),
    );
    return res;
  });

const serverSearchMarket = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ q: z.string().min(1).max(60) }).parse(d))
  .handler(async ({ data }) => search(data.q));

const serverFetchAssetDetails = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z
      .object({ symbol: z.string().max(30), name: z.string().max(120), assetType: assetTypeSchema })
      .parse(d),
  )
  .handler(async ({ data }) => getAssetDetails(data.symbol, data.name, data.assetType));

const serverFetchAnalystRating = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z.object({ symbol: z.string().min(1).max(30), name: z.string().min(1).max(120) }).parse(d),
  )
  .handler(async ({ data }) => getAnalystRating(data.symbol, data.name));

const native = () => Capacitor.isNativePlatform();
export const fetchQuotes = ({
  data,
}: {
  data: { symbols: string[]; providers?: import("./types").DataProviders };
}) => (native() ? mobile.getQuotes(data.symbols, data.providers) : serverFetchQuotes({ data }));
export const fetchHistory = ({
  data,
}: {
  data: {
    symbol: string;
    range: import("./market-client").RangeKey;
    providers?: import("./types").DataProviders;
  };
}) =>
  native()
    ? mobile.getHistory(data.symbol, data.range, data.providers)
    : serverFetchHistory({ data });
export const fetchHistories = ({
  data,
}: {
  data: {
    symbols: string[];
    range: import("./market-client").RangeKey;
    providers?: import("./types").DataProviders;
  };
}) =>
  native()
    ? Promise.all(
        data.symbols.map(async (symbol) => ({
          symbol,
          points: await mobile.getHistory(symbol, data.range, data.providers),
        })),
      )
    : serverFetchHistories({ data });
export const searchMarket = ({ data }: { data: { q: string } }) =>
  native() ? mobile.search(data.q) : serverSearchMarket({ data });
export const fetchAssetDetails = ({
  data,
}: {
  data: { symbol: string; name: string; assetType: import("./types").AssetType };
}) =>
  native()
    ? mobile.getAssetDetails(data.symbol, data.name, data.assetType)
    : serverFetchAssetDetails({ data });
export const fetchAnalystRating = ({ data }: { data: { symbol: string; name: string } }) =>
  native()
    ? mobile.getSavedAnalystRating(data.symbol, data.name)
    : serverFetchAnalystRating({ data });
