import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { useLiveQuery } from "dexie-react-hooks";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { db } from "@/lib/db";
import { claimedNetworks, connectionNetworks, EVM_WALLET } from "@/lib/connection-catalog";
import {
  applyBalances,
  reconcileBalances,
  setConnectionNetworks,
  trackedWalletTokens,
} from "@/lib/connection-sync";
import { fetchWalletBalances } from "@/lib/wallet.functions";
import { EVM_SOURCE_NOTICE } from "@/lib/wallet-sources";
import { getCustomRpcs } from "@/lib/wallet-sources";
import { RpcSourcesDialog } from "./RpcSourcesDialog";
import type { Connection } from "@/lib/types";
import { NetworkSelector, TransactionPreview, WalletReadStatus } from "./WalletReview";
import { useWalletScan } from "./use-wallet-scan";

export function WalletNetworksDialog({
  connection,
  onClose,
}: {
  connection: Connection | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={!!connection}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg flex-col overflow-hidden"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>Manage wallet networks</DialogTitle>
        </DialogHeader>
        {connection && (
          <NetworkForm key={connection.id} connection={connection} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function NetworkForm({
  connection: conn,
  onClose,
}: {
  connection: Connection;
  onClose: () => void;
}) {
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [rpcDialog, setRpcDialog] = useState(false);
  const [customRpcs, setCustomRpcs] = useState(getCustomRpcs);
  const read = useServerFn(fetchWalletBalances);
  const connections = useLiveQuery(() => db.connections.toArray(), []);
  const transactions = useLiveQuery(
    () => db.transactions.where("connectionId").equals(conn.id).toArray(),
    [conn.id],
  );
  const portfolio = useLiveQuery(() => db.portfolios.get(conn.portfolioId), [conn.portfolioId]);
  const initial = connectionNetworks(conn);
  const claimed = claimedNetworks(connections ?? [], conn.address ?? "", conn.id);
  const scan = useWalletScan(
    EVM_WALLET.id,
    conn.address ?? "",
    consent,
    read,
    claimed,
    initial,
    trackedWalletTokens(transactions ?? []),
    customRpcs,
  );
  const legacy = conn.provider !== EVM_WALLET.id ? conn.provider : undefined;
  const existing = (transactions ?? []).map((t) =>
    !t.network && legacy ? { ...t, network: legacy } : t,
  );
  const dropped = existing.filter(
    (t) => !t.deleted && t.network && !scan.selected.includes(t.network),
  );
  const preview = scan.ready ? reconcileBalances(conn, existing, scan.balances, scan.date) : [];
  const failedSelected = initial.filter((id) =>
    scan.reads.some((r) => r.id === id && r.status === "failed"),
  );
  const change = useMutation({
    mutationFn: async () => {
      if (!consent || !scan.ready || !portfolio || portfolio.deleted)
        throw new Error("Complete the balance check and choose an existing portfolio.");
      const occupied = claimedNetworks(await db.connections.toArray(), conn.address ?? "", conn.id);
      if (scan.selected.some((id) => occupied.has(id)))
        throw new Error("A selected network is already tracked by another connection.");
      if (failedSelected.length)
        throw new Error("Recheck networks that are already tracked before saving changes.");
      const next = await setConnectionNetworks(conn, scan.selected);
      await applyBalances(next, scan.balances, [], scan.date, scan.warnings);
    },
    onSuccess: () => {
      toast.success("Wallet networks updated");
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Couldn't update wallet networks."),
  });
  return (
    <div className="min-h-0 space-y-4 overflow-y-auto">
      <p className="text-sm font-semibold">{conn.name}</p>
      <p className="break-all font-mono text-xs text-muted-foreground">{conn.address}</p>
      <Button size="sm" variant="outline" onClick={() => setRpcDialog(true)}>
        Configure RPC sources
      </Button>
      <div className="rounded-xl border border-border bg-muted/40 p-4 text-xs leading-relaxed text-muted-foreground">
        <p>
          Choose the networks this address tracks. Removing a network also removes its
          connection-added transfers from your portfolio; manual transactions stay unchanged.
        </p>
        <p className="mt-2">
          Full ERC-20 discovery may be unavailable. Only verified, discovered and previously tracked
          tokens are checked.
        </p>
      </div>
      <label className="flex items-start gap-3 text-xs leading-relaxed">
        <Checkbox
          checked={consent}
          disabled={change.isPending}
          onCheckedChange={(v) => setConsent(v === true)}
        />
        <span>
          I agree to send this public address to {EVM_SOURCE_NOTICE} to check all supported networks
          and preview changes before saving.
        </span>
      </label>
      {scan.reads.length > 0 && (
        <NetworkSelector
          reads={scan.reads}
          selected={scan.selected}
          onSelect={scan.select}
          claimed={claimed}
          onRetry={scan.retry}
          disabled={change.isPending}
        />
      )}
      <WalletReadStatus
        reads={scan.reads}
        complete={scan.complete}
        retry={scan.retry}
        disabled={change.isPending}
      />
      {failedSelected.length > 0 && (
        <p className="text-xs text-loss">
          An already tracked network couldn't be checked. Recheck before changing networks so its
          funds aren't removed by mistake.
        </p>
      )}
      {scan.ready && (
        <>
          <TransactionPreview
            rows={preview}
            portfolioName={portfolio?.name ?? "Portfolio removed"}
            date={scan.date}
            emptyMessage="No new transfers are needed for the selected networks."
          />
          {dropped.length > 0 && (
            <p role="status" className="rounded-lg bg-loss-soft p-3 text-xs text-loss">
              {dropped.length} connection-added{" "}
              {dropped.length === 1 ? "transaction" : "transactions"} will be removed from
              unselected networks.
            </p>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-xs text-loss">
          {error}
        </p>
      )}
      <Button
        className="w-full"
        disabled={
          change.isPending ||
          !scan.ready ||
          !transactions ||
          !connections ||
          !!failedSelected.length
        }
        onClick={() => change.mutate()}
      >
        {change.isPending ? "Saving…" : "Save networks & changes"}
      </Button>
      <RpcSourcesDialog
        open={rpcDialog}
        onOpenChange={setRpcDialog}
        onSaved={() => setCustomRpcs(getCustomRpcs())}
      />
    </div>
  );
}
