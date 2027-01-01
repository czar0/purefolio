import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useLiveQuery } from "dexie-react-hooks";
import { FileSpreadsheet } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app/AppShell";
import { AssetIcon, Card, SectionTitle } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { db, save, uid } from "@/lib/db";
import {
  parsePortfolioRows,
  preparePortfolioImport,
  type ImportedTx,
} from "@/lib/portfolio-import";
import { computeHoldings } from "@/lib/holdings";
import { qty } from "@/hooks/use-money";
import { setSettings, useSettings } from "@/hooks/use-settings";

export const Route = createFileRoute("/import")({
  validateSearch: (search: Record<string, unknown>): { portfolioId?: string } =>
    typeof search["portfolioId"] === "string"
      ? { portfolioId: search["portfolioId"] as string }
      : {},
  head: () => ({
    meta: [
      { title: "Import portfolio — Purefolio" },
      {
        name: "description",
        content: "Import transactions from an Excel or CSV portfolio export.",
      },
      { property: "og:title", content: "Import portfolio — Purefolio" },
      {
        property: "og:description",
        content: "Import transactions from an Excel or CSV portfolio export.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ImportPage,
});

function ImportPage() {
  const navigate = useNavigate();
  const { portfolioId: requestedPortfolioId } = Route.useSearch();
  const { portfolioId } = useSettings();
  const portfolios = useLiveQuery(
    async () => (await db.portfolios.toArray()).filter((p) => !p.deleted),
    [],
  );
  const [parsed, setParsed] = useState<{
    txs: ImportedTx[];
    skipped: number;
    name: string;
    file: string;
  } | null>(null);
  const [target, setTarget] = useState<string>(
    requestedPortfolioId ?? (portfolioId === "all" ? "new" : portfolioId),
  );
  useEffect(() => {
    if (!portfolios) return;
    const requested = portfolios.find((p) => p.id === requestedPortfolioId);
    if (requested) setTarget(requested.id);
    else if (requestedPortfolioId) setTarget(portfolioId === "all" ? "new" : portfolioId);
  }, [portfolios, requestedPortfolioId, portfolioId]);
  const [busy, setBusy] = useState(false);

  const onFile = async (f: File) => {
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await f.arrayBuffer(), { type: "array", raw: true });
      const sheetName = wb.SheetNames[0] ?? "";
      const sheet = wb.Sheets[sheetName];
      if (!sheet) throw new Error("empty");
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { raw: true });
      const res = parsePortfolioRows(rows);
      if (!res.txs.length) {
        toast.error("No portfolio transactions found in this file");
        return;
      }
      const m = /^[a-z]+_(.*?)_\d+/g.exec(sheetName) ?? /^[a-z]+_(.*?)_\d+/g.exec(f.name);
      setParsed({ ...res, name: m?.[1]?.trim() || "Imported portfolio", file: f.name });
    } catch {
      toast.error("Couldn't read that file. Use a supported Excel or CSV portfolio export.");
    }
  };

  const assets = parsed
    ? computeHoldings(
        parsed.txs.map((t, i) => ({ ...t, id: String(i), updatedAt: 0, portfolioId: "preview" })),
        () => 1,
      )
        .map((h) => ({
          ticker: h.ticker,
          type: h.assetType,
          net: h.quantity,
          n: parsed.txs.filter(
            (t) =>
              t.symbol === h.symbol || t.quoteCurrency === h.ticker || t.feeCurrency === h.ticker,
          ).length,
        }))
        .sort((a, b) => b.n - a.n)
    : [];

  const commit = async () => {
    if (!parsed) return;
    setBusy(true);
    try {
      let pid = target;
      if (pid === "new") {
        pid = uid();
        await save("portfolios", [{ id: pid, name: parsed.name, updatedAt: 0 }]);
      }
      const existing = await db.transactions.where("portfolioId").equals(pid).toArray();
      const { fresh, repaired } = preparePortfolioImport(parsed.txs, existing);
      await save("transactions", [
        ...fresh.map((t) => ({ ...t, id: uid(), updatedAt: 0, portfolioId: pid })),
        ...repaired,
      ]);
      setSettings({ portfolioId: pid });
      toast.success(
        `Imported ${fresh.length} transactions${repaired.length ? `, corrected ${repaired.length} transactions` : ""}${parsed.txs.length - fresh.length - repaired.length ? `, skipped ${parsed.txs.length - fresh.length - repaired.length} already imported` : ""}`,
      );
      void navigate({ to: "/portfolio" });
    } catch {
      toast.error("Import could not be saved. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell title="Import portfolio">
      <p className="mt-5 text-sm text-muted-foreground">
        Export your portfolio (Excel or CSV), then pick the file here. Nothing leaves this device.
      </p>
      <label className="mt-4 flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed border-border p-8 text-center hover:bg-accent/40">
        <FileSpreadsheet className="h-8 w-8 text-muted-foreground" />
        <span className="mt-2 font-bold">{parsed ? parsed.file : "Choose a file"}</span>
        <span className="text-xs text-muted-foreground">.xlsx or .csv</span>
        <input
          type="file"
          accept=".xlsx,.xls,.csv"
          className="sr-only"
          aria-label="portfolio export file"
          onChange={(e) => e.target.files?.[0] && void onFile(e.target.files[0])}
        />
      </label>

      {parsed && (
        <>
          <SectionTitle title="Preview" />
          <Card className="p-4 text-sm">
            <p>
              <b>{parsed.txs.length}</b> transactions across <b>{assets.length}</b> assets
              {parsed.skipped > 0 && (
                <span className="text-muted-foreground">
                  {" "}
                  · {parsed.skipped} invalid or ambiguous rows skipped
                </span>
              )}
            </p>
            <label
              className="mt-3 block text-xs font-semibold text-muted-foreground"
              htmlFor="target"
            >
              Import into
            </label>
            <select
              id="target"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2"
            >
              <option value="new">New portfolio “{parsed.name}”</option>
              {(portfolios ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Card>
          <Card className="mt-3 divide-y divide-border">
            {assets.slice(0, 30).map((a) => (
              <div
                key={a.ticker + a.type}
                className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-sm"
              >
                <AssetIcon ticker={a.ticker} type={a.type} size={28} />
                <span className="truncate font-bold">{a.ticker}</span>
                <span className="tabular text-xs text-muted-foreground">
                  {a.n} tx · net {qty(Math.max(a.net, 0))}
                </span>
              </div>
            ))}
          </Card>
          <Button size="lg" className="mt-4 w-full" disabled={busy} onClick={() => void commit()}>
            {busy ? "Importing…" : "Import transactions"}
          </Button>
        </>
      )}
    </AppShell>
  );
}
