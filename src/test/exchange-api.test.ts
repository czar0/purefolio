import { describe, it, expect, vi } from "vitest";
import { createHmac } from "node:crypto";
import { binanceSignature, krakenSignature, signedBalanceSchema } from "@/lib/exchange-api";
import { parseExchangeBalances, readSignedExchangeBalances } from "@/lib/exchange-balances.server";

describe("Read-only exchange API", () => {
  it("matches Kraken's published signature vector", async () => {
    expect(
      await krakenSignature(
        "/0/private/AddOrder",
        "nonce=1616492376594&ordertype=limit&pair=XBTUSD&price=37500&type=buy&volume=1.25",
        "1616492376594",
        "kQH5HW/8p1uGOVjbgWA7FunAmGO8lsSUXNsu3eow76sz84Q18fWxnyRzBHCd3pd5nE9qa99HAZtuZuj6F1huXg==",
      ),
    ).toBe(
      "4/dpxb3iT4tp/ZCVEwSnEsLxx0bqyhLpdfOpc6fn7OR8+UClSV5n9E6aSS8MPtnRfp32bAb0nmbRn6H8ndwLUQ==",
    );
  });
  it("signs Binance HMAC requests", async () => {
    const payload = "timestamp=1797876000000&recvWindow=10000&omitZeroBalances=false";
    expect(await binanceSignature(payload, "test-secret")).toBe(
      createHmac("sha256", "test-secret").update(payload).digest("hex"),
    );
  });
  it("normalizes Kraken buckets without counting fiat as crypto", () => {
    expect(
      parseExchangeBalances("kraken", {
        error: [],
        result: { XXBT: "1.25", XETH: "2", "ETH2.S": "0.5", ZEUR: "500" },
      }),
    ).toEqual([
      { symbol: "BTC-USD", ticker: "BTC", name: "BTC", amount: 1.25 },
      { symbol: "ETH-USD", ticker: "ETH", name: "ETH", amount: 2.5 },
    ]);
  });
  it("counts Binance free plus locked funds, retains zero, excludes fiat", () => {
    expect(
      parseExchangeBalances("binance", {
        balances: [
          { asset: "BTC", free: "1", locked: "0.25" },
          { asset: "ETH", free: "0", locked: "0" },
          { asset: "EUR", free: "5", locked: "0" },
        ],
      }),
    ).toEqual([
      { symbol: "BTC-USD", ticker: "BTC", name: "BTC", amount: 1.25 },
      { symbol: "ETH-USD", ticker: "ETH", name: "ETH", amount: 0 },
    ]);
  });
  it("rejects secrets, arbitrary endpoints and non-balance payloads", () => {
    const data = {
      provider: "binance",
      apiKey: "test",
      signature: "a".repeat(64),
      payload: "timestamp=1797876000000&recvWindow=10000&omitZeroBalances=false",
    };
    expect(signedBalanceSchema.safeParse(data).success).toBe(true);
    expect(signedBalanceSchema.safeParse({ ...data, apiSecret: "secret" }).success).toBe(false);
    expect(signedBalanceSchema.safeParse({ ...data, url: "https://example.com" }).success).toBe(
      false,
    );
    expect(
      signedBalanceSchema.safeParse({ ...data, payload: "symbol=BTCUSDT&type=BUY" }).success,
    ).toBe(false);
  });
  it("only relays a fixed balance request and maps failure without exposing responses", async () => {
    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ code: -2015, msg: "private detail" }), { status: 401 }),
      );
    try {
      const res = await readSignedExchangeBalances({
        provider: "binance",
        apiKey: "test",
        signature: "a".repeat(64),
        payload: "timestamp=1797876000000&recvWindow=10000&omitZeroBalances=false",
      });
      expect(res).toEqual({
        ok: false,
        error:
          "Binance rejected the key. Check its read permissions and IP restrictions in Binance settings.",
      });
      expect(fetcher.mock.calls[0]?.[0]).toMatch(/^https:\/\/api.binance.com\/api\/v3\/account\?/);
      expect(fetcher.mock.calls[0]?.[1]?.method).toBe("GET");
    } finally {
      fetcher.mockRestore();
    }
  });
  it("reads Kraken totals using only its fixed signed balance endpoint", async () => {
    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ error: [], result: { XXBT: "2" } })));
    try {
      const result = await readSignedExchangeBalances({
        provider: "kraken",
        apiKey: "test",
        signature: "a".repeat(86) + "==",
        payload: "nonce=1797876000000",
      });
      expect(result).toMatchObject({ ok: true, balances: [{ ticker: "BTC", amount: 2 }] });
      expect(fetcher.mock.calls[0]?.[0]).toBe("https://api.kraken.com/0/private/Balance");
      expect(fetcher.mock.calls[0]?.[1]?.method).toBe("POST");
      expect(fetcher.mock.calls[0]?.[1]?.body).toBe("nonce=1797876000000");
    } finally {
      fetcher.mockRestore();
    }
  });
  it("rejects malformed balances instead of treating them as zero", () => {
    expect(() =>
      parseExchangeBalances("binance", {
        balances: [{ asset: "BTC", free: "broken", locked: "0" }],
      }),
    ).toThrow();
  });
});
