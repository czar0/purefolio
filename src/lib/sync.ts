// Browser-only peer-to-peer sync. Import peerjs lazily so SSR never touches it.
import type { DataConnection, Peer as PeerT } from "peerjs";
import { db, mergeRemote, onLocalChange, SYNC_TABLES, type SyncTable } from "./db";
import { getSettings } from "@/hooks/use-settings";

type Msg =
  | { kind: "hello"; peerId: string; name: string; token?: string }
  | { kind: "rows"; table: SyncTable; rows: { id: string; updatedAt: number }[] }
  | { kind: "reject" };

export type SyncStatus = { ready: boolean; myPeerId: string; online: string[]; error?: string };

let peer: PeerT | null = null;
let pairingToken: string | null = null;
const conns = new Map<string, DataConnection>();
let status: SyncStatus = { ready: false, myPeerId: "", online: [] };
const subs = new Set<(s: SyncStatus) => void>();
let started = false;

function setStatus(p: Partial<SyncStatus>) {
  status = { ...status, ...p, online: [...conns.keys()] };
  subs.forEach((s) => s(status));
}
export function subscribeSync(fn: (s: SyncStatus) => void) {
  subs.add(fn);
  fn(status);
  return () => subs.delete(fn);
}

function deviceId(): string {
  let id = localStorage.getItem("purefolio-device");
  if (!id) {
    id = "pfo-" + crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  }
  localStorage.setItem("purefolio-device", id);
  return id;
}
export function myName() {
  return getSettings().deviceName || (/Mobi/.test(navigator.userAgent) ? "Phone" : "Computer");
}

async function sendAll(c: DataConnection) {
  for (const t of SYNC_TABLES) {
    const rows = await (
      db[t] as unknown as { toArray(): Promise<{ id: string; updatedAt: number }[]> }
    ).toArray();
    for (let i = 0; i < rows.length; i += 500)
      c.send({ kind: "rows", table: t, rows: rows.slice(i, i + 500) } satisfies Msg);
  }
}

function attach(c: DataConnection, initiator: boolean, token?: string) {
  let trusted = false;
  c.on("open", () => {
    c.send({
      kind: "hello",
      peerId: status.myPeerId,
      name: myName(),
      ...(token ? { token } : {}),
    } satisfies Msg);
  });
  c.on("data", async (raw) => {
    const m = raw as Msg;
    if (m.kind === "hello") {
      const known = await db.devices.get(c.peer);
      const validToken = !initiator && pairingToken !== null && m.token === pairingToken;
      if (!known && !validToken && !initiator) {
        c.send({ kind: "reject" } satisfies Msg);
        setTimeout(() => c.close(), 200);
        return;
      }
      if (validToken) pairingToken = null;
      trusted = true;
      await db.devices.put({
        peerId: c.peer,
        name: m.name,
        pairedAt: known?.pairedAt ?? Date.now(),
        lastSeen: Date.now(),
      });
      conns.set(c.peer, c);
      setStatus({});
      await sendAll(c);
    } else if (m.kind === "rows" && trusted) {
      await mergeRemote(m.table, m.rows);
    } else if (m.kind === "reject") {
      setStatus({
        error: "The other device didn't accept this link. Show a fresh QR code and scan again.",
      });
      c.close();
    }
  });
  c.on("close", () => {
    conns.delete(c.peer);
    setStatus({});
  });
  c.on("error", () => {
    conns.delete(c.peer);
    setStatus({});
  });
}

export async function startSync() {
  if (started) return;
  started = true;
  const { default: Peer } = await import("peerjs");
  const id = deviceId();
  peer = new Peer(id);
  peer.on("open", async () => {
    setStatus({ ready: true, myPeerId: id });
    for (const d of await db.devices.toArray()) connectTo(d.peerId);
  });
  peer.on("connection", (c) => attach(c, false));
  peer.on("error", (e) => {
    if ((e as { type?: string }).type !== "peer-unavailable")
      setStatus({ error: "Sync is offline right now." });
  });
  onLocalChange((table, rows) => {
    for (const c of conns.values())
      c.send({
        kind: "rows",
        table,
        rows: rows as { id: string; updatedAt: number }[],
      } satisfies Msg);
  });
  // Retry known devices periodically while the app is open.
  setInterval(async () => {
    for (const d of await db.devices.toArray()) if (!conns.has(d.peerId)) connectTo(d.peerId);
  }, 30_000);
}

export function connectTo(peerId: string, token?: string) {
  if (!peer || conns.has(peerId) || peerId === status.myPeerId) return;
  attach(peer.connect(peerId, { reliable: true }), true, token);
}

/** QR payload for pairing: this device id + a one-time token. */
export function newPairingPayload(): string {
  pairingToken = crypto.randomUUID();
  return JSON.stringify({ app: "purefolio", peer: status.myPeerId, token: pairingToken });
}

export function pairFromPayload(text: string): boolean {
  try {
    const p = JSON.parse(text) as { app?: string; peer?: string; token?: string };
    if (p.app !== "purefolio" || !p.peer || !p.token) return false;
    connectTo(p.peer, p.token);
    return true;
  } catch {
    return false;
  }
}

export async function unpair(peerId: string) {
  await db.devices.delete(peerId);
  conns.get(peerId)?.close();
}
