import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useWalletScan } from "@/components/connections/use-wallet-scan";
import { EVM_NETWORKS } from "@/lib/connection-catalog";
import type { FetchBalances } from "@/lib/connection-sync";
import type { WalletBalancesResult } from "@/lib/wallet.functions";
const address = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const amount = (chain: string) => (chain === "ethereum" ? 1 : chain === "base" ? 0.2 : 0);
const response = (chain: string): WalletBalancesResult => ({
  ok: true,
  balances: [{ symbol: "ETH-USD", ticker: "ETH", name: "Ethereum", amount: amount(chain) }],
});
describe("Pre-add wallet scanner", () => {
  it("does not send an address without consent, or an invalid address", async () => {
    const read = vi.fn<FetchBalances>();
    const { rerender } = renderHook(
      ({ enabled, value }) => useWalletScan("evm", value, enabled, read, new Map()),
      { initialProps: { enabled: false, value: address } },
    );
    expect(read).not.toHaveBeenCalled();
    rerender({ enabled: true, value: "0x123" });
    expect(read).not.toHaveBeenCalled();
  });
  it("suggests only funded available networks and lets the user override the selection", async () => {
    const read = vi.fn<FetchBalances>(async ({ data }) => response(data.chain));
    const { result } = renderHook(() =>
      useWalletScan("evm", address, true, read, new Map([["base", "Existing"]])),
    );
    await waitFor(() => expect(result.current.complete).toBe(true));
    expect(read).toHaveBeenCalledTimes(EVM_NETWORKS.length);
    expect(result.current.selected).toEqual(["ethereum"]);
    expect(result.current.balances.every((b) => b.network === "ethereum")).toBe(true);
    act(() => result.current.select(["arbitrum"]));
    expect(result.current.ready).toBe(true);
    expect(result.current.balances[0]?.amount).toBe(0);
    act(() => result.current.select([]));
    expect(result.current.ready).toBe(false);
  });
  it("does not re-fetch the snapshot when a just-saved connection claims networks", async () => {
    const read = vi.fn<FetchBalances>(async ({ data }) => response(data.chain));
    const { result, rerender } = renderHook(
      ({ claimed }) => useWalletScan("evm", address, true, read, claimed),
      { initialProps: { claimed: new Map<string, string>() } },
    );
    await waitFor(() => expect(result.current.complete).toBe(true));
    expect(read).toHaveBeenCalledTimes(EVM_NETWORKS.length);
    rerender({ claimed: new Map([["ethereum", "Saved wallet"]]) });
    expect(read).toHaveBeenCalledTimes(EVM_NETWORKS.length);
    expect(result.current.selected).toEqual(["base"]);
  });
  it("management sends previously tracked contracts and preserves coverage warnings", async () => {
    const token = {
      network: "base",
      contractAddress: "0x1111111111111111111111111111111111111111",
      ticker: "NEW",
      name: "New",
      symbol: "erc20:base:0x1111111111111111111111111111111111111111",
      decimals: 6,
    };
    const read = vi.fn<FetchBalances>(async ({ data }) => ({
      ok: true,
      balances: [{ ...token, amount: data.chain === "base" ? 0 : 1 }],
      warnings: data.chain === "base" ? ["Base discovery unavailable"] : [],
    }));
    const { result } = renderHook(() =>
      useWalletScan("evm", address, true, read, new Map(), ["base"], [token]),
    );
    await waitFor(() => expect(result.current.complete).toBe(true));
    expect(read).toHaveBeenCalledWith({ data: { chain: "base", address, tokens: [token] } });
    expect(read).toHaveBeenCalledWith({ data: { chain: "ethereum", address } });
    expect(result.current.warnings).toEqual(["Base discovery unavailable"]);
    expect(result.current.balances[0]?.amount).toBe(0);
  });
  it("marks failed networks distinctly and keeps successfully read networks usable", async () => {
    const read: FetchBalances = async ({ data }) =>
      data.chain === "ethereum" ? { ok: false, error: "Unavailable" } : response(data.chain);
    const { result } = renderHook(() => useWalletScan("evm", address, true, read, new Map()));
    await waitFor(() => expect(result.current.complete).toBe(true));
    expect(result.current.reads.find((r) => r.id === "ethereum")?.status).toBe("failed");
    expect(result.current.selected).toEqual(["base"]);
    expect(result.current.ready).toBe(true);
  });
  it("discards an old address lookup and clears the preview when permission is revoked", async () => {
    const pending: ((r: WalletBalancesResult) => void)[] = [];
    const read: FetchBalances = () => new Promise((resolve) => pending.push(resolve));
    const { result, rerender } = renderHook(
      ({ enabled, value }) => useWalletScan("bitcoin", value, enabled, read, new Map()),
      { initialProps: { enabled: true, value: "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa" } },
    );
    rerender({ enabled: true, value: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh" });
    await act(async () => pending[0]?.(response("ethereum")));
    expect(result.current.ready).toBe(false);
    await act(async () => pending[1]?.(response("base")));
    expect(result.current.balances[0]?.amount).toBe(0.2);
    rerender({ enabled: false, value: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh" });
    expect(result.current.ready).toBe(false);
    expect(result.current.balances).toEqual([]);
  });
});
