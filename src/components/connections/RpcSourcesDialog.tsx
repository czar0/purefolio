import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { chainById, EVM_NETWORKS } from "@/lib/connection-catalog";
import {
  DEFAULT_WALLET_RPCS,
  getCustomRpcs,
  normalizeRpcUrl,
  saveCustomRpcs,
} from "@/lib/wallet-sources";

export function RpcSourcesDialog({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState(getCustomRpcs);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  useEffect(() => {
    if (open) {
      setValues(getCustomRpcs());
      setDraft({});
      setError("");
    }
  }, [open]);
  const update = (network: string, urls: string[]) => setValues((v) => ({ ...v, [network]: urls }));
  const add = (network: string) => {
    const url = normalizeRpcUrl(draft[network] ?? "");
    if (!url) {
      setError(
        "Enter a public HTTPS URL without credentials, fragments, or private network addresses.",
      );
      return;
    }
    if ((values[network] ?? []).length >= 8) {
      setError("Use at most 8 RPC endpoints per network.");
      return;
    }
    if (values[network]?.includes(url)) {
      setError("That endpoint is already listed.");
      return;
    }
    update(network, [...(values[network] ?? []), url]);
    setDraft((d) => ({ ...d, [network]: "" }));
    setError("");
  };
  const save = () => {
    saveCustomRpcs(values);
    onSaved();
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] max-w-2xl overflow-y-auto"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>Configure RPC sources</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          Endpoints stay on this device. Each network uses its ordered list for the next balance
          read.
        </p>
        <div className="space-y-4">
          {EVM_NETWORKS.map((network) => (
            <section key={network.id} className="space-y-2 rounded-xl border border-border p-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">{chainById(network.id)?.name ?? network.id}</h3>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => update(network.id, [...DEFAULT_WALLET_RPCS[network.id]!])}
                >
                  Restore defaults
                </Button>
              </div>
              {(values[network.id] ?? []).map((url, index) => (
                <div key={url} className="flex items-center gap-2">
                  <span className="w-5 text-right text-xs text-muted-foreground">{index + 1}</span>
                  <code className="min-w-0 flex-1 break-all text-xs">
                    {url}
                    {DEFAULT_WALLET_RPCS[network.id]?.includes(url) ? " · default" : " · custom"}
                  </code>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${url}`}
                    onClick={() =>
                      update(
                        network.id,
                        values[network.id]!.filter((v) => v !== url),
                      )
                    }
                  >
                    Remove
                  </Button>
                </div>
              ))}
              <div className="flex gap-2">
                <Input
                  aria-label={`${network.id} RPC URL`}
                  placeholder="https://rpc.example"
                  value={draft[network.id] ?? ""}
                  onChange={(e) => setDraft((d) => ({ ...d, [network.id]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      add(network.id);
                    }
                  }}
                />
                <Button variant="secondary" onClick={() => add(network.id)}>
                  Add
                </Button>
              </div>
            </section>
          ))}
        </div>
        {error && (
          <p role="alert" className="text-xs text-loss">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setValues({ ...DEFAULT_WALLET_RPCS });
              setError("");
            }}
          >
            Restore all defaults
          </Button>
          <Button onClick={save}>Save RPC sources</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
