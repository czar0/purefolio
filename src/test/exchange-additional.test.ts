import { describe, expect, it, vi } from "vitest";
import { createHmac, createHash } from "node:crypto";
import { signAdditionalExchange, signedBalanceSchema } from "@/lib/exchange-api";
import { parseExchangeBalances, readSignedExchangeBalances } from "@/lib/exchange-balances.server";
import type { LiveExchange } from "@/lib/exchange-providers";

const now = 1798010400000;
const stamp = String(now);
const key = "test-key";
const secret = "test-secret";
const passphrase = "test-passphrase";
const hmac = (s: string, encoding: "hex" | "base64" = "hex", hash = "sha256") => createHmac(hash, secret).update(s).digest(encoding);
const samples: { provider: Exclude<LiveExchange, "kraken" | "binance">; url: string; header: string; raw: unknown }[] = [
  { provider: "binance-us", url: "https://api.binance.us/api/v3/account", header: "X-MBX-APIKEY", raw: { balances: [{ asset: "BTC", free: "1", locked: "0.25" }, { asset: "EUR", free: "10", locked: "0" }] } },
  { provider: "mexc", url: "https://api.mexc.com/api/v3/account", header: "X-MEXC-APIKEY", raw: { balances: [{ asset: "BTC", free: "1", locked: "0.25", available: "999" }] } },
  { provider: "kucoin", url: "https://api.kucoin.com/api/v1/accounts", header: "KC-API-KEY", raw: { code: "200000", data: [{ currency: "BTC", type: "main", balance: "1", available: "0.5", holds: "0.5" }, { currency: "BTC", type: "trade", balance: "0.25" }, { currency: "BTC", type: "margin", balance: "999" }] } },
  { provider: "okx", url: "https://www.okx.com/api/v5/asset/balances", header: "OK-ACCESS-KEY", raw: { funding: { code: "0", data: [{ ccy: "BTC", bal: "1", availBal: "0.9", frozenBal: "0.1" }] }, trading: { code: "0", data: [{ details: [{ ccy: "BTC", cashBal: "0.25", eq: "999" }] }] } } },
  { provider: "gate", url: "https://api.gateio.ws/api/v4/spot/accounts", header: "KEY", raw: [{ currency: "BTC", available: "1", locked: "0.25" }] },
  { provider: "bitget", url: "https://api.bitget.com/api/v2/spot/account/assets?assetType=all", header: "ACCESS-KEY", raw: { code: "00000", data: [{ coin: "btc", available: "1", frozen: "0.2", locked: "0.05", limitAvailable: "999" }] } },
  { provider: "bitvavo", url: "https://api.bitvavo.com/v2/balance", header: "Bitvavo-Access-Key", raw: [{ symbol: "BTC", available: "1", inOrder: "0.25" }] },
  { provider: "poloniex", url: "https://api.poloniex.com/accounts/balances", header: "key", raw: [{ accountType: "SPOT", balances: [{ currency: "BTC", available: "1", hold: "0.25" }] }] },
];

describe("Additional on-device exchange signatures", () => {
  it.each(["binance-us", "mexc"] as const)("signs %s account query", async p => {
    expect(await signAdditionalExchange(p, key, secret, "", now)).toMatchObject({ payload: `timestamp=${stamp}&recvWindow=10000`, signature: hmac(`timestamp=${stamp}&recvWindow=10000`) });
  });
  it("signs KuCoin request and encrypts passphrase independently", async () => {
    const signed = await signAdditionalExchange("kucoin", key, secret, passphrase, now);
    expect(signed).toMatchObject({ signature: hmac(stamp + "GET/api/v1/accounts", "base64"), passphrase: hmac(passphrase, "base64") });
    expect(JSON.stringify(signed)).not.toContain(passphrase);
  });
  it("signs both OKX account scopes with the same ISO timestamp", async () => {
    const iso = new Date(now).toISOString();
    expect(await signAdditionalExchange("okx", key, secret, passphrase, now)).toMatchObject({ payload: iso, signature: hmac(iso + "GET/api/v5/asset/balances", "base64"), tradingSignature: hmac(iso + "GET/api/v5/account/balance", "base64") });
  });
  it("signs Bitget exact query", async () => {
    expect(await signAdditionalExchange("bitget", key, secret, passphrase, now)).toMatchObject({ signature: hmac(stamp + "GET/api/v2/spot/account/assets?assetType=all", "base64") });
  });
  it("signs Gate with seconds, empty SHA512 body hash and newlines", async () => {
    const secs = String(Math.floor(now / 1000));
    expect(await signAdditionalExchange("gate", key, secret, "", now)).toMatchObject({ payload: secs, signature: hmac(`GET\n/api/v4/spot/accounts\n\n${createHash("sha512").update("").digest("hex")}\n${secs}`, "hex", "sha512") });
  });
  it("signs Bitvavo with the v2 path", async () => {
    expect(await signAdditionalExchange("bitvavo", key, secret, "", now)).toMatchObject({ signature: hmac(stamp + "GET/v2/balance") });
  });
  it("signs Poloniex timestamp parameter, without sending it as a query", async () => {
    expect(await signAdditionalExchange("poloniex", key, secret, "", now)).toMatchObject({ signature: hmac(`GET\n/accounts/balances\nsignTimestamp=${stamp}`, "base64") });
  });
  it.each(["kucoin", "okx", "bitget"] as const)("requires %s passphrase", async p => {
    await expect(signAdditionalExchange(p, key, secret, "", now)).rejects.toThrow("API passphrase");
  });
});

