import { Link, useRouterState } from "@tanstack/react-router";
import { useLiveQuery } from "dexie-react-hooks";
import {
  BarChart3,
  Cable,
  Eye,
  EyeOff,
  Home,
  Menu,
  PieChart,
  Search,
  Settings,
  Smartphone,
  Star,
  Triangle,
  Upload,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { db, ensureDefaultPortfolio } from "@/lib/db";
import { setSettings, useSettings } from "@/hooks/use-settings";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import logo from "@/assets/purefolio-logo-256.png";

const TABS = [
  { to: "/", label: "Home", icon: Home },
  { to: "/markets", label: "Markets", icon: BarChart3 },
  { to: "/portfolio", label: "Portfolio", icon: Triangle },
  { to: "/insights", label: "Insights", icon: PieChart },
  { to: "/following", label: "Following", icon: Star },
] as const;

let booted = false;

export function AppShell({
  title,
  children,
  action,
  hideSearch = false,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  hideSearch?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const settings = useSettings();
  const portfolios = useLiveQuery(
    async () => (await db.portfolios.toArray()).filter((p) => !p.deleted),
    [],
  );

  useEffect(() => {
    if (booted) return;
    booted = true;
    void ensureDefaultPortfolio();
    void import("@/lib/sync").then((m) => m.startSync());
  }, []);

  return (
    <>
      <div className="app-shell bg-background">
        <header className="shrink-0 border-b border-border/50 bg-background/85 backdrop-blur-md">
          <div className="mx-auto grid max-w-2xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-4 py-3">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Open menu"
              onClick={() => setOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <h1 className="truncate text-center text-lg font-extrabold tracking-tight">{title}</h1>
            <div className="flex items-center gap-1">
              {action}
              {!hideSearch && (
                <Link
                  to="/markets"
                  search={{ q: "" }}
                  aria-label="Search"
                  className="rounded-full p-2 hover:bg-accent"
                >
                  <Search className="h-5 w-5" />
                </Link>
              )}
            </div>
          </div>
        </header>

        <main className="app-main mx-auto max-w-2xl px-4">{children}</main>
        <nav className="app-bottom-nav shrink-0 border-t border-border/60 bg-background/95 backdrop-blur-md">
          <div className="app-bottom-nav__inner">
            {TABS.map(({ to, label, icon: Icon }) => {
              const active = to === "/" ? path === "/" : path.startsWith(to);
              return (
                <Link
                  key={to}
                  to={to}
                  className={cn(
                    "flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 px-0.5 py-2 text-[10px] font-semibold leading-tight",
                    active ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  <Icon className="h-5 w-5" strokeWidth={active ? 2.5 : 1.8} />
                  {label}
                </Link>
              );
            })}
          </div>
        </nav>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-80 bg-sidebar">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2 text-left text-xl font-extrabold">
              <img src={logo} alt="" width={28} height={28} className="h-7 w-7" />
              Purefolio
            </SheetTitle>
          </SheetHeader>
          <div className="space-y-6 px-4">
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Portfolios
              </p>
              <div className="space-y-1">
                {[{ id: "all", name: "All portfolios" }, ...(portfolios ?? [])].map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setSettings({ portfolioId: p.id });
                      setOpen(false);
                    }}
                    className={cn(
                      "w-full rounded-xl px-3 py-2 text-left text-sm font-semibold",
                      settings.portfolioId === p.id
                        ? "bg-sidebar-accent"
                        : "hover:bg-sidebar-accent/60",
                    )}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <button
                onClick={() => setSettings({ hideBalances: !settings.hideBalances })}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-sidebar-accent/60"
              >
                {settings.hideBalances ? (
                  <Eye className="h-4 w-4" />
                ) : (
                  <EyeOff className="h-4 w-4" />
                )}
                {settings.hideBalances ? "Show balances" : "Hide balances"}
              </button>
              {[
                { to: "/connections", label: "Connections", icon: Cable },
                { to: "/devices", label: "Linked devices", icon: Smartphone },
                { to: "/import", label: "Import portfolio", icon: Upload },
                { to: "/settings", label: "Settings", icon: Settings },
              ].map(({ to, label, icon: Icon }) => (
                <Link
                  key={to}
                  to={to}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-sidebar-accent/60"
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </Link>
              ))}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
