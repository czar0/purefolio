import { z } from "zod";
import {
  signedBalanceSchema,
  type SignedBalanceRequest,
  type ExchangeResult,
} from "./exchange-api";
import type { LiveExchange } from "./exchange-providers";

const fiat = new Set([
  "USD",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
  "JPY",
  "CHF",
  "NZD",
  "CNY",
  "BRL",
  "TRY",
  "RUB",
  "AED",
  "ARS",
  "PLN",
  "ZAR",
  "UAH",
  "INR",
  "IDR",
  "MXN",
]);
const aliases: Record<string, string> = {
  XXBT: "BTC",
  XBT: "BTC",
  XETH: "ETH",
  ETH2: "ETH",
  XXDG: "DOGE",
  XDG: "DOGE",
  XXRP: "XRP",
  XLTC: "LTC",
  XXLM: "XLM",
  XETC: "ETC",
  XZEC: "ZEC",
  XXMR: "XMR",
  ZUSD: "USD",
  ZEUR: "EUR",
  ZGBP: "GBP",
  ZCAD: "CAD",
  ZAUD: "AUD",
  ZJPY: "JPY",
  ZCHF: "CHF",
};
const quantity = z
  .union([z.string().regex(/^\d+(\.\d+)?$/), z.number()])
  .transform(Number)
  .pipe(z.number().finite().nonnegative());
const tickerSchema = z.string().regex(/^[A-Za-z0-9]+$/);

/** Invalid or partial responses must never be interpreted as an empty account. */
export function parseExchangeBalances(provider: LiveExchange, raw: unknown) {
  let entries: [string, number][];
  switch (provider) {
    case "kraken":
      entries = Object.entries(
        z
          .object({ error: z.array(z.string()).length(0), result: z.record(z.string(), quantity) })
          .parse(raw).result,
      );
      break;
    case "binance":
    case "binance-us":
    case "mexc":
      entries = z
        .object({
          balances: z.array(z.object({ asset: tickerSchema, free: quantity, locked: quantity })),
        })
        .parse(raw)
        .balances.map((b) => [b.asset, b.free + b.locked]);
      break;
    case "kucoin":
      entries = z
        .object({
          code: z.literal("200000"),
          data: z.array(z.object({ currency: tickerSchema, type: z.string(), balance: quantity })),
        })
        .parse(raw)
        .data.filter((b) => b.type === "main" || b.type === "trade")
        .map((b) => [b.currency, b.balance]);
      break;
    case "okx": {
      // Both complete requests are combined by the relay, before reconciliation.
      const result = z
        .object({
          funding: z.object({
            code: z.literal("0"),
            data: z.array(z.object({ ccy: tickerSchema, bal: quantity })),
          }),
          trading: z.object({
            code: z.literal("0"),
            data: z.array(
              z.object({ details: z.array(z.object({ ccy: tickerSchema, cashBal: quantity })) }),
            ),
          }),
        })
        .parse(raw);
      entries = [
        ...result.funding.data.map((b): [string, number] => [b.ccy, b.bal]),
        ...result.trading.data.flatMap((b) =>
          b.details.map((d): [string, number] => [d.ccy, d.cashBal]),
        ),
      ];
      break;
    }
    case "gate":
      entries = z
        .array(z.object({ currency: tickerSchema, available: quantity, locked: quantity }))
        .parse(raw)
        .map((b) => [b.currency, b.available + b.locked]);
      break;
    case "bitget":
      entries = z
        .object({
          code: z.literal("00000"),
          data: z.array(
            z.object({
              coin: tickerSchema,
              available: quantity,
              frozen: quantity,
              locked: quantity,
            }),
          ),
        })
        .parse(raw)
        .data.map((b) => [b.coin, b.available + b.frozen + b.locked]);
      break;
    case "bitvavo":
      entries = z
        .array(z.object({ symbol: tickerSchema, available: quantity, inOrder: quantity }))
        .parse(raw)
        .map((b) => [b.symbol, b.available + b.inOrder]);
      break;
    case "poloniex":
      entries = z
        .array(
          z.object({
            accountType: z.literal("SPOT"),
            balances: z.array(
              z.object({ currency: tickerSchema, available: quantity, hold: quantity }),
            ),
          }),
        )
        .parse(raw)
        .flatMap((b) =>
          b.balances.map((d): [string, number] => [d.currency, d.available + d.hold]),
        );
      break;
  }
  const totals = new Map<string, number>();
  for (const [asset, amount] of entries) {
    const base = provider === "kraken" ? asset.replace(/\.(S|F|B)$/, "") : asset.toUpperCase();
    const ticker = provider === "kraken" ? (aliases[base] ?? base) : base;
    if (fiat.has(ticker)) continue;
    if (!/^[A-Z0-9]+$/.test(ticker)) throw new Error("Unrecognized asset");
    const total = (totals.get(ticker) ?? 0) + amount;
    if (!Number.isFinite(total)) throw new Error("Invalid total");
    totals.set(ticker, total);
  }
  return Array.from(totals, ([ticker, amount]) => ({
    ticker,
    symbol: `${ticker}-USD`,
    name: ticker,
    amount,
  }));
}

