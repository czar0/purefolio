import { createFileRoute } from "@tanstack/react-router";
import { useLiveQuery } from "dexie-react-hooks";
import { Camera, QrCode, Trash2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app/AppShell";
import { Card, SectionTitle } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { db } from "@/lib/db";
import type { SyncStatus } from "@/lib/sync";
import { setSettings, useSettings } from "@/hooks/use-settings";
import { cn } from "@/lib/utils";
import { Capacitor } from "@capacitor/core";

export const Route = createFileRoute("/devices")({
  head: () => ({
    meta: [
      { title: "Linked devices — Purefolio" },
      { name: "description", content: "Link your devices with a QR code to keep them in sync." },
      { property: "og:title", content: "Linked devices — Purefolio" },
      {
        property: "og:description",
        content: "Link your devices with a QR code to keep them in sync.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Devices,
});

type SyncMod = typeof import("@/lib/sync");

function Devices() {
  const [mod, setMod] = useState<SyncMod | null>(null);
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [payload, setPayload] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [paste, setPaste] = useState("");
  const devices = useLiveQuery(() => db.devices.toArray(), []);
  const settings = useSettings();

  useEffect(() => {
    let off: (() => void) | undefined;
    void import("@/lib/sync").then((m) => {
      setMod(m);
      void m.startSync();
      off = m.subscribeSync((s) => {
        setStatus(s);
        if (s.error) toast.error(s.error);
      });
    });
    return () => {
      off?.();
    };
  }, []);

  const pair = (text: string) => {
    if (mod?.pairFromPayload(text)) {
      toast.success("Linking… keep both devices open");
      setScanning(false);
    } else toast.error("That isn't a Purefolio link code");
  };

  return (
    <AppShell title="Linked devices">
      <p className="mt-5 text-sm text-muted-foreground">
        Your portfolio lives only on your devices. Link another phone or computer by scanning a QR
        code; linked devices sync whenever both have the app open.
      </p>

      <div className="mt-4 flex items-center gap-2 text-sm">
        <span
          className={cn("h-2 w-2 rounded-full", status?.ready ? "bg-gain" : "bg-muted-foreground")}
        />
        {status?.ready ? "Ready to sync" : "Connecting…"}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Card className="flex flex-col items-center p-5 text-center">
          <QrCode className="h-6 w-6" />
          <p className="mt-2 font-bold">Show my code</p>
          <p className="text-xs text-muted-foreground">Scan it from the device you want to link.</p>
          {payload ? (
            <div className="mt-4 rounded-xl bg-[oklch(1_0_0)] p-3">
              <QRCodeSVG value={payload} size={180} />
            </div>
          ) : (
            <Button
              className="mt-4"
              disabled={!status?.ready || !mod}
              onClick={() => setPayload(mod!.newPairingPayload())}
            >
              Show QR code
            </Button>
          )}
          {payload && (
            <button
              className="mt-2 text-xs text-muted-foreground underline"
              onClick={() =>
                void navigator.clipboard.writeText(payload).then(() => toast.success("Code copied"))
              }
            >
              Copy code instead
            </button>
          )}
        </Card>
        <Card className="flex flex-col items-center p-5 text-center">
          <Camera className="h-6 w-6" />
          <p className="mt-2 font-bold">Scan a code</p>
          <p className="text-xs text-muted-foreground">
            Point your camera at the QR code on the other device.
          </p>
          {scanning ? (
            <Scanner onResult={pair} onClose={() => setScanning(false)} />
          ) : (
            <Button className="mt-4" disabled={!status?.ready} onClick={() => setScanning(true)}>
              Open camera
            </Button>
          )}
          <form
            className="mt-3 flex w-full gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              pair(paste);
            }}
          >
            <Input
              aria-label="Paste link code"
              placeholder="or paste a code"
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
            />
            <Button type="submit" variant="secondary" disabled={!paste}>
              Link
            </Button>
          </form>
        </Card>
      </div>

      <SectionTitle title="Linked devices" />
      <Card className="divide-y divide-border">
        {(devices ?? []).length === 0 && (
          <p className="p-4 text-sm text-muted-foreground">No devices linked yet.</p>
        )}
        {(devices ?? []).map((d) => {
          const online = status?.online.includes(d.peerId);
          return (
            <div
              key={d.peerId}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4"
            >
              <div className="min-w-0">
                <Label htmlFor={`device-${d.peerId}`} className="sr-only">
                  Name for {d.name}
                </Label>
                <DeviceNameInput
                  id={`device-${d.peerId}`}
                  initialName={d.name}
                  onSave={(name) => db.devices.update(d.peerId, { name })}
                />
                <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      online ? "bg-gain" : "bg-muted-foreground",
                    )}
                  />
                  {online
                    ? "Connected · syncing"
                    : `Last seen ${d.lastSeen ? new Date(d.lastSeen).toLocaleString() : "never"}`}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Unlink ${d.name}`}
                onClick={() => void mod?.unpair(d.peerId)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          );
        })}
      </Card>
    </AppShell>
  );
}

function DeviceNameInput({
  id,
  initialName,
  onSave,
}: {
  id: string;
  initialName: string;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(initialName);
  useEffect(() => setName(initialName), [initialName]);
  return (
    <Input
      id={id}
      className="h-9 font-bold"
      value={name}
      onChange={(e) => setName(e.target.value)}
      onBlur={() => {
        const trimmed = name.trim() || initialName;
        setName(trimmed);
        if (trimmed !== initialName) onSave(trimmed);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}

function Scanner({ onResult, onClose }: { onResult: (t: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let stop: (() => void) | undefined;
    let done = false;
    if (Capacitor.isNativePlatform()) {
      void import("@capacitor/barcode-scanner").then(
        async ({ CapacitorBarcodeScanner, CapacitorBarcodeScannerTypeHint }) => {
          try {
            const result = await CapacitorBarcodeScanner.scanBarcode({
              hint: CapacitorBarcodeScannerTypeHint.QR_CODE,
              scanInstructions: "Point the camera at the Purefolio link code",
            });
            if (!done && result.ScanResult) onResult(result.ScanResult);
          } catch {
            toast.error("Camera unavailable — paste the code instead");
            onClose();
          }
        },
      );
      return () => {
        done = true;
      };
    }
    void import("qr-scanner").then(({ default: QrScanner }) => {
      if (!ref.current || done) return;
      const s = new QrScanner(
        ref.current,
        (r) => {
          s.stop();
          onResult(r.data);
        },
        { returnDetailedScanResult: true, highlightScanRegion: true },
      );
      stop = () => {
        s.stop();
        s.destroy();
      };
      s.start().catch(() => {
        toast.error("Camera unavailable — paste the code instead");
        onClose();
      });
    });
    return () => {
      done = true;
      stop?.();
    };
  }, [onResult, onClose]);
  return (
    <div className="mt-4 w-full">
      <video
        ref={ref}
        className="aspect-square w-full rounded-xl bg-muted object-cover"
        muted
        playsInline
      />
      <Button variant="ghost" size="sm" className="mt-2" onClick={onClose}>
        Cancel
      </Button>
    </div>
  );
}
