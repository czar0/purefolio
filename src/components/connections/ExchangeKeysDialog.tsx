import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { db } from "@/lib/db";
import { exchangeById } from "@/lib/connection-catalog";
import { exchangeScope } from "@/lib/exchange-providers";
import type { Connection } from "@/lib/types";

export function ExchangeKeysDialog({ connection, onClose }: { connection: Connection | null; onClose: () => void }) {
  const [apiKey, setKey] = useState("");
  const [apiSecret, setSecret] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const needsPassphrase = !!connection && !!exchangeById(connection.provider)?.passphrase;
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setKey(""); setSecret(""); setPassphrase(""); setConsent(false); setError("");
    let active = true;
    if (connection) void db.connectionSecrets.get(connection.id).then(s => {
      if (active && s) { setKey(s.apiKey); setSecret(s.apiSecret); setPassphrase(s.passphrase ?? ""); }
    });
    return () => { active = false; };
  }, [connection]);
  const save = useMutation({ mutationFn: async () => {
    if (!connection || !consent || (needsPassphrase && !passphrase.trim())) throw new Error("Authorize balance sync first.");
    const old = await db.connectionSecrets.get(connection.id);
    await db.connectionSecrets.put({ id: connection.id, apiKey: apiKey.trim(), apiSecret: apiSecret.trim(), balanceConsent: true, ...(needsPassphrase ? { passphrase: passphrase.trim() } : {}),
      ...(old?.apiKey === apiKey.trim() && old.lastNonce ? { lastNonce: old.lastNonce } : {}) });
  }, onSuccess: onClose, onError: () => setError("Keys could not be saved. Try again.") });
  return <Dialog open={!!connection} onOpenChange={v => { if (!v && !save.isPending) onClose(); }}>
    <DialogContent aria-describedby={undefined}><DialogHeader><DialogTitle>Exchange Keys</DialogTitle></DialogHeader>
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); save.mutate(); }}>
        <p className="text-xs leading-relaxed text-muted-foreground">Use read-only keys: disable trading, withdrawals and transfers. {connection ? exchangeScope(connection.provider) : ""} Keys are stored unencrypted on this device only. Your API secret is never relayed. OKX and Bitget require relaying the API passphrase; KuCoin receives its signed hash. Sync imports current crypto balances, not fiat, history, derivatives positions or Earn. Do not sync an account already counted in this portfolio.</p>
        <div className="space-y-2"><Label htmlFor="edit-api-key">API key</Label><Input id="edit-api-key" type="password" autoComplete="off" required value={apiKey} onChange={e => setKey(e.target.value)} disabled={save.isPending} maxLength={512} /></div>
        <div className="space-y-2"><Label htmlFor="edit-api-secret">API secret</Label><Input id="edit-api-secret" type="password" autoComplete="new-password" required value={apiSecret} onChange={e => setSecret(e.target.value)} disabled={save.isPending} maxLength={2048} /></div>
        {needsPassphrase && <div className="space-y-2"><Label htmlFor="edit-passphrase">API passphrase</Label><Input id="edit-passphrase" type="password" autoComplete="new-password" required value={passphrase} onChange={e => setPassphrase(e.target.value)} disabled={save.isPending} maxLength={512} /></div>}
      <label className="flex items-start gap-2 text-xs leading-relaxed"><input type="checkbox" checked={consent} disabled={save.isPending} onChange={e => setConsent(e.target.checked)} /><span>These keys are read-only. I authorize Purefolio to relay my public API key, signed requests and API passphrase where required to this exchange, return balances and add them to my portfolio. My secret stays on this device.</span></label>
        {error && <p role="alert" className="text-sm text-loss">{error}</p>}
        <Button type="submit" className="w-full" disabled={save.isPending || !consent || !apiKey.trim() || !apiSecret.trim() || (needsPassphrase && !passphrase.trim())}>Save Keys & Authorize Sync</Button>
      </form>
    </DialogContent>
  </Dialog>;
}
