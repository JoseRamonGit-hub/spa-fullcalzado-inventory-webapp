import { TicketPercent } from "lucide-react";
import { formatCurrencyUSD } from "@/utils/formatters";

export function CasheaCouponBadge({ amount }: { amount: number }) {
  return (
    <span className="bg-cashea-badge text-cashea-badge-foreground inline-flex items-center gap-1 rounded px-1.5 text-[0.6875rem] leading-4 font-medium whitespace-nowrap">
      <TicketPercent aria-hidden="true" className="size-3 shrink-0" />
      Cupón {formatCurrencyUSD(-amount)}
    </span>
  );
}
