import { beforeEach, describe, expect, it, vi } from "vitest";

describe("market provider settings", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it("uses Yahoo Finance for crypto and other markets by default", async () => {
    const { getSettings } = await import("@/hooks/use-settings");
    expect(getSettings().providers).toEqual({ crypto: "yahoo", market: "yahoo" });
  });

  it("moves an existing CoinGecko setup back to Yahoo once", async () => {
    localStorage.setItem(
      "purefolio-settings",
      JSON.stringify({ providers: { crypto: "coingecko", market: "yahoo" } }),
    );
    const { getSettings } = await import("@/hooks/use-settings");
    expect(getSettings().providers.crypto).toBe("yahoo");
    expect(JSON.parse(localStorage.getItem("purefolio-settings") ?? "{}").providers.crypto).toBe(
      "yahoo",
    );
  });

  it("keeps CoinGecko when the user selects it after the migration", async () => {
    const { getSettings, setSettings } = await import("@/hooks/use-settings");
    setSettings({ providers: { crypto: "coingecko", market: "yahoo" } });
    vi.resetModules();
    const reloaded = await import("@/hooks/use-settings");
    expect(getSettings().providers.crypto).toBe("coingecko");
    expect(reloaded.getSettings().providers.crypto).toBe("coingecko");
  });
});
