import type {
  AssetDetails,
  AssetMarketData,
  AssetNews,
  AssetProfile,
  AssetType,
  DataProviders,
  Quote,
} from "./types";
import { DEFAULT_PROVIDERS } from "./types";
import { tokenInsightSlug } from "./tokeninsight";
import { parseTokenInsightHtml } from "./tokeninsight-html.server";
import ethereumRatingHtml from "./data/tokeninsight-ethereum.html?raw";

const UA = { "User-Agent": "Mozilla/5.0 (compatible; Purefolio/1.0)" };
const cache = new Map<string, { at: number; value: unknown }>();
const MAX_CACHE = 1000;

export async function getAnalystRating(symbol: string, name: string) {
  if (symbol.startsWith("erc20:")) return { rating: null, url: "https://tokeninsight.com", error: "No verified rating mapping is available for this token contract.", source: null, suppliedDate: null };
  const slug = tokenInsightSlug(symbol, name);
  const url = `https://tokeninsight.com/en/coins/${encodeURIComponent(slug)}/rating`;
  return cached(`ti:${slug}`, 6 * 3600_000, async () => {
    const unavailable = (error: string) => {
      const rating = slug === "ethereum" ? parseTokenInsightHtml(ethereumRatingHtml, url) : null;
      return {
        rating,
        url,
        error: rating ? null : error,
        source: rating ? "saved" : null,
        suppliedDate: rating ? "November 28, 2026" : null,
      };
    };
    try {
      const html = await scrapeWithFirecrawl(url);
      const rating = parseTokenInsightHtml(html, url);
      return rating
        ? { rating, url, error: null, source: "live", suppliedDate: null }
        : unavailable("No public rating is available for this coin.");
    } catch (error) {
      console.error("TokenInsight rating scrape failed", error);
      return unavailable("TokenInsight's rating could not be read right now. Try again later.");
    }
  });
}

/** Render a page through the Firecrawl API to get past TokenInsight's bot check. */
async function scrapeWithFirecrawl(url: string): Promise<string> {
  const firecrawlKey = process.env["FIRECRAWL_API_KEY"];
  if (!firecrawlKey) throw new Error("Firecrawl API key is not configured");
  const response = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${firecrawlKey}` },
    body: JSON.stringify({
      url,
      formats: ["html"],
      onlyMainContent: false,
      waitFor: 3000,
      maxAge: 6 * 3600_000,
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Firecrawl scrape failed [${response.status}]: ${body.slice(0, 300)}`);
  }
  const json = (await response.json()) as {
    success?: boolean;
    error?: string;
    data?: { html?: string };
  };
  if (!json.success || !json.data?.html)
    throw new Error(`Firecrawl returned no HTML: ${json.error ?? "unknown"}`);
  return json.data.html;
}

const inflight = new Map<string, Promise<unknown>>();

async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  // Share one upstream request between concurrent callers.
  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;
  const promise = fn();
  inflight.set(key, promise);
  let value: T;
  try {
    value = await promise;
  } finally {
    inflight.delete(key);
  }
  // Don't keep a failed rating scrape for hours; retry on the next visit.
  if (key.startsWith("ti:") && (value as { source?: string | null }).source !== "live")
    return value;
  if (cache.size > MAX_CACHE) cache.clear();
  cache.set(key, { at: Date.now(), value });
  return value;
}

interface ChartMeta {
  currency?: string;
  symbol: string;
  shortName?: string;
  longName?: string;
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  previousClose?: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
  regularMarketVolume?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  marketCap?: number;
}
interface ChartResult {
  meta: ChartMeta;
  timestamp?: number[];
  indicators: { quote: { close: (number | null)[] }[] };
}

