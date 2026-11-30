import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DISPLAY_CURRENCIES } from "@/lib/display-currency";
import { setSettings, useSettings } from "@/hooks/use-settings";

export function CurrencySelector() {
  const { currency } = useSettings();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="shrink-0" aria-label="Change display currency">
          <ArrowLeftRight />
          <span>{currency}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={currency}
          onValueChange={(value) => {
            const selected = DISPLAY_CURRENCIES.find((c) => c === value);
            if (selected) setSettings({ currency: selected });
          }}
        >
          {DISPLAY_CURRENCIES.map((c) => (
            <DropdownMenuRadioItem key={c} value={c}>
              {c}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
