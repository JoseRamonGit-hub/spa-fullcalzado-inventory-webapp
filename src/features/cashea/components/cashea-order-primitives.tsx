import { TicketPercent } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { CasheaOrderStatus } from "@/types";
import { formatCurrencyUSD } from "@/utils/formatters";
import { casheaOrderStatusBadgeVariants, casheaOrderStatusLabels } from "../cashea-constants";

export function CasheaOrderNumber({ value }: { value: string }) {
  return <span className="product-code text-[length:inherit]">#{value.replace(/^#+/, "")}</span>;
}

export function CasheaOrderStatusBadge({ status }: { status: CasheaOrderStatus }) {
  return <Badge variant={casheaOrderStatusBadgeVariants[status]}>{casheaOrderStatusLabels[status]}</Badge>;
}

export function CasheaCouponBadge({ amount }: { amount: number }) {
  return (
    <span className="bg-cashea-badge text-cashea-badge-foreground inline-flex items-center gap-1 rounded px-1.5 text-[0.6875rem] leading-4 font-medium whitespace-nowrap">
      <TicketPercent aria-hidden="true" className="size-3 shrink-0" />
      Cupón {formatCurrencyUSD(-amount)}
    </span>
  );
}