/** Yahoo lists newer coins under suffixed symbols when an older coin owns the ticker. */
export const YAHOO_ALIASES: Record<string, string> = {
  "ARB-USD": "ARB11841-USD",
  "PEPE-USD": "PEPE24478-USD",
  "SUI-USD": "SUI20947-USD",
  "APT-USD": "APT21794-USD",
  "ZK-USD": "ZK24091-USD",
  "OP-USD": "OP-USD",
  "POL-USD": "POL28321-USD",
  "UNI-USD": "UNI7083-USD",
  "CBBTC-USD": "CBBTC32994-USD",
  "GMX-USD": "GMX11857-USD",
  "JUP-USD": "JUP29210-USD",
  "AERO-USD": "AERO29270-USD",
};

async function chart(symbol: string, range: string, interval: string): Promise<ChartResult | null> {
  const yahooSymbol = YAHOO_ALIASES[symbol.toUpperCase()] ?? symbol;
  return cached(`c:${yahooSymbol}:${range}:${interval}`, 60_000, async () => {
    try {
      const r = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=${range}&interval=${interval}`,
        { headers: UA },
      );
      if (!r.ok) return null;
      const j = (await r.json()) as { chart?: { result?: ChartResult[] } };
      return j.chart?.result?.[0] ?? null;
    } catch {
      return null;
    }
  });
}

async function fxToUsd(currency: string): Promise<number> {
  const c = currency.toUpperCase();
  if (c === "USD" || c === "USDT" || c === "USDC") return 1;
  if (c === "GBP" || c === "GBp" || currency === "GBp") {
    const res = await chart("GBPUSD=X", "1d", "1d");
    const p = res?.meta.regularMarketPrice ?? 1.27;
    return currency === "GBp" ? p / 100 : p;
  }
  const res = await chart(`${c}USD=X`, "1d", "1d");
  return res?.meta.regularMarketPrice ?? 1;
}

const FIAT = new Set([
  "USD",
  "EUR",
  "GBP",
  "CHF",
  "JPY",
  "CAD",
  "AUD",
  "SEK",
  "NOK",
  "DKK",
  "PLN",
  "CNY",
]);

const isCryptoSymbol = (symbol: string) => /^[A-Z0-9.]+-USD$/i.test(symbol);

export async function getQuote(
  symbol: string,
  providers: DataProviders = DEFAULT_PROVIDERS,
): Promise<Quote | null> {
  if (symbol.startsWith("erc20:")) return null;
  if (providers.crypto === "coingecko" && isCryptoSymbol(symbol)) {
    const q = (await coinGeckoQuotes([symbol])).get(symbol);
    if (q) return q;
  }
  if (FIAT.has(symbol)) {
    const rate = await fxToUsd(symbol);
    return {
      symbol,
      name: symbol,
      currency: "USD",
      price: rate,
      priceUsd: rate,
      change: 0,
      changePct: 0,
      spark: [],
    };
  }
  const res = await chart(symbol, "1d", "15m");
  const price = res?.meta.regularMarketPrice;
  if (!res || price === undefined) return null;
  const prev = res.meta.chartPreviousClose ?? res.meta.previousClose ?? price;
  const currency = res.meta.currency ?? "USD";
  const rate = await fxToUsd(currency);
  const spark = (res.indicators.quote[0]?.close ?? []).filter(
    (v): v is number => typeof v === "number",
  );
  return {
    symbol,
    name: res.meta.shortName ?? res.meta.longName ?? symbol,
    currency,
    price,
    priceUsd: price * rate,
    change: price - prev,
    changePct: prev ? ((price - prev) / prev) * 100 : 0,
    spark,
  };
}

export async function getQuotes(
  symbols: string[],
  providers: DataProviders = DEFAULT_PROVIDERS,
): Promise<Quote[]> {
  const unique = [...new Set(symbols)].filter((s) => !s.startsWith("erc20:")).slice(0, 60);
  const gecko =
    providers.crypto === "coingecko"
      ? await coinGeckoQuotes(unique.filter(isCryptoSymbol))
      : new Map<string, Quote>();
  // Coins CoinGecko can't price fall back to Yahoo Finance.
  const out = await Promise.all(
    unique.map((s) => gecko.get(s) ?? getQuote(s, { ...providers, crypto: "yahoo" })),
  );
  return out.filter((q): q is Quote => q !== null);
}

export const RANGES = {
  "1H": ["1d", "1m"],
  "1D": ["1d", "5m"],
  "1W": ["5d", "30m"],
  "1M": ["1mo", "1d"],
  "3M": ["3mo", "1d"],
  "6M": ["6mo", "1d"],
  YTD: ["ytd", "1d"],
  "1Y": ["1y", "1d"],
  "2Y": ["2y", "1wk"],
  "5Y": ["5y", "1wk"],
  ALL: ["max", "1wk"],
} as const;
export type RangeKey = keyof typeof RANGES;

export async function getHistory(
  symbol: string,
  range: RangeKey,
  providers: DataProviders = DEFAULT_PROVIDERS,
): Promise<{ t: number; v: number }[]> {
  if (FIAT.has(symbol) || symbol.startsWith("erc20:")) return [];
  if (providers.crypto === "coingecko" && isCryptoSymbol(symbol)) {
    const pts = await coinGeckoHistory(symbol, range);
    if (pts.length > 1) return pts;
  }
  const [r, i] = RANGES[range];
  const res = await chart(symbol, r, i);
  if (!res?.timestamp) return [];
  const rate = await fxToUsd(res.meta.currency ?? "USD");
  const closes = res.indicators.quote[0]?.close ?? [];
  let pts = res.timestamp
    .map((t, idx) => ({ t: t * 1000, v: (closes[idx] ?? NaN) * rate }))
    .filter((p) => Number.isFinite(p.v));
  if (range === "1H") pts = pts.slice(-60);
  return pts;
}

export interface SearchHit {
  symbol: string;
  name: string;
  type: string;
  exchange: string;
}

function safeUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function plainText(value: string | undefined): string {
  return (value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

export async function search(q: string): Promise<{ hits: SearchHit[]; news: AssetNews[] }> {
  return cached(`s:${q}`, 120_000, async () => {
    try {
      const r = await fetch(
        `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=12&newsCount=8`,
        { headers: UA },
      );
      if (!r.ok) return { hits: [], news: [] };
      const j = (await r.json()) as {
        quotes?: {
          symbol?: string;
          shortname?: string;
          longname?: string;
          quoteType?: string;
          exchDisp?: string;
        }[];
        news?: {
          title?: string;
          publisher?: string;
          link?: string;
          providerPublishTime?: number;
          thumbnail?: { resolutions?: { url: string }[] };
        }[];
      };
      const hits = (j.quotes ?? [])
        .filter(
          (x) =>
            x.symbol &&
            ["EQUITY", "ETF", "CRYPTOCURRENCY", "INDEX", "MUTUALFUND"].includes(x.quoteType ?? ""),
        )
        .map((x) => ({
          symbol: x.symbol!,
          name: x.longname ?? x.shortname ?? x.symbol!,
          type: x.quoteType ?? "",
          exchange: x.exchDisp ?? "",
        }));
      const news = (j.news ?? [])
        .filter((n) => n.title && safeUrl(n.link))
        .map((n) => {
          const item: AssetNews = {
            title: n.title!,
            publisher: n.publisher ?? "",
            link: safeUrl(n.link)!,
            time: (n.providerPublishTime ?? 0) * 1000,
          };
          const th = safeUrl(n.thumbnail?.resolutions?.[0]?.url);
          if (th) item.thumb = th;
          return item;
        });
      return { hits, news };
    } catch {
      return { hits: [], news: [] };
    }
  });
}

interface CoinGeckoDetails {
  name?: string;
  description?: { en?: string };
  market_cap_rank?: number;
  links?: {
    homepage?: string[];
    whitepaper?: string;
    official_forum_url?: string[];
    subreddit_url?: string;
    twitter_screen_name?: string;
    facebook_username?: string;
    repos_url?: { github?: string[] };
  };
  market_data?: {
    market_cap?: { usd?: number };
    market_cap_change_percentage_24h?: number;
    total_volume?: { usd?: number };
    high_24h?: { usd?: number };
    low_24h?: { usd?: number };
    circulating_supply?: number;
    ath?: { usd?: number };
    atl?: { usd?: number };
  };
}

export function bestCoinMatch<
  T extends { name?: string; symbol?: string; market_cap_rank?: number | null },
>(coins: T[], ticker: string, name: string): T | undefined {
  const matches = coins.filter(
    (coin) =>
      coin.symbol?.toLowerCase() === ticker.toLowerCase() ||
      coin.name?.toLowerCase() === name.toLowerCase(),
  );
  return (
    [...matches].sort(
      (a, b) =>
        (a.market_cap_rank ?? Number.MAX_SAFE_INTEGER) -
        (b.market_cap_rank ?? Number.MAX_SAFE_INTEGER),
    )[0] ?? coins[0]
  );
}

async function coinGeckoDetails(name: string, symbol: string): Promise<CoinGeckoDetails | null> {
  return cached(`cg:${name}:${symbol}`, 10 * 60_000, async () => {
    try {
      const ticker = symbol.replace(/-USD$/i, "").toLowerCase();
      const searchResponse = await cgFetch(`/search?query=${encodeURIComponent(ticker)}`);
      if (!searchResponse.ok) return null;
      const found = (await searchResponse.json()) as {
        coins?: { id: string; name?: string; symbol?: string; market_cap_rank?: number | null }[];
      };
      const coin = bestCoinMatch(found.coins ?? [], ticker, name);
      if (!coin) return null;
      const response = await cgFetch(
        `/coins/${encodeURIComponent(coin.id)}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`,
      );
      return response.ok ? ((await response.json()) as CoinGeckoDetails) : null;
    } catch {
      return null;
    }
  });
}

const emptyMarket = (): AssetMarketData => ({
  rank: null,
  marketCapUsd: null,
  marketCapChangePct: null,
  low24hUsd: null,
  high24hUsd: null,
  volume24hUsd: null,
  volume24hUnits: null,
  circulatingSupply: null,
  low52wUsd: null,
  high52wUsd: null,
});

export async function getAssetDetails(
  symbol: string,
  name: string,
  assetType: AssetType,
): Promise<AssetDetails> {
  const market = emptyMarket();
  if (symbol.startsWith("erc20:")) return { news: [], market, profile: null };
  let profile: AssetProfile | null = null;
  const [chartResult, newsResult, coin] = await Promise.all([
    chart(symbol, "1d", "1d"),
    search(name || symbol),
    assetType === "CRYPTO" ? coinGeckoDetails(name, symbol) : Promise.resolve(null),
  ]);
  const meta = chartResult?.meta;
  const rate = await fxToUsd(meta?.currency ?? "USD");
  if (meta?.marketCap !== undefined) market.marketCapUsd = meta.marketCap * rate;
  if (meta?.regularMarketDayLow !== undefined) market.low24hUsd = meta.regularMarketDayLow * rate;
  if (meta?.regularMarketDayHigh !== undefined)
    market.high24hUsd = meta.regularMarketDayHigh * rate;
  if (meta?.regularMarketVolume !== undefined) market.volume24hUnits = meta.regularMarketVolume;
  if (meta?.fiftyTwoWeekLow !== undefined) market.low52wUsd = meta.fiftyTwoWeekLow * rate;
  if (meta?.fiftyTwoWeekHigh !== undefined) market.high52wUsd = meta.fiftyTwoWeekHigh * rate;
  if (coin) {
    const data = coin.market_data;
    market.rank = coin.market_cap_rank ?? null;
    market.marketCapUsd = data?.market_cap?.usd ?? market.marketCapUsd;
    market.marketCapChangePct = data?.market_cap_change_percentage_24h ?? null;
    market.low24hUsd = data?.low_24h?.usd ?? market.low24hUsd;
    market.high24hUsd = data?.high_24h?.usd ?? market.high24hUsd;
    market.volume24hUsd = data?.total_volume?.usd ?? null;
    market.volume24hUnits = null;
    market.circulatingSupply = data?.circulating_supply ?? null;
    market.low52wUsd = market.low52wUsd ?? data?.atl?.usd ?? null;
    market.high52wUsd = market.high52wUsd ?? data?.ath?.usd ?? null;
    const links: { label: string; url: string }[] = [];
    const addLink = (label: string, value: string | undefined) => {
      const url = safeUrl(value);
      if (url && !links.some((link) => link.url === url)) links.push({ label, url });
    };
    addLink("Website", coin.links?.homepage?.[0]);
    addLink("Whitepaper", coin.links?.whitepaper);
    addLink("Blog / forum", coin.links?.official_forum_url?.[0]);
    addLink(
      "X (Twitter)",
      coin.links?.twitter_screen_name
        ? `https://twitter.com/${coin.links.twitter_screen_name}`
        : undefined,
    );
    addLink(
      "Facebook",
      coin.links?.facebook_username
        ? `https://facebook.com/${coin.links.facebook_username}`
        : undefined,
    );
    addLink("Reddit", coin.links?.subreddit_url);
    addLink("GitHub", coin.links?.repos_url?.github?.[0]);
    profile = { description: plainText(coin.description?.en), links };
  }
  let news = newsResult.news;
  if (news.length === 0 && coin?.name && coin.name !== name) news = (await search(coin.name)).news;
  if (news.length === 0 && name !== symbol)
    news = (await search(symbol.replace(/-USD$/i, ""))).news;
  return { news, market, profile };
}

// ---------- CoinGecko crypto feed ----------
/** CoinGecko request using COINGECKO_API_KEY when set: Demo key first, then Pro host for paid keys. */
async function cgFetch(path: string): Promise<Response> {
  const key = process.env["COINGECKO_API_KEY"];
  if (!key) return fetch(`https://api.coingecko.com/api/v3${path}`, { headers: UA });
  const demo = await fetch(`https://api.coingecko.com/api/v3${path}`, {
    headers: { ...UA, "x-cg-demo-api-key": key },
  });
  if (![400, 401, 403].includes(demo.status)) return demo;
  return fetch(`https://pro-api.coingecko.com/api/v3${path}`, {
    headers: { ...UA, "x-cg-pro-api-key": key },
  });
}
/** Tickers that collide with older coins on other feeds; resolved directly. */
export const COINGECKO_IDS: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  USDC: "usd-coin",
  USDT: "tether",
  ARB: "arbitrum",
  SOL: "solana",
  XRP: "ripple",
  BNB: "binancecoin",
  ADA: "cardano",
  DOGE: "dogecoin",
  DOT: "polkadot",
  AVAX: "avalanche-2",
  MATIC: "matic-network",
  POL: "polygon-ecosystem-token",
  LINK: "chainlink",
  OP: "optimism",
  SUI: "sui",
  PEPE: "pepe",
  LTC: "litecoin",
  ATOM: "cosmos",
  NEAR: "near",
  TRX: "tron",
  SGB: "songbird",
  FLR: "flare-networks",
  UNI: "uniswap",
  APT: "aptos",
  ZK: "zksync",
};

