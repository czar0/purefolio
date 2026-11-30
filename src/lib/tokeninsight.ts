import type { AnalystRating } from "./types";

export function tokenInsightSlug(symbol: string, name: string) {
  const known: Record<string, string> = {
    ETH: "ethereum",
    BTC: "bitcoin",
    BNB: "binance-coin",
    SOL: "solana",
    XRP: "xrp",
    DOGE: "dogecoin",
    ADA: "cardano",
    AVAX: "avalanche",
    DOT: "polkadot",
    USDC: "usd-coin",
    USDT: "tether",
  };
  return (
    known[symbol.replace(/-USD$/i, "").toUpperCase()] ??
    name
      .toLowerCase()
      .replace(/\s+usd$/i, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
  );
}

/** Parse only the rating section, never ticker-bar prices or unrelated coin scores. */
export function parseTokenInsightRating(text: string, url: string): AnalystRating | null {
  const normalized = text.replace(/\s+/g, " ");
  const scoreMatch = /Rating Score:\s*([\d.]+)\s*\/100/.exec(normalized);
  if (!scoreMatch?.[1]) return null;
  const score = Number(scoreMatch[1]);
  if (!Number.isFinite(score) || score < 0 || score > 100) return null;
  const section = normalized.slice(
    Math.max(0, (scoreMatch.index ?? 0) - 350),
    (scoreMatch.index ?? 0) + 1200,
  );
  const grade =
    /Rating\s*(AAA|AA|A|BBB|BB|B|CCC|CC|C|D)([+-]?)\s*(Stable|Positive|Negative|Developing)/.exec(
      section,
    );
  const labels = [
    "Underlying Technology & Security",
    "Token Performance",
    "Ecosystem Development",
    "Team, Partners & Investors",
    "Token Economics",
    "Roadmap & Progress",
  ];
  const breakdown = labels.flatMap((label) => {
    const start = section.indexOf(label);
    const value =
      start >= 0
        ? /([\d.]+)\s*%/.exec(section.slice(start + label.length, start + label.length + 30))?.[1]
        : undefined;
    const number = value === undefined ? NaN : Number(value);
    return Number.isFinite(number) && number >= 0 && number <= 100
      ? [{ label, score: number }]
      : [];
  });
  return {
    score,
    grade: grade ? `${grade[1]}${grade[2] ?? ""}` : null,
    outlook: grade?.[3] ?? null,
    reviewDate: /Last Rating Review:\s*([A-Za-z]+\s+\d{1,2},\s+\d{4})/.exec(section)?.[1] ?? null,
    breakdown,
    url,
  };
}
