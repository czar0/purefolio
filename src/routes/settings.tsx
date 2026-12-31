import { createFileRoute } from "@tanstack/react-router";
import { useLiveQuery } from "dexie-react-hooks";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app/AppShell";
import { Card, SectionTitle, Segmented } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { db, remove, save, uid } from "@/lib/db";
import { setSettings, useSettings, type Theme } from "@/hooks/use-settings";
import { DISPLAY_CURRENCIES } from "@/lib/display-currency";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Purefolio" },
      { name: "description", content: "Theme, currency and portfolios." },
      { property: "og:title", content: "Settings — Purefolio" },
      { property: "og:description", content: "Theme, currency and portfolios." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

const THEMES = ["Light", "Dark", "System"] as const;

function SettingsPage() {
  const s = useSettings();
  const portfolios = useLiveQuery(
    async () => (await db.portfolios.toArray()).filter((p) => !p.deleted),
    [],
  );
  const [newName, setNewName] = useState("");
  const themeLabel = ((s.theme[0] ?? "s").toUpperCase() +
    s.theme.slice(1)) as (typeof THEMES)[number];

  const deletePortfolio = async (id: string) => {
    if (!confirm("Delete this portfolio and all its transactions?")) return;
    const txs = await db.transactions.where("portfolioId").equals(id).primaryKeys();
    await remove("transactions", txs);
    await remove("portfolios", [id]);
    if (s.portfolioId === id) setSettings({ portfolioId: "all" });
  };

  return (
    <AppShell title="Settings">
      <SectionTitle title="Appearance" />
      <Card className="space-y-4 p-4">
        <div>
          <p className="mb-2 text-sm font-semibold">Theme</p>
          <Segmented
            options={THEMES}
            value={themeLabel}
            onChange={(v) => setSettings({ theme: v.toLowerCase() as Theme })}
            className="rounded-full bg-muted p-1 [&_[aria-selected=true]]:bg-primary [&_[aria-selected=true]]:text-primary-foreground"
          />
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold">Display currency</p>
          <Segmented
            options={DISPLAY_CURRENCIES}
            value={s.currency}
            onChange={(v) => setSettings({ currency: v })}
            className="rounded-full bg-muted p-1 [&_[aria-selected=true]]:bg-primary [&_[aria-selected=true]]:text-primary-foreground"
          />
        </div>
        <div className="flex items-center justify-between">
          <Label htmlFor="hide">Hide balances</Label>
          <Switch
            id="hide"
            checked={s.hideBalances}
            onCheckedChange={(v) => setSettings({ hideBalances: v })}
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="include-cash">Add available cash to portfolio value</Label>
          <Switch
            id="include-cash"
            checked={s.includeCashInTotal}
            onCheckedChange={(v) => setSettings({ includeCashInTotal: v })}
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="count-negative">
            Count transactions that cause a negative asset balance
          </Label>
          <Switch
            id="count-negative"
            checked={s.countNegativeTransactions}
            onCheckedChange={(v) => setSettings({ countNegativeTransactions: v })}
          />
        </div>
      </Card>

      <SectionTitle title="Data sources" />
      <Card className="space-y-4 p-4">
        <div>
          <p className="mb-2 text-sm font-semibold">Crypto prices & charts</p>
          <Segmented
            options={["Yahoo Finance", "CoinGecko"] as const}
            value={s.providers.crypto === "coingecko" ? "CoinGecko" : "Yahoo Finance"}
            onChange={(v) =>
              setSettings({
                providers: { ...s.providers, crypto: v === "CoinGecko" ? "coingecko" : "yahoo" },
              })
            }
            className="rounded-full bg-muted p-1 [&_[aria-selected=true]]:bg-primary [&_[aria-selected=true]]:text-primary-foreground"
          />
          <p className="mt-2 text-xs text-muted-foreground">
            Yahoo Finance is the default for faster loading. CoinGecko remains available; its free
            feed covers up to 1 year of history.
          </p>
        </div>
        <div>
          <Label htmlFor="coingecko-key">CoinGecko API key (optional, stored on this device)</Label>
          <Input
            id="coingecko-key"
            type="password"
            autoComplete="off"
            value={s.coingeckoApiKey}
            onChange={(e) => setSettings({ coingeckoApiKey: e.target.value })}
            placeholder="Demo or Pro API key"
          />
          <p className="mt-2 text-xs text-muted-foreground">
            Used for direct market requests on this device. Never synced or sent to Purefolio
            servers.
          </p>
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold">Stocks, ETFs & currencies</p>
          <Segmented
            options={["Yahoo Finance"] as const}
            value="Yahoo Finance"
            onChange={() => setSettings({ providers: { ...s.providers, market: "yahoo" } })}
            className="rounded-full bg-muted p-1 [&_[aria-selected=true]]:bg-primary [&_[aria-selected=true]]:text-primary-foreground"
          />
        </div>
      </Card>

      <SectionTitle title="Portfolios" />
      <Card className="divide-y divide-border">
        {(portfolios ?? []).map((p) => (
          <div key={p.id} className="flex items-center gap-2 p-3">
            <Input
              aria-label="Portfolio name"
              defaultValue={p.name}
              onBlur={(e) =>
                e.target.value.trim() &&
                e.target.value !== p.name &&
                void save("portfolios", [{ ...p, name: e.target.value.trim() }])
              }
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Delete ${p.name}`}
              onClick={() => void deletePortfolio(p.id)}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <form
          className="flex gap-2 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newName.trim()) return;
            void save("portfolios", [{ id: uid(), name: newName.trim(), updatedAt: 0 }]);
            setNewName("");
            toast.success("Portfolio added");
          }}
        >
          <Input
            placeholder="New portfolio name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <Button type="submit">Add</Button>
        </form>
      </Card>
      <p className="mt-6 text-center text-xs text-muted-foreground">
        Your data is stored only on your devices. Prices from CoinGecko and Yahoo Finance.
      </p>
    </AppShell>
  );
}
