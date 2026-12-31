import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
const { resolve } = vi.hoisted(() => ({ resolve: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => resolve }));
vi.mock("@/lib/wallet.functions", () => ({ resolveWalletName: {} }));
import { useWalletAddress } from "@/components/connections/use-wallet-address";
const address = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
describe("ENS wallet entry", () => {
  it("requires consent before resolving a .eth name", async () => {
    resolve.mockReset().mockResolvedValue({ ok: true, address });
    const { result, rerender } = renderHook(({ enabled }) => useWalletAddress("evm", "vitalik.eth", enabled), { initialProps: { enabled: false } });
    expect(result.current.address).toBe("");
    expect(resolve).not.toHaveBeenCalled();
    rerender({ enabled: true });
    await waitFor(() => expect(result.current.address).toBe(address));
    expect(result.current.ensName).toBe("vitalik.eth");
    expect(resolve).toHaveBeenCalledTimes(1);
    rerender({ enabled: false });
    expect(result.current.address).toBe("");
  });
  it("does not resolve raw addresses or names on non-EVM networks", () => {
    resolve.mockReset();
    const raw = renderHook(() => useWalletAddress("evm", address, true));
    expect(raw.result.current.address).toBe(address);
    const bitcoin = renderHook(() => useWalletAddress("bitcoin", "vitalik.eth", true));
    expect(bitcoin.result.current.address).toBe("");
    expect(resolve).not.toHaveBeenCalled();
  });
  it("does not use an old name's result and lets an unresolved name retry", async () => {
    let finish: ((data: { ok: true; address: string }) => void) | undefined;
    resolve.mockReset().mockImplementationOnce(() => new Promise((r) => { finish = r; })).mockResolvedValueOnce({ ok: false, error: "No address record" }).mockResolvedValueOnce({ ok: true, address });
    const { result, rerender } = renderHook(({ name }) => useWalletAddress("evm", name, true), { initialProps: { name: "old.eth" } });
    await waitFor(() => expect(resolve).toHaveBeenCalledTimes(1));
    rerender({ name: "new.eth" });
    await act(async () => finish?.({ ok: true, address }));
    expect(result.current.address).toBe("");
    await waitFor(() => expect(result.current.error).toBe("No address record"));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.address).toBe(address));
    expect(result.current.error).toBe("");
  });
});