export function coinGeckoRangeDays(range: RangeKey): string {
  const map: Record<RangeKey, string> = {
    "1H": "1",
    "1D": "1",
    "1W": "7",
    "1M": "30",
    "3M": "90",
    "6M": "180",
    YTD: "",
    "1Y": "365",
    "2Y": "730",
    "5Y": "1825",
    ALL: "max",
  };
  if (range === "YTD") {
    const start = Date.UTC(new Date().getUTCFullYear(), 0, 1);
    return String(Math.max(1, Math.ceil((Date.now() - start) / 86_400_000)));
  }
  return map[range];
}

/** Ticker → id for the 500 largest coins in two calls, so most holdings skip a per-coin search. */
async function coinGeckoTopIds(): Promise<Map<string, string>> {
  return cached("cgtop", 24 * 3600_000, async () => {
    const map = new Map<string, string>();
    for (const page of [1, 2]) {
      try {
        const r = await cgFetch(
          `/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=${page}`,
        );
        if (!r.ok) break;
        for (const c of (await r.json()) as { id: string; symbol?: string }[]) {
          const t = c.symbol?.toUpperCase();
          if (t && !map.has(t)) map.set(t, c.id);
        }
      } catch {
        break;
      }
    }
    return map;
  });
}

async function coinGeckoId(symbol: string): Promise<string | null> {
  const ticker = symbol.replace(/-USD$/i, "").toUpperCase();
  if (COINGECKO_IDS[ticker]) return COINGECKO_IDS[ticker];
  const top = (await coinGeckoTopIds()).get(ticker);
  if (top) return top;
  return cached(`cgid:${ticker}`, 24 * 3600_000, async () => {
    try {
      const r = await cgFetch(`/search?query=${encodeURIComponent(ticker)}`);
      if (!r.ok) return null;
      const j = (await r.json()) as {
        coins?: { id: string; name?: string; symbol?: string; market_cap_rank?: number | null }[];
      };
      const exact = (j.coins ?? []).filter((c) => c.symbol?.toUpperCase() === ticker);
      return bestCoinMatch(exact, ticker, "")?.id ?? null;
    } catch {
      return null;
    }
  });
}

