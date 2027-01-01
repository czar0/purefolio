import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Banknote,
  Check,
  ChevronRight,
  ClipboardPaste,
  HelpCircle,
  LoaderCircle,
  PencilLine,
  Search,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { AddTransactionDialog } from "@/components/app/AddTransaction";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSettings } from "@/hooks/use-settings";
import { db, ensureDefaultPortfolio, save, uid } from "@/lib/db";
import {
  addressKey,
  BROKERS,
  chainById,
  EXCHANGES,
  exchangeById,
  isValidAddress,
  WALLET_OPTIONS,
  EVM_WALLET,
  EVM_NETWORKS,
  claimedNetworks,
  type Broker,
} from "@/lib/connection-catalog";
import { supportsExchange, exchangeScope } from "@/lib/exchange-providers";
import { fetchExchangeBalances } from "@/lib/exchange.functions";
import { syncExchange } from "@/lib/exchange-sync";
import { applyBalances, reconcileBalances } from "@/lib/connection-sync";
import type { Connection, Transaction } from "@/lib/types";
import { fetchWalletBalances, fetchWalletHistory } from "@/lib/wallet.functions";
import { evmNetwork } from "@/lib/evm-networks";

import {
  EVM_SOURCE_NOTICE,
  isEnsName,
  WALLET_RPCS,
  BLOCKSCOUT_HOSTS,
  getCustomRpcs,
  saveCustomRpcs,
} from "@/lib/wallet-sources";
import { useWalletAddress } from "./use-wallet-address";
import { RpcSourcesDialog } from "./RpcSourcesDialog";
import { ProviderLogo, LogoStack, FEATURED } from "./ProviderLogo";
import { NetworkSelector, WalletReadStatus, TransactionPreview } from "./WalletReview";
import { useWalletScan } from "./use-wallet-scan";

export type ConnectionStep = "hub" | "wallets" | "exchanges" | "brokers";
type Step =
  ConnectionStep | "wallet-form" | "exchange-notice" | "exchange-form" | "broker-detail" | "faq";

function nextConnectionName(base: string, existing: { name: string; deleted?: boolean }[]): string {
  const used = new Set(
    existing.filter((c) => !c.deleted).map((c) => c.name.trim().toLocaleLowerCase()),
  );
  if (!used.has(base.trim().toLocaleLowerCase())) return base;
  for (let n = 1; ; n++) {
    const candidate = `${base} ${n}`;
    if (!used.has(candidate.trim().toLocaleLowerCase())) return candidate;
  }
}

function Choice({
  icon,
  title,
  description,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-xl px-2 py-4 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span className="flex min-h-12 min-w-12 shrink-0 items-center justify-center text-primary">
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-bold">{title}</span>
        <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
          {description}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 text-muted-foreground" />
    </button>
  );
}

