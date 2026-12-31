import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConnectionFlow } from "@/components/connections/ConnectionFlow";

export function AddPortfolioEntry() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        aria-label="Add transaction"
        size="icon"
        onClick={() => setOpen(true)}
        className="fixed bottom-20 right-[max(1rem,calc(50%-21rem))] z-30 h-14 w-14 rounded-full bg-foreground text-background shadow-lg min-[900px]:right-[max(1rem,calc(50%-25rem))]"
      >
        <Plus />
      </Button>
      <ConnectionFlow open={open} onOpenChange={setOpen} />
    </>
  );
}
