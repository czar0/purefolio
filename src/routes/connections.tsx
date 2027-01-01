import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  KeyRound,
  Search,
  X,
  ChevronRight,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app/AppShell";
import { ConnectionFlow, type ConnectionStep } from "@/components/connections/ConnectionFlow";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { db, save } from "@/lib/db";
import {
  providerName,
  shortAddress,
  connectionNetworks,
  chainById,
} from "@/lib/connection-catalog";
import { deleteConnection, syncConnection } from "@/lib/connection-sync";
import type { Connection } from "@/lib/types";
import { supportsExchange, exchangeScope } from "@/lib/exchange-providers";
import { fetchExchangeBalances } from "@/lib/exchange.functions";
import { syncExchange } from "@/lib/exchange-sync";
import { WalletNetworksDialog } from "@/components/connections/WalletNetworksDialog";
import { ExchangeKeysDialog } from "@/components/connections/ExchangeKeysDialog";
import { fetchWalletBalances, fetchWalletHistory } from "@/lib/wallet.functions";

import { ProviderLogo, LogoStack, FEATURED } from "@/components/connections/ProviderLogo";
import {
  canSync,
  connectionStatus,
  STATUS_LABEL,
  filterConnections,
  relativeTime,
  explorerUrl,
  type ConnectionFilter,
} from "@/lib/connection-view";
import { cn } from "@/lib/utils";
import { z } from "zod";