export function ConnectionFlow({
  open,
  onOpenChange,
  initialStep = "hub",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialStep?: ConnectionStep;
}) {
  const settings = useSettings();
  const portfolios = useLiveQuery(
    async () => (await db.portfolios.toArray()).filter((p) => !p.deleted),
    [],
  );
  const [step, setStep] = useState<Step>(initialStep);
  const [search, setSearch] = useState("");
  const [provider, setProvider] = useState(EVM_WALLET.id);
  const [broker, setBroker] = useState<Broker | null>(null);
  const [name, setName] = useState("");
  const [portfolioId, setPortfolioId] = useState("");
  const [address, setAddress] = useState("");
  const [consent, setConsent] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);
  const [customRpcs, setCustomRpcs] = useState(getCustomRpcs);
  const [rpcDialog, setRpcDialog] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [error, setError] = useState("");
  const [manual, setManual] = useState(false);
  const readWallet = useServerFn(fetchWalletBalances);
  const readWalletHistory = useServerFn(fetchWalletHistory);
  const readExchange = useServerFn(fetchExchangeBalances);
  const [previewHistory, setPreviewHistory] = useState<{
    key: string;
    rows: Transaction[];
    loading: boolean;
  }>({ key: "", rows: [], loading: false });
  const connections = useLiveQuery(() => db.connections.toArray(), []);
  useEffect(() => {
    setHasFetched(false);
  }, [address]);
  const walletAddress = useWalletAddress(
    provider,
    address,
    open && step === "wallet-form" && consent,
  );
  const publicAddress = walletAddress.address;
  const claimed = claimedNetworks(connections ?? [], publicAddress);
  const multiWallet = provider === EVM_WALLET.id;
  const scan = useWalletScan(
    provider,
    publicAddress,
    open && step === "wallet-form" && consent && hasFetched,
    readWallet,
    claimed,
    undefined,
    [],
    customRpcs,
  );
  const previewNetworks = multiWallet && scan.ready ? [...scan.selected].sort() : [];
  const previewNetworkIds = previewNetworks.join(",");
  const previewHistoryKey = previewNetworkIds ? `${publicAddress}|${previewNetworkIds}` : "";
  useEffect(() => {
    if (!previewHistoryKey) {
      setPreviewHistory({ key: "", rows: [], loading: false });
      return;
    }
    let cancelled = false;
    const portfolio = portfolioId || portfolios?.[0]?.id || "preview";
    setPreviewHistory({ key: previewHistoryKey, rows: [], loading: true });
    void (async () => {
      const rows: Transaction[] = [];
      for (const network of previewNetworkIds.split(",")) {
        try {
          const result = await readWalletHistory({
            data: {
              connectionId: "preview",
              portfolioId: portfolio,
              name: name.trim() || "Wallet",
              address: publicAddress,
              network,
              since: "1970-01-01T00:00:00.000Z",
              maxPages: 20,
            },
          });
          rows.push(...result.rows);
        } catch {
          /* The balance preview remains available when an explorer is offline. */
        }
        if (cancelled) return;
      }
      if (!cancelled)
        setPreviewHistory({
          key: previewHistoryKey,
          rows: rows.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)),
          loading: false,
        });
    })();
    return () => {
      cancelled = true;
    };
  }, [
    previewHistoryKey,
    previewNetworkIds,
    publicAddress,
    portfolioId,
    portfolios,
    name,
    readWalletHistory,
  ]);
  const previewHistoryRows = previewHistory.key === previewHistoryKey ? previewHistory.rows : [];
  const previewHistoryReady =
    !multiWallet ||
    !previewHistoryKey ||
    (previewHistory.key === previewHistoryKey && !previewHistory.loading);
  const previewRows = scan.ready
    ? [
        ...previewHistoryRows,
        ...reconcileBalances(
          {
            id: "preview",
            portfolioId: portfolioId || portfolios?.[0]?.id || "",
            name: name.trim(),
          },
          previewHistoryRows,
          scan.balances,
          scan.date,
        ),
      ].sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    : [];
  const previewPortfolio =
    portfolios?.find((p) => p.id === (portfolioId || portfolios?.[0]?.id))?.name ??
    "Default Portfolio";
  const add = useMutation({
    mutationFn: async () => {
      const pid = portfolioId || portfolios?.[0]?.id || (await ensureDefaultPortfolio());
      const p = await db.portfolios.get(pid);
      if (!p || p.deleted) throw new Error("Choose an existing portfolio.");
      const kind = step === "wallet-form" ? "WALLET" : "EXCHANGE";
      const existing = (await db.connections.toArray()).filter((c) => !c.deleted);
      const uniqueName = nextConnectionName(name.trim(), existing);
      if (uniqueName !== name.trim()) setName(uniqueName);
      if (kind === "WALLET") {
        if (!consent || !scan.ready)
          throw new Error("Check the address and preview its balances before connecting.");
        if (multiWallet && !previewHistoryReady)
          throw new Error("Wait for transaction dates to finish loading before connecting.");
        if (multiWallet) {
          const occupied = claimedNetworks(existing, publicAddress);
          if (scan.selected.some((id) => occupied.has(id)))
            throw new Error("One of these networks is already connected for this address.");
        }
      }
      if (
        kind === "WALLET" &&
        existing.some(
          (c) =>
            c.kind === "WALLET" &&
            c.address &&
            !multiWallet &&
            addressKey(c.provider, c.address) === addressKey(provider, publicAddress),
        )
      )
        throw new Error("This wallet is already connected. Sync it from Connections instead.");
      const conn: Connection = {
        id: uid(),
        updatedAt: 0,
        portfolioId: pid,
        name: uniqueName,
        kind,
        provider,
        ...(kind === "WALLET"
          ? {
              address: publicAddress,
              ...(walletAddress.ensName ? { ensName: walletAddress.ensName } : {}),
              ...(multiWallet ? { networks: scan.selected } : {}),
            }
          : {}),
      };
      if (kind === "EXCHANGE") {
        const keys = await db.connectionSecrets.toArray();
        if (
          existing.some(
            (c) =>
              c.kind === "EXCHANGE" &&
              c.provider === provider &&
              keys.some((k) => k.id === c.id && k.apiKey === apiKey.trim()),
          )
        )
          throw new Error(
            "This exchange key is already connected. Sync it from Connections instead.",
          );
        await db.connectionSecrets.put({
          id: conn.id,
          apiKey: apiKey.trim(),
          apiSecret: apiSecret.trim(),
          balanceConsent: supportsExchange(provider) && consent,
          ...(passphrase.trim() ? { passphrase: passphrase.trim() } : {}),
        });
      }
      await save("connections", [conn]);
      if (kind === "WALLET") {
        try {
          if (multiWallet && previewHistoryRows.length)
            await save(
              "transactions",
              previewHistoryRows.map((row) => ({
                ...row,
                id: row.id.replace(/^preview:/, `${conn.id}:`),
                connectionId: conn.id,
                portfolioId: pid,
                exchange: uniqueName,
              })),
            );
          // Commit exactly the reviewed snapshot, not a second lookup with possibly changed balances.
          const result = await applyBalances(conn, scan.balances, [], scan.date, scan.warnings);
          toast.success(`Wallet connected · ${result.assets} assets found`);
        } catch (e) {
          toast.error(
            e instanceof Error ? e.message : "Wallet saved. Try syncing again from Connections.",
          );
        }
      } else if (supportsExchange(provider)) {
        try {
          const result = await syncExchange(conn, readExchange);
          toast.success(`Exchange connected · ${result.assets} crypto assets found`);
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Exchange saved. Try syncing again.");
        }
      } else
        toast.success("Exchange setup saved. Live sync is not available for this exchange yet.");
    },
    onSuccess: () => onOpenChange(false),
    onError: (e) =>
      setError(e instanceof Error ? e.message : "The connection couldn't be saved. Try again."),
  });

  useEffect(() => {
    if (!open) {
      // Do not retain API keys in the mounted form after it closes.
      setApiKey("");
      setApiSecret("");
      setPassphrase("");
      return;
    }
    setStep(initialStep);
    setBroker(null);
    setSearch("");
    setAddress("");
    setConsent(false);
    setError("");
    setPortfolioId(settings.portfolioId === "all" ? "" : settings.portfolioId);
  }, [open, initialStep, settings.portfolioId]);

  const move = (next: Step) => {
    setStep(next);
    setSearch("");
    setError("");
  };
  const chain = chainById(provider);
  const exchange = exchangeById(provider);
  const title =
    step === "hub"
      ? "Add to your portfolio"
      : step === "wallets"
        ? "Connect Wallet"
        : step === "exchanges"
          ? "Connect Exchange Account"
          : step === "brokers"
            ? "Connect Broker Account"
            : step === "wallet-form"
              ? `${chain?.name ?? "Public"} Wallet`
              : step === "exchange-notice"
                ? "Notice about API limitations"
                : step === "exchange-form"
                  ? `${exchange?.name ?? "Exchange"} Account`
                  : step === "broker-detail"
                    ? (broker?.name ?? "Broker Account")
                    : "Connections FAQ";
  const back = () =>
    move(
      step === "wallet-form"
        ? "wallets"
        : step === "exchange-form" || step === "exchange-notice"
          ? "exchanges"
          : step === "broker-detail"
            ? "brokers"
            : "hub",
    );
  const listQuery = search.trim().toLowerCase();
  const targetPortfolioId = portfolioId || portfolios?.[0]?.id;
  const portfolioPicker = (
    <div className="space-y-2">
      <Label htmlFor="connection-portfolio">Portfolio to import to</Label>
      <select
        id="connection-portfolio"
        value={portfolioId || portfolios?.[0]?.id || ""}
        onChange={(e) => setPortfolioId(e.target.value)}
        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
      >
        {portfolios?.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!add.isPending) onOpenChange(v);
        }}
      >
        <DialogContent
          className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg flex-col gap-0 overflow-hidden p-0"
          aria-describedby={undefined}
        >
          <DialogHeader className="shrink-0 border-b border-border px-5 py-4 pr-12">
            <div className="flex items-center gap-2">
              {step !== "hub" && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Back"
                  disabled={add.isPending}
                  onClick={back}
                  className="h-8 w-8 shrink-0"
                >
                  <ArrowLeft className="h-4 w-4" />
                </Button>
              )}
              <DialogTitle className="text-left text-lg font-extrabold">{title}</DialogTitle>
            </div>
          </DialogHeader>
          <div className="min-h-0 overflow-y-auto px-5 py-4">
            {step === "hub" && (
              <>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <p className="text-xs text-muted-foreground">
                    How would you like to add to your portfolio?
                  </p>
                  <Button variant="ghost" size="sm" onClick={() => move("faq")}>
                    <HelpCircle className="h-4 w-4" />
                    FAQ
                  </Button>
                </div>
                <div className="divide-y divide-border/60">
                  <Choice
                    icon={<LogoStack group="chain" items={FEATURED.chain} size="xs" />}
                    title="Connect Wallet"
                    description="Track a public address. Read-only, no private keys."
                    onClick={() => move("wallets")}
                  />
                  <Choice
                    icon={<LogoStack group="exchange" items={FEATURED.exchange} size="xs" />}
                    title="Connect Exchange Account"
                    description="Sync supported exchanges with read-only keys."
                    onClick={() => move("exchanges")}
                  />
                  <Choice
                    icon={<LogoStack group="broker" items={FEATURED.broker} size="xs" />}
                    title="Connect Broker Account"
                    description="Explore brokers and how to import their transactions."
                    onClick={() => move("brokers")}
                  />
                  <Choice
                    icon={<PencilLine />}
                    title="Add Manual Transaction"
                    description="Add a trade, transfer, dividend or other transaction."
                    onClick={() => {
                      onOpenChange(false);
                      setManual(true);
                    }}
                  />
                  <Button
                    variant="ghost"
                    className="h-auto w-full justify-start whitespace-normal px-2 py-4 text-left"
                    asChild
                  >
                    <Link
                      to="/import"
                      search={targetPortfolioId ? { portfolioId: targetPortfolioId } : {}}
                      onClick={() => onOpenChange(false)}
                    >
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-tag-transfer/40 bg-tag-transfer/10 text-tag-transfer">
                        <Upload />
                      </span>
                      <span className="ml-2">
                        <span className="block font-bold">Import Excel / CSV File</span>
                        <span className="mt-1 block text-xs font-normal text-muted-foreground">
                          Bring in existing transactions from a spreadsheet.
                        </span>
                      </span>
                    </Link>
                  </Button>
                </div>
                <Button variant="secondary" className="mt-4 w-full" asChild>
                  <Link to="/cash" onClick={() => onOpenChange(false)}>
                    <Banknote />
                    Manage Available Cash
                  </Link>
                </Button>
                <p className="mt-3 text-center text-[11px] leading-relaxed text-muted-foreground">
                  Your portfolios stay on your devices. No account needed.
                </p>
              </>
            )}
            {(step === "wallets" || step === "exchanges" || step === "brokers") && (
              <>
                <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
                  {step === "wallets"
                    ? "Choose a wallet family. Ethereum-style addresses can track several networks together."
                    : step === "exchanges"
                      ? "Choose an exchange. Live connections read current crypto balances; others are labeled local setup only."
                      : "Browse import options. Direct broker authorization is not available in this version."}
                </p>
                {step === "wallets" && (
                  <div className="mb-4 rounded-xl border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
                    Use your public address from MetaMask or any wallet. No signature or wallet
                    access is needed. WalletConnect pairing isn't available yet.
                  </div>
                )}
                <div className="relative mb-3">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="pl-9"
                    aria-label={
                      step === "wallets"
                        ? "Search networks"
                        : step === "exchanges"
                          ? "Search exchanges"
                          : "Search brokers"
                    }
                    placeholder={
                      step === "wallets"
                        ? "Search networks"
                        : step === "exchanges"
                          ? "Search exchanges"
                          : "Search brokers"
                    }
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div className="divide-y divide-border/60">
                  {step === "wallets" &&
                    WALLET_OPTIONS.filter((c) =>
                      `${c.name} ${c.ticker} ${c.id === EVM_WALLET.id ? "Ethereum Base Arbitrum Optimism Polygon BNB Avalanche MetaMask" : ""}`
                        .toLowerCase()
                        .includes(listQuery),
                    ).map((c) => (
                      <button
                        key={c.id}
                        aria-label={`${c.name} Wallet`}
                        onClick={() => {
                          setProvider(c.id);
                          setAddress("");
                          setName(`${c.name} Wallet`);
                          setConsent(false);
                          move("wallet-form");
                        }}
                        className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-2 py-3 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <ProviderLogo
                          group="chain"
                          id={c.id === EVM_WALLET.id ? (EVM_NETWORKS[0]?.id ?? c.id) : c.id}
                          name={c.name}
                        />
                        <span>
                          <span className="block text-sm font-bold">{c.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {c.family === "evm"
                              ? "All configured EVM networks"
                              : c.family === "solana"
                                ? "SOL + selected tokens"
                                : `${c.ticker} balance`}
                          </span>
                        </span>
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      </button>
                    ))}
                  {step === "exchanges" &&
                    EXCHANGES.filter((e) => e.name.toLowerCase().includes(listQuery)).map((e) => (
                      <button
                        key={e.id}
                        aria-label={`${e.name} Account`}
                        onClick={() => {
                          setProvider(e.id);
                          setName(`${e.name} Account`);
                          setConsent(false);
                          move("exchange-notice");
                        }}
                        className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-2 py-3 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <ProviderLogo group="exchange" id={e.id} name={e.name} />
                        <span>
                          <span className="block text-sm font-bold">{e.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {supportsExchange(e.id)
                              ? "Live crypto balance sync"
                              : "Local setup only · sync not available"}
                          </span>
                        </span>
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      </button>
                    ))}
                  {step === "brokers" &&
                    BROKERS.filter((b) =>
                      `${b.name} ${b.region}`.toLowerCase().includes(listQuery),
                    ).map((b) => (
                      <button
                        key={b.id}
                        aria-label={`${b.name} import options`}
                        onClick={() => {
                          setBroker(b);
                          move("broker-detail");
                        }}
                        className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-2 py-3 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <ProviderLogo group="broker" id={b.id} name={b.name} />
                        <span>
                          <span className="block text-sm font-bold">{b.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {b.region} · file import
                          </span>
                        </span>
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      </button>
                    ))}
                </div>
                {!(
                  step === "wallets" ? WALLET_OPTIONS : step === "exchanges" ? EXCHANGES : BROKERS
                ).some(
                  (v) =>
                    v.name.toLowerCase().includes(listQuery) ||
                    ("family" in v &&
                      v.id === EVM_WALLET.id &&
                      `${EVM_NETWORKS.map((network) => `${network.name} ${network.id} ${network.ticker}`).join(" ")} metamask`
                        .toLowerCase()
                        .includes(listQuery)) ||
                    ("ticker" in v && String(v.ticker).toLowerCase().includes(listQuery)) ||
                    ("region" in v && String(v.region).toLowerCase().includes(listQuery)),
                ) && (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    No matches. Try another name.
                  </p>
                )}
                {step === "brokers" && (
                  <Button className="mt-3 w-full" variant="outline" asChild>
                    <Link
                      to="/import"
                      search={targetPortfolioId ? { portfolioId: targetPortfolioId } : {}}
                      onClick={() => onOpenChange(false)}
                    >
                      <Upload />
                      Import statement CSV
                    </Link>
                  </Button>
                )}
              </>
            )}
            {step === "exchange-notice" && (
              <div className="space-y-5">
                <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm leading-relaxed">
                  <p className="font-bold">Not all API histories are complete.</p>
                  <p className="mt-2 text-muted-foreground">
                    Exchanges may limit how far back trades, deposits and withdrawals can be
                    fetched. Some products, fees and rewards may not be included. Always compare
                    imported data with your exchange statements.
                  </p>
                </div>
                <p className="text-sm text-muted-foreground">
                  {supportsExchange(provider)
                    ? "Sync imports current crypto balances as transfers dated today, then records only changes. It does not import trades, cost basis, fiat cash, derivatives positions or Earn. Use CSV for history. Do not connect an account already counted in this portfolio."
                    : "This exchange supports local setup only. No live requests or transaction imports yet."}
                </p>
                <Button className="w-full" onClick={() => move("exchange-form")}>
                  I Understand
                </Button>
              </div>
            )}
            {(step === "wallet-form" || step === "exchange-form") && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setError("");
                  add.mutate();
                }}
                className="space-y-5"
              >
                <div className="space-y-2">
                  <Label htmlFor="connection-name">Connection name</Label>
                  <Input
                    id="connection-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={80}
                    required
                    disabled={add.isPending}
                  />
                </div>
                {portfolioPicker}
                {step === "wallet-form" ? (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="wallet-address">Public wallet address</Label>
                      <div className="flex gap-2">
                        <Input
                          id="wallet-address"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder={
                            chain?.family === "evm" ? "0x… or yourname.eth" : chain?.placeholder
                          }
                          autoComplete="off"
                          spellCheck={false}
                          maxLength={120}
                          required
                          disabled={add.isPending}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label="Paste address"
                          disabled={add.isPending}
                          onClick={async () => {
                            try {
                              setAddress((await navigator.clipboard.readText()).trim());
                            } catch {
                              toast.error(
                                "Clipboard unavailable. Paste the address into the field.",
                              );
                            }
                          }}
                        >
                          <ClipboardPaste className="h-4 w-4" />
                        </Button>
                      </div>
                      {address.trim() &&
                        !isValidAddress(provider, address) &&
                        !(chain?.family === "evm" && isEnsName(address)) && (
                          <p className="text-xs text-loss">
                            Enter a valid {chain?.name} public address.
                          </p>
                        )}
                      {walletAddress.resolving && (
                        <p role="status" className="text-xs text-muted-foreground">
                          Resolving .eth name…
                        </p>
                      )}
                      {walletAddress.ensName && publicAddress && (
                        <p role="status" className="break-all text-xs text-muted-foreground">
                          Resolved address: {publicAddress}. This connection will track this address
                          even if the name changes.
                        </p>
                      )}
                      {walletAddress.error && (
                        <div role="alert" className="text-xs text-loss">
                          {walletAddress.error}
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={walletAddress.retry}
                          >
                            Retry name lookup
                          </Button>
                        </div>
                      )}
                      <p className="text-xs text-muted-foreground">
                        Never enter a private key or recovery phrase.
                      </p>
                    </div>
                    <div className="rounded-xl border border-border bg-muted/40 p-4 text-xs leading-relaxed text-muted-foreground">
                      <p className="font-semibold text-foreground">
                        Current balances, not full transaction history
                      </p>
                      <p className="mt-2">
                        The first sync adds your current balances as transfers dated today. Later
                        syncs add only the difference. Cost basis and past trades are not known.
                        Don't connect a wallet whose balances are already in this portfolio.
                      </p>
                      <p className="mt-2">
                        {chain?.family === "evm"
                          ? "ERC-20 holdings are discovered through free indexers and checked on-chain. Unknown tokens have no automatic price. Staking, DeFi positions and NFTs are not imported."
                          : chain?.family === "solana"
                            ? "Only SOL and selected well-known tokens are checked. Unlisted tokens, staking and NFTs are not imported."
                            : chain?.family === "cardano"
                              ? "Only ADA at this address is checked; other tokens and staked rewards are not imported."
                              : "Only BTC at this address is checked, not every address in the wallet."}
                      </p>
                      {chain?.family === "evm" && (
                        <p className="mt-2">
                          Full ERC-20 discovery may be unavailable. Only verified, discovered and
                          previously tracked tokens are checked.
                        </p>
                      )}
                    </div>
                    <div className="flex justify-between border-b border-border pb-3 text-sm">
                      <span>Import NFTs</span>
                      <span className="text-xs text-muted-foreground">Not available yet</span>
                    </div>
                    <div className="flex justify-between gap-4 border-b border-border pb-3 text-sm">
                      <span>Future transaction notifications</span>
                      <span className="text-right text-xs text-muted-foreground">
                        Not available yet
                      </span>
                    </div>
                    <label className="flex items-start gap-3 text-xs leading-relaxed">
                      <input
                        type="checkbox"
                        checked={consent}
                        onChange={(e) => setConsent(e.target.checked)}
                        disabled={add.isPending}
                        className="mt-0.5 h-4 w-4 shrink-0"
                      />
                      <span>
                        I agree to send this public address or .eth name to{" "}
                        {chain?.family === "bitcoin"
                          ? "mempool.space / Blockstream"
                          : chain?.family === "cardano"
                            ? "Koios"
                            : chain?.family === "solana"
                              ? "Solana public RPC / PublicNode"
                              : EVM_SOURCE_NOTICE}{" "}
                        to check balances and show a preview. Nothing is added until I confirm; my
                        wallet remains read-only.
                      </span>
                    </label>
                    {chain?.family === "evm" && (
                      <details className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
                        <summary className="cursor-pointer font-semibold text-foreground">
                          Wallet data sources
                        </summary>
                        <div className="mt-3 space-y-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setRpcDialog(true)}
                          >
                            Configure RPC sources
                          </Button>
                          {Object.entries(customRpcs).map(([id, urls]) => (
                            <p key={id} className="break-all">
                              <strong>{chainById(id)?.name}:</strong> {urls.join(" · ")}
                              {BLOCKSCOUT_HOSTS[id] ? ` · ${BLOCKSCOUT_HOSTS[id]}` : ""}
                              {evmNetwork(id)?.routescanApi
                                ? ` · ${new URL(evmNetwork(id)!.routescanApi!).host}`
                                : ""}
                            </p>
                          ))}
                          <p>
                            Nodes switch automatically when a request fails. Free indexers may be
                            blocked or delayed; coverage warnings show gaps. No private keys are
                            requested.
                          </p>
                        </div>
                      </details>
                    )}
                    {!consent && (
                      <p className="text-xs text-muted-foreground">
                        Allow the balance check above to see networks and preview transfers. Nothing
                        is added until you confirm.
                      </p>
                    )}
                    <Button
                      type="button"
                      className="w-full"
                      disabled={
                        !consent ||
                        !publicAddress ||
                        walletAddress.resolving ||
                        scan.reads.some((r) => r.status === "reading") ||
                        add.isPending
                      }
                      onClick={() => {
                        saveCustomRpcs(customRpcs);
                        setHasFetched(true);
                        scan.retry();
                      }}
                    >
                      Fetch data
                    </Button>
                    {hasFetched && multiWallet && scan.reads.length > 0 && (
                      <NetworkSelector
                        reads={scan.reads}
                        selected={scan.selected}
                        onSelect={scan.select}
                        claimed={claimed}
                        onRetry={scan.retry}
                        disabled={add.isPending}
                      />
                    )}
                    {hasFetched && (
                      <WalletReadStatus
                        reads={scan.reads}
                        complete={scan.complete}
                        retry={scan.retry}
                        disabled={add.isPending}
                      />
                    )}
                    {hasFetched && scan.ready && (
                      <TransactionPreview
                        rows={previewRows}
                        portfolioName={previewPortfolio}
                        date={scan.date}
                        loading={!previewHistoryReady}
                      />
                    )}
                    {multiWallet && scan.complete && !scan.selected.length && (
                      <p className="text-xs text-muted-foreground">
                        Select at least one available network to connect. Empty networks can be
                        selected too.
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <div className="rounded-xl border border-border bg-muted/40 p-4 text-xs leading-relaxed text-muted-foreground">
                      <p className="font-semibold text-foreground">Read-only keys only</p>
                      <p className="mt-2">
                        Create a key in {exchange?.name} that can read your balances and
                        transactions. Disable trading, withdrawals and transfers. Purefolio only
                        calls balance endpoints; it cannot verify that your key has no other
                        permissions.
                        <span className="mt-2 block">{exchangeScope(provider)}</span>
                      </p>
                      <p className="mt-2">
                        Your API secret stays in this browser, never sent to a server or linked
                        devices. OKX and Bitget require relaying the API passphrase; KuCoin receives
                        only its signed hash. For live sync, your public API key and signed balance
                        request pass through Purefolio’s server to the exchange; balances return
                        without server storage. Keys are not encrypted on this device. Only use a
                        device you trust.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="connection-api-key">API key</Label>
                      <Input
                        id="connection-api-key"
                        type="password"
                        autoComplete="off"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        maxLength={512}
                        required
                        disabled={add.isPending}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="connection-api-secret">API secret</Label>
                      <Input
                        id="connection-api-secret"
                        type="password"
                        autoComplete="new-password"
                        value={apiSecret}
                        onChange={(e) => setApiSecret(e.target.value)}
                        maxLength={2048}
                        required
                        disabled={add.isPending}
                      />
                    </div>
                    {exchange?.passphrase && (
                      <div className="space-y-2">
                        <Label htmlFor="connection-passphrase">API passphrase</Label>
                        <Input
                          id="connection-passphrase"
                          type="password"
                          autoComplete="new-password"
                          value={passphrase}
                          onChange={(e) => setPassphrase(e.target.value)}
                          maxLength={512}
                          required
                          disabled={add.isPending}
                        />
                      </div>
                    )}
                    <label className="flex items-start gap-3 text-xs leading-relaxed">
                      <input
                        type="checkbox"
                        checked={consent}
                        onChange={(e) => setConsent(e.target.checked)}
                        disabled={add.isPending}
                        className="mt-0.5 h-4 w-4 shrink-0"
                      />
                      <span>
                        {supportsExchange(provider)
                          ? "These keys are read-only. I authorize Purefolio to relay my public API key, signed requests and API passphrase where required to this exchange, return crypto balances and add them to this portfolio. My secret stays on this device."
                          : "These keys are read-only. I understand they are stored on this device and this exchange has no live sync yet."}
                      </span>
                    </label>
                  </>
                )}
                {error && (
                  <p role="alert" className="text-sm text-loss">
                    {error}
                  </p>
                )}
                <Button
                  type="submit"
                  className="w-full"
                  disabled={
                    add.isPending ||
                    !consent ||
                    !name.trim() ||
                    (step === "wallet-form"
                      ? !publicAddress || !scan.ready || !previewHistoryReady
                      : !apiKey.trim() ||
                        !apiSecret.trim() ||
                        (!!exchange?.passphrase && !passphrase.trim()))
                  }
                >
                  {add.isPending ? (
                    <>
                      <LoaderCircle className="animate-spin" />
                      {step === "wallet-form" ? "Connecting…" : "Saving…"}
                    </>
                  ) : step === "wallet-form" ? (
                    <>
                      <Check />
                      {previewRows.length
                        ? `Connect Wallet & Add ${previewRows.length} ${previewRows.length === 1 ? "Transfer" : "Transfers"}`
                        : "Connect Wallet"}
                    </>
                  ) : supportsExchange(provider) ? (
                    "Connect & Sync Exchange"
                  ) : (
                    "Save Exchange Setup"
                  )}
                </Button>
                <p className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
                  <ShieldCheck className="h-3 w-3" />
                  {step === "wallet-form"
                    ? "No signatures. No spending access."
                    : "Your API secret stays on this device."}
                </p>
              </form>
            )}
            {step === "broker-detail" && (
              <div className="space-y-5">
                <div className="flex items-center gap-3">
                  <ProviderLogo
                    group="broker"
                    id={broker?.id ?? ""}
                    name={broker?.name ?? "Broker"}
                  />
                  <div>
                    <p className="font-bold">{broker?.name}</p>
                    <p className="text-xs text-muted-foreground">{broker?.region}</p>
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm leading-relaxed">
                  <p className="font-bold">Direct connection isn't available yet</p>
                  <p className="mt-2 text-muted-foreground">
                    Purefolio doesn't currently authorize or sync {broker?.name} accounts. No broker
                    password or API key is needed here.
                  </p>
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  You can import your transactions with an Excel or CSV file. Use the template on
                  the import page to arrange your broker's export into Purefolio's supported format;
                  a raw broker statement may need conversion.
                </p>
                <Button className="w-full" asChild>
                  <Link
                    to="/import"
                    search={targetPortfolioId ? { portfolioId: targetPortfolioId } : {}}
                    onClick={() => onOpenChange(false)}
                  >
                    <Upload />
                    Import transactions instead
                  </Link>
                </Button>
              </div>
            )}
            {step === "faq" && (
              <div className="space-y-5 text-sm leading-relaxed">
                <div>
                  <h3 className="font-bold">Where is my data kept?</h3>
                  <p className="mt-1 text-muted-foreground">
                    On your devices. Wallet addresses and connection names sync with devices you
                    have paired. Exchange keys stay only on the device where you saved them.
                  </p>
                </div>
                <div>
                  <h3 className="font-bold">Can Purefolio move my funds?</h3>
                  <p className="mt-1 text-muted-foreground">
                    No. Public wallet addresses provide read-only access. Never enter a private key
                    or seed phrase. Exchange keys should have trading and withdrawal permissions
                    disabled.
                  </p>
                </div>
                <div>
                  <h3 className="font-bold">What does wallet sync import?</h3>
                  <p className="mt-1 text-muted-foreground">
                    Current coin and ERC-20 balances where free indexers are available (otherwise
                    verified and tracked tokens), not historical trades. Changes are recorded as
                    transfers when you click Sync Now. Sync does not run while the app is closed.
                  </p>
                </div>
                <div>
                  <h3 className="font-bold">What about exchanges and brokers?</h3>
                  <p className="mt-1 text-muted-foreground">
                    Supported exchanges sync current crypto balances within the account scope shown
                    during setup, not trade history or fiat cash. Exchanges labeled local setup only
                    cannot sync yet. Broker accounts cannot be linked yet. Use a supported
                    spreadsheet or add transactions manually.
                  </p>
                </div>
                <Button variant="outline" className="w-full" asChild>
                  <Link to="/connections" onClick={() => onOpenChange(false)}>
                    Manage Connections
                  </Link>
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <AddTransactionDialog open={manual} onOpenChange={setManual} />
      <RpcSourcesDialog
        open={rpcDialog}
        onOpenChange={setRpcDialog}
        onSaved={() => setCustomRpcs(getCustomRpcs())}
      />
    </>
  );
}
