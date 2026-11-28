import { TicketPercent } from "lucide-react";
import { formatCurrencyUSD } from "@/utils/formatters";

export function CasheaCouponBadge({ amount }: { amount: number }) {
  return (
    <span className="border-cashea-badge-border bg-cashea-badge text-cashea-badge-foreground inline-flex w-fit items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-xs font-semibold">
      <TicketPercent aria-hidden="true" className="size-3.5 shrink-0" />
      Cupón {formatCurrencyUSD(-amount)}
    </span>
  );
}
