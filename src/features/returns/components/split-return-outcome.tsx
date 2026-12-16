import { cn } from "@/lib/utils";
import { formatCurrencyUSD, formatCurrencyVES } from "@/utils/formatters";
import type { ReturnOutcome } from "../return-display";

export function SplitReturnOutcome({ outcome }: { outcome: ReturnOutcome }) {
  if (!outcome.vesAction) return null;
  return (
    <div className="grid grid-cols-[auto_auto] items-baseline justify-start gap-x-2 gap-y-1 text-xs font-medium">
      <span>{outcome.label}</span>
      <span className={cn("data-value text-right font-semibold", outcome.className)}>
        {formatCurrencyUSD(outcome.usd)}
      </span>
      <span>{outcome.vesAction.label}</span>
      <span className={cn("data-value text-right font-semibold", outcome.vesAction.className)}>
        {formatCurrencyVES(outcome.ves)}
      </span>
    </div>
  );
}
