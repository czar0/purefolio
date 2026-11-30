import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Banknote, Plus, Upload, PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AddTransactionDialog } from "./AddTransaction";

export function AddPortfolioEntry() {
  const [open, setOpen] = useState(false);
  const [manual, setManual] = useState(false);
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
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Add to your portfolio</DialogTitle>
          </DialogHeader>
          <div className="divide-y divide-border">
            <Button
              variant="ghost"
              className="h-20 w-full justify-start gap-4 text-base"
              onClick={() => {
                setOpen(false);
                setManual(true);
              }}
            >
              <PencilLine />
              Add Manual Transaction
            </Button>
            <Button variant="ghost" className="h-20 w-full justify-start gap-4 text-base" asChild>
              <Link to="/import" onClick={() => setOpen(false)}>
                <Upload />
                Import Excel / CSV File
              </Link>
            </Button>
            <Button variant="ghost" className="h-20 w-full justify-start gap-4 text-base" asChild>
              <Link to="/cash" onClick={() => setOpen(false)}>
                <Banknote />
                Manage Available Cash
              </Link>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <AddTransactionDialog open={manual} onOpenChange={setManual} />
    </>
  );
}
