import type { AssetType, Transaction, Way } from "./types";
import { WAYS } from "./portfolio-tools";

export type Row = Record<string, unknown>;
export type ImportedTx = Omit<Transaction, "id" | "updatedAt" | "portfolioId">;

const FIATS = new Set([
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

function num(v: unknown): number | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : undefined;
}
function str(v: unknown): string | undefined {
  if (v === null || v === undefined) return undefined;
  const s = String(v).trim();
  return s === "" ? undefined : s;
}

/** "XRP (XRP)" -> { ticker: "XRP", name: "XRP" }; "SGB* (Songbird)" -> SGB / Songbird */
export function parseCurrencyName(raw: string): { ticker: string; name: string } {
  const m = /^(.*?)\s*\((.*)\)\s*$/.exec(raw);
  const ticker = (m?.[1] ?? raw).replace(/\*/g, "").trim().toUpperCase();
  const name = (m?.[2] ?? raw).trim();
  return { ticker, name: name || ticker };
}

export function marketSymbol(ticker: string, type: AssetType): string {
  if (type === "CRYPTO") return `${ticker}-USD`;
  if (type === "FIAT") return ticker;
  return ticker;
}

function mapType(raw: string | undefined, ticker: string): AssetType {
  const t = (raw ?? "").toUpperCase();
  if (t === "CRYPTO") return "CRYPTO";
  if (t === "STOCK" || t === "EQUITY") return "STOCK";
  if (t === "ETF" || t === "FUND") return "ETF";
  if (t === "INDEX") return "INDEX";
  if (t === "FIAT" || t === "CURRENCY" || FIATS.has(ticker)) return "FIAT";
  if (!t && ticker === "USDC") return "CRYPTO";
  return "OTHER";
}

export interface ParseResult {
  txs: ImportedTx[];
  skipped: number;
}

/** Keep every transfer; own-wallet recipients stay inside the portfolio. */
function transferDirection(r: Row, amount: number): NonNullable<Transaction["transferDirection"]> {
  const endpoint = (value: unknown) =>
    str(value)
      ?.toUpperCase()
      .replace(/[\s_]+/g, "_");
  const from = endpoint(r["Sent/Received from"]);
  const to = endpoint(r["Sent to"]);
  if (to === "MY_WALLET") return "INTERNAL";
  const exchange = endpoint(r["Exchange"]);
  const owned = (v: string | undefined) =>
    v === "MY_WALLET" || v === "EXCHANGE" || (exchange !== undefined && v === exchange);
  if (owned(from) && owned(to)) return "INTERNAL";
  const explicit = str(r["Transfer direction"])?.toUpperCase();
  if (explicit === "IN" || explicit === "OUT" || explicit === "INTERNAL") return explicit;
  if (amount < 0) return "OUT";
  if (owned(from) && (!to || to === "OTHER")) return "OUT";
  if (owned(to) && (!from || from === "OTHER")) return "IN";
  return "IN";
}

/** Reimport repairs asset identity and wallet metadata, preserving ids and user edits. */
export function preparePortfolioImport(txs: ImportedTx[], existing: Transaction[]) {
  const byKey = new Map(
    existing.filter((t) => !t.deleted && t.importKey).map((t) => [t.importKey, t]),
  );
  const fresh: ImportedTx[] = [];
  const repaired: Transaction[] = [];
  for (const tx of txs) {
    const old = tx.importKey ? byKey.get(tx.importKey) : undefined;
    if (!old) {
      // Earlier imports stored some dividends as deposits; convert them in place instead of duplicating.
      const legacy =
        tx.way === "DIVIDEND" || tx.way === "AUTO_DIVIDEND"
          ? existing.find(
              (t) =>
                !t.deleted &&
                t.way === "DEPOSIT" &&
                t.date === tx.date &&
                t.ticker === tx.ticker &&
                Math.abs(t.amount - tx.amount) < 1e-9 &&
                !repaired.some((r) => r.id === t.id),
            )
          : undefined;
      if (!legacy) {
        fresh.push(tx);
        continue;
      }
      const corrected: Transaction = { ...legacy, way: tx.way };
      delete corrected.transferFrom;
      delete corrected.transferTo;
      if (tx.transferFrom) corrected.transferFrom = tx.transferFrom;
      if (tx.transferTo) corrected.transferTo = tx.transferTo;
      if (tx.importKey) corrected.importKey = tx.importKey;
      repaired.push(corrected);
      continue;
    }
    const repairIdentity =
      old.assetType === "OTHER" && tx.assetType !== "OTHER" && old.ticker === tx.ticker;
    const repairTransfer =
      old.way === "TRANSFER" &&
      tx.transferDirection &&
      (old.transferDirection !== tx.transferDirection ||
        old.transferFrom !== tx.transferFrom ||
        old.transferTo !== tx.transferTo);
    const repairDividend =
      (old.way === "DIVIDEND" || old.way === "AUTO_DIVIDEND") &&
      (old.transferFrom !== tx.transferFrom || old.transferTo !== tx.transferTo);
    if (repairIdentity || repairTransfer || repairDividend) {
      const corrected = { ...old };
      if (repairIdentity) {
        corrected.assetType = tx.assetType;
        corrected.symbol = tx.symbol;
      }
      if (repairTransfer && tx.transferDirection) {
        corrected.transferDirection = tx.transferDirection;
      }
      if (repairTransfer || repairDividend) {
        delete corrected.transferFrom;
        delete corrected.transferTo;
        if (tx.transferFrom) corrected.transferFrom = tx.transferFrom;
        if (tx.transferTo) corrected.transferTo = tx.transferTo;
      }
      repaired.push(corrected);
    }
  }
  return { fresh, repaired };
}

/** Converts rows of a portfolio export (first sheet, header row) into transactions. */
export function parsePortfolioRows(rows: Row[]): ParseResult {
  const txs: ImportedTx[] = [];
  let skipped = 0;
  const knownTypes = new Map<string, AssetType>();
  for (const r of rows) {
    const base = str(r["Base currency (name)"]);
    if (!base) continue;
    const { ticker } = parseCurrencyName(base);
    const type = mapType(str(r["Base type"]), ticker);
    if (type !== "OTHER") knownTypes.set(ticker, type);
  }
  for (const r of rows) {
    const rawWay = str(r["Way"])?.toUpperCase().replace(/\s+/g, "_");
    const way = (
      rawWay === "WITHDRAWAL"
        ? "WITHDRAW"
        : rawWay === "DIVIDENDS"
          ? "DIVIDEND"
          : rawWay === "AUTO_DIVIDENDS"
            ? "AUTO_DIVIDEND"
            : rawWay === "TRANSFER_IN" || rawWay === "TRANSFER_OUT"
              ? "TRANSFER"
              : rawWay
    ) as Way | undefined;
    const base = str(r["Base currency (name)"]);
    const amount = num(r["Base amount"]);
    const dateRaw = str(r["Date"]);
    const date = dateRaw ? new Date(dateRaw) : undefined;
    if (
      !way ||
      !WAYS.includes(way) ||
      !base ||
      amount === undefined ||
      !date ||
      Number.isNaN(date.getTime())
    ) {
      skipped++;
      continue;
    }
    const { ticker, name } = parseCurrencyName(base);
    const baseType = str(r["Base type"]);
    const assetType = baseType
      ? mapType(baseType, ticker)
      : (knownTypes.get(ticker) ?? mapType(baseType, ticker));
    const fee = str(r["Fee currency (name)"]);
    const tx: ImportedTx = {
      date: date.toISOString(),
      way,
      symbol: marketSymbol(ticker, assetType),
      ticker,
      name,
      assetType,
      amount: Math.abs(amount),
    };
    const qa = num(r["Quote amount"]);
    const qc = str(r["Quote currency"]);
    const fa = num(r["Fee amount"]);
    const ex = str(r["Exchange"]);
    const notes = str(r["Notes"]);
    if (qa !== undefined) tx.quoteAmount = Math.abs(qa);
    if (qc) tx.quoteCurrency = parseCurrencyName(qc).ticker;
    if (fa !== undefined) tx.feeAmount = Math.abs(fa);
    if (fee) tx.feeCurrency = parseCurrencyName(fee).ticker;
    if (ex) tx.exchange = ex;
    if (notes) tx.notes = notes;
    if (way === "TRANSFER") {
      const direction = transferDirection(
        {
          ...r,
          ...(!r["Transfer direction"] && (rawWay === "TRANSFER_IN" || rawWay === "TRANSFER_OUT")
            ? { "Transfer direction": rawWay === "TRANSFER_IN" ? "IN" : "OUT" }
            : {}),
        },
        amount,
      );
      tx.transferDirection = direction;
    }
    if (way === "TRANSFER" || way === "DIVIDEND" || way === "AUTO_DIVIDEND") {
      const from = str(r["Sent/Received from"]),
        to = str(r["Sent to"]);
      if (from) tx.transferFrom = from;
      if (to) tx.transferTo = to;
    }
    tx.importKey = [tx.date, way, ticker, amount, qa ?? "", qc ?? "", ex ?? ""].join("|");
    txs.push(tx);
  }
  return { txs, skipped };
}
