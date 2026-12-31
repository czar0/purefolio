import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { chainById, isValidAddress } from "@/lib/connection-catalog";
import { isEnsName } from "@/lib/wallet-sources";
import { resolveWalletName } from "@/lib/wallet.functions";
/** Resolve once before the seven-network scan; never send a name without consent. */
export function useWalletAddress(provider: string, input: string, enabled: boolean) {
  const value = input.trim();
  const ens = chainById(provider)?.family === "evm" && isEnsName(value);
  const resolve = useServerFn(resolveWalletName);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ key: "", address: "", error: "" });
  const key = enabled && ens ? `${value}|${attempt}` : "";
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void resolve({ data: { name: value } }).then((r) => {
        if (!cancelled) setState({ key, address: r.ok ? r.address : "", error: r.ok ? "" : r.error });
      }).catch(() => {
        if (!cancelled) setState({ key, address: "", error: "Name lookup unavailable. Retry or paste the public address." });
      });
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [key, value, resolve]);
  return {
    address: ens ? (state.key === key && key ? state.address : "") : (isValidAddress(provider, value) ? value : ""),
    ensName: ens ? value : "",
    resolving: !!key && state.key !== key,
    error: key && state.key === key ? state.error : "",
    retry: () => setAttempt((n) => n + 1),
  };
}