describe("Additional read-only balance relays", () => {
  for (const sample of samples) {
    it(`${sample.provider} totals only documented balance fields`, () => {
      expect(parseExchangeBalances(sample.provider, sample.raw)).toEqual([{ ticker: "BTC", symbol: "BTC-USD", name: "BTC", amount: 1.25 }]);
    });
    it(`${sample.provider} rejects malformed and incomplete responses`, () => {
      expect(() => parseExchangeBalances(sample.provider, {})).toThrow();
      const malformed = JSON.parse(JSON.stringify(sample.raw).replace('"1"', '"not-a-number"'));
      expect(() => parseExchangeBalances(sample.provider, malformed)).toThrow();
    });
    it(`${sample.provider} enforces the fixed endpoint, headers and no secret`, async () => {
      const signed = await signAdditionalExchange(sample.provider, key, secret, passphrase, now);
      expect(signedBalanceSchema.safeParse(signed).success).toBe(true);
      for (const extra of [{ apiSecret: secret }, { url: "https://example.com" }, { method: "POST" }, { headers: {} }]) {
        expect(signedBalanceSchema.safeParse({ ...signed, ...extra }).success).toBe(false);
      }
      expect(signedBalanceSchema.safeParse({ ...signed, payload: "symbol=BTCUSDT&type=BUY" }).success).toBe(false);
      const okx = sample.raw as { funding: unknown; trading: unknown };
      const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(JSON.stringify(sample.provider === "okx" ? okx.funding : sample.raw)));
      if (sample.provider === "okx") fetcher.mockResolvedValueOnce(new Response(JSON.stringify(okx.trading)));
      try {
        expect(await readSignedExchangeBalances(signed)).toMatchObject({ ok: true, balances: [{ ticker: "BTC", amount: 1.25 }] });
        const call = fetcher.mock.calls[0];
        expect(call?.[0]).toEqual(sample.provider === "mexc" || sample.provider === "binance-us" ? `${sample.url}?${signed.payload}&signature=${signed.signature}` : sample.url);
        expect(call?.[1]).toMatchObject({ method: "GET", redirect: "error", headers: { [sample.header]: key } });
        expect(JSON.stringify(fetcher.mock.calls)).not.toContain(secret);
        if (sample.provider === "kucoin") expect(call?.[1]?.headers).toMatchObject({ "KC-API-KEY-VERSION": "2", "KC-API-PASSPHRASE": hmac(passphrase, "base64") });
        if (sample.provider === "okx") expect(fetcher.mock.calls[1]?.[0]).toBe("https://www.okx.com/api/v5/account/balance");
      } finally { fetcher.mockRestore(); }
    });
    it(`${sample.provider} never converts an API error into an empty balance list`, async () => {
      const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ code: "401", privateData: "do-not-show" }), { status: 401 }));
      try {
        const result = await readSignedExchangeBalances(await signAdditionalExchange(sample.provider, key, secret, passphrase, now));
        expect(result.ok).toBe(false);
        expect(JSON.stringify(result)).not.toContain("do-not-show");
      } finally { fetcher.mockRestore(); }
    });
  }
  it("fails the whole OKX snapshot if trading fails after funding succeeds", async () => {
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(JSON.stringify({ code: "0", data: [{ ccy: "BTC", bal: "1" }] }))).mockResolvedValueOnce(new Response(JSON.stringify({ code: "50105", msg: "private detail" })));
    try {
      expect(await readSignedExchangeBalances(await signAdditionalExchange("okx", key, secret, passphrase, now))).toEqual({ ok: false, error: "The exchange rejected the API passphrase. Check it in Exchange Keys." });
    } finally { fetcher.mockRestore(); }
  });
  it("retains explicit zero balances", () => {
    expect(parseExchangeBalances("bitvavo", [{ symbol: "BTC", available: "0", inOrder: "0" }])).toMatchObject([{ amount: 0 }]);
  });
  it("rejects negative balances instead of removing existing holdings", () => {
    expect(() => parseExchangeBalances("poloniex", [{ accountType: "SPOT", balances: [{ currency: "BTC", available: "-1", hold: "0" }] }])).toThrow();
  });
});