function providerError(code: string, status: number) {
  if (/^-2014$/.test(code))
    return "Binance rejected the API-key format. Check that you copied the key correctly and selected the matching Binance service.";
  if (/^-2015$/.test(code))
    return "Binance rejected the key. Check its read permissions and IP restrictions in Binance settings.";
  if (status === 451 || status === 403)
    return "The exchange blocked this request from the hosting region or IP. Check its access restrictions; use CSV import if needed.";
  if (status === 429 || status === 418 || /limit|lockout/i.test(code))
    return "The exchange is limiting requests. Wait before trying again.";
  if (/nonce|1021|timestamp|50102|400002/i.test(code))
    return "Check your device clock. For Kraken, use a dedicated key for this device to avoid nonce conflicts.";
  if (/passphrase|400004|50105/i.test(code))
    return "The exchange rejected the API passphrase. Check it in Exchange Keys.";
  if (/permission|key|400003/i.test(code))
    return "Check your API key, read permissions and IP restrictions in the exchange settings.";
  if (/signature|1022|400005|50113/i.test(code))
    return "The signature was rejected. Check your API secret and use the supported HMAC key type.";
  if (/otp/i.test(code))
    return "Kraken API-key two-factor authentication is not supported. Use a dedicated read-only key without API-key 2FA.";
  return "The exchange could not read balances. Check your read-only key and try again later.";
}

class RelayError extends Error {}

type BalanceHttp = { url: string; headers: Record<string, string>; method?: string; body?: string };
/** No caller-supplied URL, path, method or headers can reach fetch. */
function balanceRequest(data: SignedBalanceRequest): BalanceHttp {
  switch (data.provider) {
    case "kraken":
      return {
        url: "https://api.kraken.com/0/private/Balance",
        method: "POST",
        body: data.payload,
        headers: {
          "API-Key": data.apiKey,
          "API-Sign": data.signature,
          "Content-Type": "application/x-www-form-urlencoded",
        },
      };
    case "binance":
    case "binance-us":
    case "mexc": {
      const host =
        data.provider === "mexc"
          ? "api.mexc.com"
          : data.provider === "binance-us"
            ? "api.binance.us"
            : "api.binance.com";
      return {
        url: `https://${host}/api/v3/account?${data.payload}&signature=${data.signature}`,
        headers: { [data.provider === "mexc" ? "X-MEXC-APIKEY" : "X-MBX-APIKEY"]: data.apiKey },
      };
    }
    case "kucoin":
      return {
        url: "https://api.kucoin.com/api/v1/accounts",
        headers: {
          "KC-API-KEY": data.apiKey,
          "KC-API-SIGN": data.signature,
          "KC-API-TIMESTAMP": data.payload,
          "KC-API-PASSPHRASE": data.passphrase,
          "KC-API-KEY-VERSION": "2",
          "Content-Type": "application/json",
        },
      };
    case "okx":
      return {
        url: "https://www.okx.com/api/v5/asset/balances",
        headers: {
          "OK-ACCESS-KEY": data.apiKey,
          "OK-ACCESS-SIGN": data.signature,
          "OK-ACCESS-TIMESTAMP": data.payload,
          "OK-ACCESS-PASSPHRASE": data.passphrase,
        },
      };
    case "bitget":
      return {
        url: "https://api.bitget.com/api/v2/spot/account/assets?assetType=all",
        headers: {
          "ACCESS-KEY": data.apiKey,
          "ACCESS-SIGN": data.signature,
          "ACCESS-TIMESTAMP": data.payload,
          "ACCESS-PASSPHRASE": data.passphrase,
          "Content-Type": "application/json",
        },
      };
    case "gate":
      return {
        url: "https://api.gateio.ws/api/v4/spot/accounts",
        headers: { KEY: data.apiKey, Timestamp: data.payload, SIGN: data.signature },
      };
    case "bitvavo":
      return {
        url: "https://api.bitvavo.com/v2/balance",
        headers: {
          "Bitvavo-Access-Key": data.apiKey,
          "Bitvavo-Access-Timestamp": data.payload,
          "Bitvavo-Access-Signature": data.signature,
          "Bitvavo-Access-Window": "10000",
        },
      };
    case "poloniex":
      return {
        url: "https://api.poloniex.com/accounts/balances",
        headers: {
          key: data.apiKey,
          signTimestamp: data.payload,
          signature: data.signature,
          signatureMethod: "hmacSHA256",
          signatureVersion: "1",
        },
      };
  }
}

/** Fixed read-only endpoints only. Exchange verifies device signatures. No logs or caching. */
export async function readSignedExchangeBalances(
  input: SignedBalanceRequest,
): Promise<ExchangeResult> {
  const data = signedBalanceSchema.parse(input);
  try {
    const request = balanceRequest(data);
    const send = async (req: BalanceHttp) => {
      const res = await fetch(req.url, {
        method: req.method ?? "GET",
        headers: req.headers,
        ...(req.body ? { body: req.body } : {}),
        signal: AbortSignal.timeout(15000),
        redirect: "error",
      });
      const raw: unknown = await res.json();
      const err = z
        .object({
          error: z.array(z.string()).optional(),
          code: z.union([z.string(), z.number()]).optional(),
          errorCode: z.number().optional(),
          label: z.string().optional(),
        })
        .safeParse(raw);
      const code = err.success
        ? (err.data.error?.join(" ") ??
          String(err.data.code ?? err.data.errorCode ?? err.data.label ?? ""))
        : "";
      const successCodes = ["", "0", "00000", "200000"];
      if (!res.ok || !successCodes.includes(code))
        throw new RelayError(providerError(code, res.status));
      return raw;
    };
    const raw = await send(request);
    if (data.provider === "okx") {
      const trading = await send({
        ...request,
        url: "https://www.okx.com/api/v5/account/balance",
        headers: { ...request.headers, "OK-ACCESS-SIGN": data.tradingSignature },
      });
      return { ok: true, balances: parseExchangeBalances("okx", { funding: raw, trading }) };
    }
    return { ok: true, balances: parseExchangeBalances(data.provider, raw) };
  } catch (error) {
    // Only our own friendly messages are allowed through, never raw provider responses.
    return {
      ok: false,
      error:
        error instanceof RelayError
          ? error.message
          : "The exchange response could not be read. No balances were changed. Try again later.",
    };
  }
}