async function coinGeckoQuotes(symbols: string[]): Promise<Map<string, Quote>> {
  const out = new Map<string, Quote>();
  if (symbols.length === 0) return out;
  const ids = new Map<string, string>();
  await Promise.all(
    symbols.map(async (s) => {
      const id = await coinGeckoId(s);
      if (id) ids.set(id, s);
    }),
  );
  if (ids.size === 0) return out;
  const key = [...ids.keys()].sort().join(",");
  const rows = await cached(`cgq:${key}`, 60_000, async () => {
    try {
      const r = await cgFetch(
        `/coins/markets?vs_currency=usd&ids=${encodeURIComponent(key)}&sparkline=true&per_page=250`,
      );
      if (!r.ok) return null;
      return (await r.json()) as {
        id: string;
        name?: string;
        current_price?: number | null;
        price_change_24h?: number | null;
        price_change_percentage_24h?: number | null;
        sparkline_in_7d?: { price?: number[] };
      }[];
    } catch {
      return null;
    }
  });
  for (const row of rows ?? []) {
    const symbol = ids.get(row.id);
    const price = row.current_price;
    if (!symbol || typeof price !== "number") continue;
    const spark = (row.sparkline_in_7d?.price ?? []).slice(-24);
    out.set(symbol, {
      symbol,
      name: row.name ?? symbol,
      currency: "USD",
      price,
      priceUsd: price,
      change: row.price_change_24h ?? 0,
      changePct: row.price_change_percentage_24h ?? 0,
      spark,
    });
  }
  return out;
}

async function coinGeckoHistory(
  symbol: string,
  range: RangeKey,
): Promise<{ t: number; v: number }[]> {
  const id = await coinGeckoId(symbol);
  if (!id) return [];
  const days = coinGeckoRangeDays(range);
  const pts = await cached(
    `cgh:${id}:${days}`,
    range === "1H" || range === "1D" ? 60_000 : 10 * 60_000,
    async () => {
      try {
        const r = await cgFetch(
          `/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=${days}`,
        );
        if (!r.ok) return [];
        const j = (await r.json()) as { prices?: [number, number][] };
        return (j.prices ?? []).filter((p) => Number.isFinite(p[1])).map(([t, v]) => ({ t, v }));
      } catch {
        return [];
      }
    },
  );
  return range === "1H" ? pts.filter((p) => p.t >= Date.now() - 3600_000) : pts;
}
