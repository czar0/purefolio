import { db } from "./db";
import { syncConnection } from "./connection-sync";
import { binanceSignature, krakenSignature, signAdditionalExchange, supportsExchange, type SignedBalanceRequest, type ExchangeResult } from "./exchange-api";
import type { Connection } from "./types";

type ReadExchange = (input: { data: SignedBalanceRequest }) => Promise<ExchangeResult>;
export async function syncExchange(conn: Connection, read: ReadExchange) {
  if (conn.kind !== "EXCHANGE" || !supportsExchange(conn.provider)) throw new Error("Live sync isn't available for this exchange yet.");
  const provider = conn.provider;
  const secret = await db.connectionSecrets.get(conn.id);
  if (!secret?.balanceConsent) throw new Error("Open Exchange Keys to save keys and authorize balance sync on this device.");
  return syncConnection(conn, async () => {
    let data: SignedBalanceRequest;
    if (provider === "kraken") {
      const nonce = await db.transaction("rw", db.connectionSecrets, async () => {
        const keys = (await db.connectionSecrets.toArray()).filter(s => s.apiKey === secret.apiKey);
        const next = Math.max(Date.now(), ...keys.map(s => (s.lastNonce ?? 0) + 1));
        await db.connectionSecrets.update(conn.id, { lastNonce: next });
        return String(next);
      });
      const payload = `nonce=${nonce}`;
      data = { provider: "kraken", apiKey: secret.apiKey, payload, signature: await krakenSignature("/0/private/Balance", payload, nonce, secret.apiSecret) };
    } else if (provider === "binance") {
      const payload = `timestamp=${Date.now()}&recvWindow=10000&omitZeroBalances=false`;
      data = { provider: "binance", apiKey: secret.apiKey, payload, signature: await binanceSignature(payload, secret.apiSecret) };
    }
    else data = await signAdditionalExchange(provider, secret.apiKey, secret.apiSecret, secret.passphrase);
    const result = await read({ data });
    if (!result.ok) return result;
    // These are complete crypto account snapshots: assets previously held but now absent are zero.
    const existing = await db.transactions.where("connectionId").equals(conn.id).toArray();
    const present = new Set(result.balances.map(b => b.symbol));
    for (const row of existing) {
      if (row.deleted || present.has(row.symbol)) continue;
      result.balances.push({ symbol: row.symbol, ticker: row.ticker, name: row.name, amount: 0 });
      present.add(row.symbol);
    }
    return result;
  });
}
