import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { db, remove, save, uid } from "@/lib/db";
import { setSettings, useSettings } from "@/hooks/use-settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Portfolio } from "@/lib/types";

export function PortfolioManagement({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const settings = useSettings();
  const data = useLiveQuery(
    async () => ({
      portfolios: (await db.portfolios.toArray()).filter((p) => !p.deleted),
      transactions: (await db.transactions.toArray()).filter((t) => !t.deleted),
    }),
    [],
  );
  const [tab, setTab] = useState("portfolios");
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<Portfolio | null>(null);
  const [deleting, setDeleting] = useState<Portfolio | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await save("portfolios", [
        { ...(editing ?? {}), id: editing?.id ?? uid(), name: name.trim(), updatedAt: 0 },
      ]);
      setName("");
      setEditing(null);
      toast.success(editing ? "Portfolio renamed" : "Portfolio created");
    } catch {
      toast.error("Portfolio could not be saved");
    } finally {
      setBusy(false);
    }
  }
  async function deletePortfolio() {
    if (!deleting) return;
    setBusy(true);
    try {
      await remove(
        "transactions",
        (data?.transactions ?? []).filter((t) => t.portfolioId === deleting.id).map((t) => t.id),
      );
      await remove("portfolios", [deleting.id]);
      if (settings.portfolioId === deleting.id) setSettings({ portfolioId: "all" });
      setDeleting(null);
      toast.success("Portfolio deleted");
    } catch {
      toast.error("Portfolio could not be deleted");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>Portfolio Management</DialogTitle>
        </DialogHeader>
        <div className="flex border-b border-border" role="tablist">
          <Button
            variant="ghost"
            role="tab"
            aria-selected={tab === "portfolios"}
            onClick={() => setTab("portfolios")}
            className={
              tab === "portfolios"
                ? "border-b-2 border-foreground rounded-none"
                : "text-muted-foreground"
            }
          >
            My Portfolios
          </Button>
          <Button
            variant="ghost"
            role="tab"
            aria-selected={tab === "settings"}
            onClick={() => setTab("settings")}
            className={
              tab === "settings"
                ? "border-b-2 border-foreground rounded-none"
                : "text-muted-foreground"
            }
          >
            Portfolio Settings
          </Button>
        </div>
        {deleting ? (
          <div className="space-y-4">
            <p className="text-sm">
              Delete <strong>{deleting.name}</strong> and all its transactions? This cannot be
              undone.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeleting(null)}>
                Cancel
              </Button>
              <Button variant="destructive" disabled={busy} onClick={() => void deletePortfolio()}>
                Delete portfolio
              </Button>
            </div>
          </div>
        ) : tab === "portfolios" ? (
          <>
            <form className="flex gap-2" onSubmit={submit}>
              <Input
                aria-label={editing ? "Rename portfolio" : "New portfolio name"}
                placeholder={editing ? "Portfolio name" : "New portfolio name"}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={80}
              />
              <Button
                type="submit"
                size="icon"
                title={editing ? "Save name" : "Create portfolio"}
                aria-label={editing ? "Save name" : "Create portfolio"}
                disabled={busy || !name.trim()}
              >
                <Plus />
              </Button>
              {editing && (
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => {
                    setEditing(null);
                    setName("");
                  }}
                >
                  Cancel
                </Button>
              )}
            </form>
            <Button
              variant="outline"
              onClick={() => {
                setSettings({ portfolioId: "all" });
                onOpenChange(false);
              }}
            >
              All portfolios
            </Button>
            <div className="divide-y divide-border">
              {data?.portfolios.map((p) => {
                const rows = data.transactions.filter((t) => t.portfolioId === p.id);
                const count = new Set(
                  rows.filter((t) => t.assetType !== "FIAT").map((t) => t.symbol),
                ).size;
                return (
                  <div key={p.id} className="flex items-center gap-1 py-3">
                    <Button
                      variant="ghost"
                      className="h-auto min-w-0 flex-1 justify-start px-2 text-left"
                      onClick={() => {
                        setSettings({ portfolioId: p.id });
                        onOpenChange(false);
                      }}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-bold">{p.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {count} assets · {rows.length} transactions
                          {settings.portfolioId === p.id ? " · Selected" : ""}
                        </span>
                      </span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Rename ${p.name}`}
                      title="Rename"
                      onClick={() => {
                        setEditing(p);
                        setName(p.name);
                      }}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${p.name}`}
                      title="Delete"
                      onClick={() => setDeleting(p)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div className="space-y-5">
            <div>
              <p className="mb-2 text-sm font-semibold">Display currency</p>
              <div className="flex gap-2">
                {(["USD", "EUR"] as const).map((c) => (
                  <Button
                    key={c}
                    variant={settings.currency === c ? "secondary" : "outline"}
                    onClick={() => setSettings({ currency: c })}
                  >
                    {c}
                  </Button>
                ))}
              </div>
            </div>
            <label className="flex items-center justify-between gap-3 text-sm">
              Hide balances
              <Switch
                checked={settings.hideBalances}
                onCheckedChange={(v) => setSettings({ hideBalances: v })}
              />
            </label>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