export const Route = createFileRoute("/connections")({
  validateSearch: z.object({ q: z.string().optional(), filter: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Connections — Purefolio" },
      {
        name: "description",
        content: "Track public wallets and manage device-local connection setups in Purefolio.",
      },
      { property: "og:title", content: "Connections — Purefolio" },
      {
        property: "og:description",
        content: "Connect read-only wallets and manage your local portfolio connections.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ConnectionsPage,
});

function ConnectionsPage() {
  const connections = useLiveQuery(
    async () => (await db.connections.toArray()).filter((c) => !c.deleted),
    [],
  );
  const portfolios = useLiveQuery(() => db.portfolios.toArray(), []);
  const secrets = useLiveQuery(() => db.connectionSecrets.toCollection().primaryKeys(), []);
  const [flow, setFlow] = useState(false);
  const [initialStep, setInitialStep] = useState<ConnectionStep>("hub");
  const [editing, setEditing] = useState<Connection | null>(null);
  const [rename, setRename] = useState("");
  const [deleting, setDeleting] = useState<Connection | null>(null);
  const [removeTransactions, setRemoveTransactions] = useState(false);
  const [networkConnection, setNetworkConnection] = useState<Connection | null>(null);
  const [keyConnection, setKeyConnection] = useState<Connection | null>(null);
  const { q = "", filter: rawFilter } = Route.useSearch();
  const navigate = Route.useNavigate();
  const filter: ConnectionFilter =
    rawFilter === "wallets" || rawFilter === "exchanges" ? rawFilter : "all";
  const [batchIds, setBatchIds] = useState<string[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const readExchange = useServerFn(fetchExchangeBalances);
  const readWallet = useServerFn(fetchWalletBalances);
  const readWalletHistory = useServerFn(fetchWalletHistory);
  const sync = useMutation({
    mutationFn: (conn: Connection) =>
      conn.kind === "EXCHANGE"
        ? syncExchange(conn, readExchange)
        : syncConnection(conn, readWallet, readWalletHistory),
    onSuccess: (result) =>
      toast.success(
        result.failed.length
          ? "Some networks couldn't be read. Check this wallet's status."
          : result.changed
            ? `Synced · ${result.changed} balance changes recorded`
            : "Synced · balances unchanged",
      ),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Sync failed. Try again."),
  });
  const runSync = (conn: Connection) =>
    conn.kind === "EXCHANGE"
      ? syncExchange(conn, readExchange)
      : syncConnection(conn, readWallet, readWalletHistory);
  const contextFor = (conn: Connection) => ({
    hasPortfolio: !!portfolios?.some((p) => p.id === conn.portfolioId && !p.deleted),
    hasKeys: !!secrets?.includes(conn.id),
  });
  const eligible = (connections ?? []).filter((c) => canSync(c, contextFor(c)));
  const syncAll = useMutation({
    mutationFn: async () => {
      const snapshot = eligible;
      setBatchIds(snapshot.map((c) => c.id));
      try {
        const results = await Promise.allSettled(
          snapshot.map(async (conn) => {
            try {
              return await runSync(conn);
            } finally {
              setBatchIds((ids) => ids.filter((id) => id !== conn.id));
            }
          }),
        );
        return {
          ok: results.filter((r) => r.status === "fulfilled" && !r.value.failed.length).length,
          failed: results.filter(
            (r) => r.status === "rejected" || (r.status === "fulfilled" && r.value.failed.length),
          ).length,
        };
      } finally {
        setBatchIds([]);
      }
    },
    onSuccess: ({ ok, failed }) => {
      if (failed) toast.error(`${ok} synced · ${failed} couldn't sync. Check their status below.`);
      else toast.success(`${ok} connections synced`);
    },
    onError: () => toast.error("Couldn't sync connections. Try again."),
  });
  const busy = sync.isPending || syncAll.isPending;
  const visible = filterConnections(connections ?? [], filter, q);
  const wallets = connections?.filter((c) => c.kind === "WALLET").length ?? 0;
  const exchanges = connections?.filter((c) => c.kind === "EXCHANGE").length ?? 0;
  const now = Date.now();
  const lastSync = Math.max(0, ...(connections ?? []).map((c) => c.lastSyncedAt ?? 0));
  const attention =
    connections?.filter(
      (c) =>
        c.lastError ||
        (c.kind === "EXCHANGE" && supportsExchange(c.provider) && !secrets?.includes(c.id)),
    ).length ?? 0;
  const copyAddress = async (conn: Connection) => {
    if (!conn.address) return;
    try {
      await navigator.clipboard.writeText(conn.address);
      setCopied(conn.id);
      toast.success("Address copied");
    } catch {
      toast.error("Clipboard unavailable. Select and copy the address instead.");
    }
  };
  const edit = useMutation({
    mutationFn: async () => {
      if (editing) await save("connections", [{ ...editing, name: rename.trim() }]);
    },
    onSuccess: () => {
      setEditing(null);
      toast.success("Connection renamed");
    },
    onError: () => toast.error("The connection couldn't be renamed."),
  });
  const disconnect = useMutation({
    mutationFn: async () => {
      if (deleting) await deleteConnection(deleting, removeTransactions);
    },
    onSuccess: () => {
      setDeleting(null);
      toast.success("Connection disconnected");
    },
    onError: () => toast.error("The connection couldn't be disconnected. Try again."),
  });
  const start = (step: ConnectionStep) => {
    setInitialStep(step);
    setFlow(true);
  };

  return (
    <AppShell title="Connections" hideSearch>
      <section className="pt-6">
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-primary">
          <span className="h-1.5 w-1.5 rounded-full bg-primary" /> Your portfolio, connected
        </div>
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <div className="min-w-0">
            <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
              All your sources. One place.
            </h2>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
              Read-only balances. Local data. A clearer view of what you own.
            </p>
          </div>
          <Button className="shrink-0" onClick={() => start("hub")} aria-label="Connect source">
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Connect source</span>
          </Button>
        </div>
        <div className="mt-6 grid gap-2 sm:grid-cols-3">
          {(
            [
              {
                step: "wallets",
                group: "chain",
                title: "Connect Wallet",
                sub: "Public addresses",
                items: FEATURED.chain,
              },
              {
                step: "exchanges",
                group: "exchange",
                title: "Connect Exchange",
                sub: "Read-only API keys",
                items: FEATURED.exchange,
              },
              {
                step: "brokers",
                group: "broker",
                title: "Explore Brokers",
                sub: "Statement imports",
                items: FEATURED.broker,
              },
            ] as const
          ).map((choice) => (
            <button
              key={choice.step}
              onClick={() => start(choice.step)}
              className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-ring sm:grid-cols-[minmax(0,1fr)_auto]"
            >
              <LogoStack group={choice.group} items={choice.items} size="xs" />
              <ChevronRight className="hidden h-4 w-4 text-muted-foreground sm:block" />
              <span className="min-w-0 sm:col-span-2 sm:mt-1">
                <span className="block text-xs font-bold">{choice.title}</span>
                <span className="mt-1 block text-[11px] text-muted-foreground">{choice.sub}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-muted-foreground sm:hidden" />
            </button>
          ))}
        </div>
      </section>
      <section className="mt-7" aria-label="Your connections">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold">
              Your connections{" "}
              <span className="ml-1 text-sm font-medium text-muted-foreground">
                {connections?.length ?? 0}
              </span>
            </h2>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {lastSync ? `Last activity ${relativeTime(lastSync, now)}` : "Ready when you are"}
              {attention > 0 ? ` · ${attention} need attention` : ""}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={busy || !eligible.length || disconnect.isPending || edit.isPending}
            onClick={() => syncAll.mutate()}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", syncAll.isPending && "animate-spin")} />
            {syncAll.isPending ? "Syncing…" : `Sync All (${eligible.length})`}
          </Button>
        </div>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex w-fit rounded-xl bg-muted p-1" aria-label="Filter connections">
            {(
              [
                { value: "all", title: "All", count: connections?.length ?? 0 },
                { value: "wallets", title: "Wallets", count: wallets },
                { value: "exchanges", title: "Exchanges", count: exchanges },
              ] as const
            ).map((tab) => (
              <button
                key={tab.value}
                aria-pressed={filter === tab.value}
                onClick={() =>
                  void navigate({
                    search: (prev) => ({
                      ...prev,
                      filter: tab.value === "all" ? undefined : tab.value,
                    }),
                  })
                }
                className={cn(
                  "rounded-lg px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                  filter === tab.value
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.title} <span className="ml-1 text-[10px] opacity-60">{tab.count}</span>
              </button>
            ))}
          </div>
          <div className="relative min-w-0 sm:w-52">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search connections"
              placeholder="Search sources…"
              value={q}
              onChange={(e) =>
                void navigate({
                  search: (prev) => ({ ...prev, q: e.target.value || undefined }),
                  replace: true,
                })
              }
              className="h-9 rounded-xl bg-card pl-9 pr-8 text-xs"
            />
            {!!q && (
              <button
                aria-label="Clear search"
                className="absolute right-2 top-2 text-muted-foreground"
                onClick={() =>
                  void navigate({ search: (prev) => ({ ...prev, q: undefined }), replace: true })
                }
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
        {connections === undefined && (
          <p role="status" className="py-8 text-center text-sm text-muted-foreground">
            Loading connections…
          </p>
        )}
        {connections?.length === 0 && (
          <div className="mt-4 rounded-2xl border border-dashed border-primary/25 bg-primary/5 px-5 py-10 text-center">
            <div className="flex justify-center">
              <LogoStack group="chain" items={FEATURED.chain} size="lg" />
            </div>
            <p className="mt-5 text-lg font-extrabold">No connections yet</p>
            <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
              Connect a wallet or exchange and bring your balances into focus.
            </p>
            <Button className="mt-5" onClick={() => start("hub")}>
              <Plus />
              Add your first connection
            </Button>
            <p className="mt-4 text-[10px] text-muted-foreground">
              No account. No private wallet keys. You're in control.
            </p>
          </div>
        )}
        {!!connections?.length && !visible.length && (
          <div className="mt-4 rounded-2xl border border-dashed border-border p-8 text-center">
            <Search className="mx-auto h-6 w-6 text-muted-foreground" />
            <p className="mt-3 text-sm font-bold">No matching connections</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Try a different source name or filter.
            </p>
          </div>
        )}
        <div className="mt-4 space-y-3">
          {visible.map((conn) => {
            const pending =
              (sync.isPending && sync.variables?.id === conn.id) || batchIds.includes(conn.id);
            const portfolio = portfolios?.find((p) => p.id === conn.portfolioId && !p.deleted);
            const ctx = contextFor(conn);
            const status = connectionStatus(conn, ctx, pending);
            const isWarning = status === "attention" || status === "needs-keys";
            return (
              <article
                key={conn.id}
                aria-label={conn.name}
                className="overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-primary/25"
              >
                <div className="p-4 sm:p-5">
                  <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
                    <ProviderLogo
                      group={conn.kind === "WALLET" ? "chain" : "exchange"}
                      id={conn.provider}
                      name={providerName(conn.kind, conn.provider)}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="min-w-0 break-words text-sm font-bold">{conn.name}</h3>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-semibold",
                            isWarning
                              ? "bg-loss-soft text-loss"
                              : status === "synced"
                                ? "bg-gain-soft text-gain"
                                : "bg-muted text-muted-foreground",
                          )}
                        >
                          <span
                            className={cn(
                              "h-1.5 w-1.5 rounded-full",
                              isWarning
                                ? "bg-loss"
                                : status === "synced"
                                  ? "bg-gain"
                                  : "bg-muted-foreground",
                              pending && "animate-pulse",
                            )}
                          />
                          {STATUS_LABEL[status]}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {providerName(conn.kind, conn.provider)} ·{" "}
                        {portfolio?.name ?? "Portfolio removed"}
                      </p>
                    </div>
                  </div>
                  {conn.ensName && (
                    <p className="mt-3 break-all text-xs font-semibold text-primary">
                      {conn.ensName}
                    </p>
                  )}
                  {conn.address && (
                    <div className="mt-4 flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2">
                      <span
                        className="min-w-0 flex-1 select-all font-mono text-xs text-muted-foreground"
                        title={conn.address}
                      >
                        {shortAddress(conn.address)}
                      </span>
                      <button
                        aria-label={`Copy address for ${conn.name}`}
                        onClick={() => void copyAddress(conn)}
                        className="rounded p-1 text-muted-foreground transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        {copied === conn.id ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                      {explorerUrl(conn) && (
                        <a
                          aria-label={`View ${conn.name} in explorer`}
                          href={explorerUrl(conn)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded p-1 text-muted-foreground transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  )}
                  {connectionNetworks(conn).length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Tracked networks">
                      {connectionNetworks(conn).map((id) => (
                        <span
                          key={id}
                          className="flex items-center gap-1.5 rounded-full border border-border bg-muted/30 px-2 py-1 text-[10px]"
                        >
                          <ProviderLogo
                            group="chain"
                            id={id}
                            name={chainById(id)?.name ?? id}
                            size="xs"
                          />
                          {chainById(id)?.name ?? id}
                        </span>
                      ))}
                    </div>
                  )}
                  {conn.kind === "EXCHANGE" && (
                    <div className="mt-4 space-y-1.5">
                      <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <KeyRound className="h-3 w-3" />
                        {ctx.hasKeys ? "Keys saved on this device" : "Keys needed on this device"}
                      </p>
                      <p className="text-[11px] leading-relaxed text-muted-foreground">
                        {supportsExchange(conn.provider)
                          ? exchangeScope(conn.provider)
                          : "Live sync is not available for this exchange yet."}
                      </p>
                    </div>
                  )}
                  {conn.lastError && (
                    <p role="alert" className="mt-3 text-xs leading-relaxed text-loss">
                      {conn.lastError}
                    </p>
                  )}
                </div>
                <div className="border-t border-border px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(conn.kind === "WALLET" || supportsExchange(conn.provider)) && (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="h-8 text-xs"
                        disabled={
                          busy || disconnect.isPending || edit.isPending || !canSync(conn, ctx)
                        }
                        onClick={() => sync.mutate(conn)}
                      >
                        {pending ? (
                          <LoaderCircle className="h-3 w-3 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3 w-3" />
                        )}
                        Sync Now
                      </Button>
                    )}
                    {connectionNetworks(conn).length > 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs"
                        disabled={busy || disconnect.isPending}
                        onClick={() => setNetworkConnection(conn)}
                      >
                        Manage Networks
                      </Button>
                    )}
                    {conn.kind === "EXCHANGE" && supportsExchange(conn.provider) && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs"
                        disabled={busy}
                        onClick={() => setKeyConnection(conn)}
                      >
                        <KeyRound className="h-3 w-3" />
                        Manage Keys
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 text-xs"
                      aria-label={`Rename ${conn.name}`}
                      disabled={busy || disconnect.isPending}
                      onClick={() => {
                        setEditing(conn);
                        setRename(conn.name);
                      }}
                    >
                      <Pencil className="h-3 w-3" />
                      Rename
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Disconnect ${conn.name}`}
                      className="ml-auto h-8 w-8 text-muted-foreground hover:text-loss"
                      disabled={busy || edit.isPending}
                      onClick={() => {
                        setDeleting(conn);
                        setRemoveTransactions(false);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <p
                    className="mt-2 text-[10px] text-muted-foreground"
                    title={
                      conn.lastSyncedAt ? new Date(conn.lastSyncedAt).toLocaleString() : undefined
                    }
                  >
                    {conn.lastSyncedAt
                      ? `Updated ${relativeTime(conn.lastSyncedAt, now)}`
                      : "No sync has run yet"}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </section>
      <div className="my-6 flex items-start gap-3 rounded-xl bg-muted/50 p-4">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Wallet sync imports indexed native and verified ERC-20 transfers plus current balances. It
          does not reconstruct swaps or cost basis. Exchange secrets stay on this device; paired
          devices receive connection details, never keys. Sync All refreshes every ready source,
          even those hidden by a filter.
        </p>
      </div>
      <WalletNetworksDialog
        connection={networkConnection}
        onClose={() => setNetworkConnection(null)}
      />
      <ExchangeKeysDialog connection={keyConnection} onClose={() => setKeyConnection(null)} />
      <ConnectionFlow open={flow} onOpenChange={setFlow} initialStep={initialStep} />
      <Dialog
        open={!!editing}
        onOpenChange={(v) => {
          if (!v && !edit.isPending) setEditing(null);
        }}
      >
        <DialogContent className="w-[calc(100%-2rem)] max-w-sm" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Rename connection</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              edit.mutate();
            }}
          >
            <Label htmlFor="rename-connection">Connection name</Label>
            <Input
              id="rename-connection"
              maxLength={80}
              value={rename}
              onChange={(e) => setRename(e.target.value)}
              required
            />
            <Button className="w-full" disabled={!rename.trim() || edit.isPending}>
              {edit.isPending ? "Saving…" : "Save name"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!deleting}
        onOpenChange={(v) => {
          if (!v && !disconnect.isPending) setDeleting(null);
        }}
      >
        <DialogContent className="w-[calc(100%-2rem)] max-w-sm" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Disconnect {deleting?.name}?</DialogTitle>
          </DialogHeader>
          <p className="text-sm leading-relaxed text-muted-foreground">
            This removes the connection and any keys saved on this device. Imported transactions are
            kept unless you choose to remove them below.
          </p>
          {deleting?.kind === "WALLET" && (
            <label className="flex items-start gap-3 text-sm">
              <input
                className="mt-1 h-4 w-4 shrink-0"
                type="checkbox"
                checked={removeTransactions}
                onChange={(e) => setRemoveTransactions(e.target.checked)}
              />
              <span>Also remove transactions added by this connection</span>
            </label>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={disconnect.isPending}
              onClick={() => setDeleting(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={disconnect.isPending}
              onClick={() => disconnect.mutate()}
            >
              {disconnect.isPending ? "Disconnecting…" : "Disconnect"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
