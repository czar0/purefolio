import { describe, expect, it } from "vitest";
import {
  benchmarkValue,
  DISPLAY_CURRENCIES,
  displayRate,
  formatDisplayAmount,
} from "@/lib/display-currency";
import { periodChange } from "@/lib/period-performance";
import { getSettings, setSettings } from "@/hooks/use-settings";

describe("Shared portfolio display", () => {
  it("retains the selected 1Y period for subsequent asset views", () => {
    setSettings({ range: "1Y" });
    expect(getSettings().range).toBe("1Y");
    expect(JSON.parse(localStorage.getItem("purefolio-settings") ?? "{}").range).toBe("1Y");
  });
  it("offers exactly EUR, USD, ETH and BTC", () => {
    expect(DISPLAY_CURRENCIES).toEqual(["EUR", "USD", "ETH", "BTC"]);
  });
  it("converts USD amounts into ETH and BTC without treating them as ISO currency codes", () => {
    const prices = new Map([
      ["EUR", 1.25],
      ["ETH-USD", 2000],
      ["BTC-USD", 50000],
    ]);
    expect(displayRate("EUR", prices)).toBe(0.8);
    expect(displayRate("USD", prices)).toBe(1);
    expect(displayRate("ETH", prices)).toBe(0.0005);
    expect(displayRate("BTC", prices)).toBe(0.00002);
    expect(formatDisplayAmount(0.12345678, "BTC")).toBe("0.12345678 BTC");
  });
  it("uses historical crypto prices so one ETH stays one ETH through price changes", () => {
    expect(benchmarkValue(1000, 1000, 2000)).toBe(2000);
    expect(periodChange(2000, benchmarkValue(1000, 1000, 2000))).toEqual({ usd: 0, pct: 0 });
  });
  it("calculates selected-period value change rather than lifetime cost gain", () => {
    expect(periodChange(1500, 1000)).toEqual({ usd: 500, pct: 50 });
    expect(periodChange(1500, 0)).toBeNull();
    expect(periodChange(1500, undefined)).toBeNull();
  });
});
