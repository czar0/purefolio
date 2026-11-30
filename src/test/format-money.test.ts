import { describe, expect, it } from "vitest";
import { formatNativeAmount } from "@/lib/format-money";

describe("native transaction amounts", () => {
  it("formats USDC without an invalid-currency exception", () => {
    expect(formatNativeAmount(2500, "USDC")).toBe("2,500.00 USDC");
  });
  it("preserves small crypto fees", () => {
    expect(formatNativeAmount(0.00001234, "USDT")).toBe("0.00001234 USDT");
  });
  it("formats negative crypto cash balances", () => {
    expect(formatNativeAmount(-2502, "USDC")).toBe("-2,502.00 USDC");
  });
  it("keeps standard fiat formatting", () => {
    expect(formatNativeAmount(2500, "USD")).toBe("$2,500.00");
    expect(formatNativeAmount(2500, "EUR")).toBe("€2,500.00");
  });
});
