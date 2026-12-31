import { z } from "zod";
import type { WalletBalance } from "./types";

export { supportsExchange } from "./exchange-providers";
const apiKey = z.string().min(1).max(512).regex(/^[A-Za-z0-9_+\/=.-]+$/);
const hex = z.string().regex(/^[a-f0-9]{64}$/);
const base64 = z.string().regex(/^[A-Za-z0-9+/]{43}=$/);
const millis = z.string().regex(/^\d{13}$/);
const passphrase = z.string().min(1).max(512).regex(/^[\x20-\x7e]+$/);
export const signedBalanceSchema = z.discriminatedUnion("provider", [
  z.object({ provider: z.literal("kraken"), apiKey: z.string().min(1).max(512).regex(/^[A-Za-z0-9+/=]+$/), signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/), payload: z.string().regex(/^nonce=\d{13,16}$/) }).strict(),
  z.object({ provider: z.literal("binance"), apiKey: z.string().min(1).max(512).regex(/^[A-Za-z0-9]+$/), signature: z.string().regex(/^[a-f0-9]{64}$/), payload: z.string().regex(/^timestamp=\d{13}&recvWindow=10000&omitZeroBalances=false$/) }).strict(),
  z.object({ provider: z.literal("binance-us"), apiKey, signature: hex, payload: z.string().regex(/^timestamp=\d{13}&recvWindow=10000$/) }).strict(),
  z.object({ provider: z.literal("mexc"), apiKey, signature: hex, payload: z.string().regex(/^timestamp=\d{13}&recvWindow=10000$/) }).strict(),
  z.object({ provider: z.literal("kucoin"), apiKey, signature: base64, payload: millis, passphrase: base64 }).strict(),
  z.object({ provider: z.literal("okx"), apiKey, signature: base64, tradingSignature: base64, payload: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/), passphrase }).strict(),
  z.object({ provider: z.literal("bitget"), apiKey, signature: base64, payload: millis, passphrase }).strict(),
  z.object({ provider: z.literal("gate"), apiKey, signature: z.string().regex(/^[a-f0-9]{128}$/), payload: z.string().regex(/^\d{10}$/) }).strict(),
  z.object({ provider: z.literal("bitvavo"), apiKey, signature: hex, payload: millis }).strict(),
  z.object({ provider: z.literal("poloniex"), apiKey, signature: base64, payload: millis }).strict(),
]);
export type SignedBalanceRequest = z.infer<typeof signedBalanceSchema>;
export type ExchangeResult = { ok: true; balances: WalletBalance[] } | { ok: false; error: string };

/** Web Crypto runs only when the user syncs; no secret leaves the device. */
export async function krakenSignature(path: string, payload: string, nonce: string, secret: string) {
  const encoder = new TextEncoder();
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode(nonce + payload));
  const prefix = encoder.encode(path);
  const message = new Uint8Array(prefix.length + hash.byteLength);
  message.set(prefix); message.set(new Uint8Array(hash), prefix.length);
  const key = await crypto.subtle.importKey("raw", Uint8Array.from(atob(secret), c => c.charCodeAt(0)), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const result = await crypto.subtle.sign("HMAC", key, message);
  return btoa(String.fromCharCode(...new Uint8Array(result)));
}
export async function binanceSignature(payload: string, secret: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const result = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return Array.from(new Uint8Array(result), b => b.toString(16).padStart(2, "0")).join("");
}

export async function hmacSignature(message: string, secret: string, hash: "SHA-256" | "SHA-512" = "SHA-256", format: "hex" | "base64" = "hex") {
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", bytes.encode(secret), { name: "HMAC", hash }, false, ["sign"]);
  const result = new Uint8Array(await crypto.subtle.sign("HMAC", key, bytes.encode(message)));
  return format === "base64" ? btoa(String.fromCharCode(...result)) : Array.from(result, b => b.toString(16).padStart(2, "0")).join("");
}
/** Only signs fixed balance requests; passphrases are included only where the provider requires them. */
export async function signAdditionalExchange(provider: Exclude<import("./exchange-providers").LiveExchange, "kraken" | "binance">, apiKey: string, secret: string, passphrase = "", now = Date.now()): Promise<SignedBalanceRequest> {
  const payload = String(now);
  const sign = (message: string, format: "hex" | "base64" = "hex", hash: "SHA-256" | "SHA-512" = "SHA-256") => hmacSignature(message, secret, hash, format);
  if (["kucoin", "okx", "bitget"].includes(provider) && !passphrase.trim()) throw new Error("Open Exchange Keys and enter your API passphrase.");
  switch (provider) {
    case "binance-us": case "mexc": {
      const query = `timestamp=${payload}&recvWindow=10000`;
      return { provider, apiKey, payload: query, signature: await sign(query) };
    }
    case "kucoin": return { provider, apiKey, payload, signature: await sign(payload + "GET/api/v1/accounts", "base64"), passphrase: await sign(passphrase, "base64") };
    case "okx": {
      const stamp = new Date(now).toISOString();
      return { provider, apiKey, payload: stamp, passphrase, signature: await sign(stamp + "GET/api/v5/asset/balances", "base64"), tradingSignature: await sign(stamp + "GET/api/v5/account/balance", "base64") };
    }
    case "bitget": return { provider, apiKey, payload, passphrase, signature: await sign(payload + "GET/api/v2/spot/account/assets?assetType=all", "base64") };
    case "gate": {
      const stamp = String(Math.floor(now / 1000));
      const emptyHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-512", new Uint8Array())), b => b.toString(16).padStart(2, "0")).join("");
      return { provider, apiKey, payload: stamp, signature: await sign(`GET\n/api/v4/spot/accounts\n\n${emptyHash}\n${stamp}`, "hex", "SHA-512") };
    }
    case "bitvavo": return { provider, apiKey, payload, signature: await sign(payload + "GET/v2/balance") };
    case "poloniex": return { provider, apiKey, payload, signature: await sign(`GET\n/accounts/balances\nsignTimestamp=${payload}`, "base64") };
  }
}
