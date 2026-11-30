import { useSyncExternalStore } from "react";
import type { DisplayCurrency } from "@/lib/display-currency";
import type { Range } from "./use-history";
import { DEFAULT_PROVIDERS, type DataProviders } from "@/lib/types";

export type Theme = "light" | "dark" | "system";
export interface Settings {
  theme: Theme;
  currency: DisplayCurrency;
  range: Range;
  hideBalances: boolean;
  portfolioId: string | "all";
  deviceName: string;
  includeCashInTotal: boolean;
  countNegativeTransactions: boolean;
  providers: DataProviders;
  coingeckoApiKey: string;
}
const KEY = "purefolio-settings";
const YAHOO_DEFAULT_MIGRATION = "purefolio-yahoo-provider-default";
const DEFAULTS: Settings = {
  theme: "system",
  currency: "USD",
  range: "1M",
  hideBalances: false,
  portfolioId: "all",
  deviceName: "",
  includeCashInTotal: false,
  countNegativeTransactions: true,
  providers: DEFAULT_PROVIDERS,
  coingeckoApiKey: "",
};

let current: Settings = DEFAULTS;
let loaded = false;
const subs = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
    const providers = { ...DEFAULT_PROVIDERS, ...saved.providers };
    // Existing devices used CoinGecko before Yahoo became the faster default.
    // Migrate once so a later, deliberate CoinGecko selection still persists.
    const migrateToYahoo = localStorage.getItem(YAHOO_DEFAULT_MIGRATION) !== "1";
    if (migrateToYahoo) {
      providers.crypto = "yahoo";
      localStorage.setItem(YAHOO_DEFAULT_MIGRATION, "1");
    }
    current = { ...DEFAULTS, ...saved, providers };
    if (migrateToYahoo || !localStorage.getItem(KEY))
      localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    current = DEFAULTS;
  }
}

export function applyTheme(theme: Theme) {
  const dark =
    theme === "dark" ||
    (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function setSettings(patch: Partial<Settings>) {
  load();
  current = { ...current, ...patch };
  localStorage.setItem(KEY, JSON.stringify(current));
  if (patch.theme) applyTheme(patch.theme);
  subs.forEach((s) => s());
}

export function getSettings(): Settings {
  load();
  return current;
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    getSettings,
    () => DEFAULTS,
  );
}

/** Inline script run before paint so the saved theme never flashes. */
export const THEME_BOOT = `try{var s=JSON.parse(localStorage.getItem("${KEY}")||"{}");var t=s.theme||"system";if(t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;
