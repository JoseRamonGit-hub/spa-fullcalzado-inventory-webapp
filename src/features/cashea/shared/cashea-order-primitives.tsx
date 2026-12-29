import { ArrowLeftRight, TicketPercent, TriangleAlert } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getBusinessDotStyle, getBusinessTheme } from "@/features/business";
import { cn } from "@/lib/utils";
import type { Business, CasheaOrder, CasheaOrderStatus, CasheaVoidReason } from "@/types";
import { formatCurrencyUSD, formatInteger, formatCurrencyVES } from "@/utils/formatters";
import type { ReconciledBusinessGroup } from "../reconciliation/reconcile-cashea-weekly-report";
import { casheaOrderStatusBadgeVariants, casheaOrderStatusLabels } from "../data/cashea-constants";
import { formatCasheaOrderNumber, formatSignedDiscrepancyUsd } from "../data/cashea-receivables";
import { CasheaLogoIcon } from "./cashea-logo-icon";

export function CasheaReportAlly({ name }: { name: string }) {
  const displayName =
    name === name.toUpperCase()
      ? name.replace(/\p{L}{4,}/gu, (word) => word[0] + word.slice(1).toLocaleLowerCase("es-VE"))
      : name;
  return <span title={name}>{displayName}</span>;
}

export function CasheaInvoiceNumber({ value, withLabel = false }: { value: string; withLabel?: boolean }) {
  if (value === "No documentada") {
    return (
      <span title="Los documentos disponibles no permiten verificar el número de factura.">
        {withLabel ? "Número de factura desconocido" : "N.º desconocido"}
      </span>
    );
  }
  if (value === "Sin factura") return <span title="Venta registrada sin factura individual">Sin factura</span>;
  return withLabel ? `Factura ${value}` : value;
}

export function CasheaOrderNumber({
  value,
  deposit,
  registeredElsewhere,
}: {
  value: string;
  deposit?: CasheaOrder["deposit"];
  registeredElsewhere?: string;
}) {
  const number = <span className="product-code text-[length:inherit]">{formatCasheaOrderNumber(value)}</span>;
  const businessNote = deposit?.report_business_id
    ? `Cobrada con el reporte de ${deposit.report_business?.name ?? "otro negocio"}`
    : registeredElsewhere && `Registrada en ${registeredElsewhere}`;
  if (!businessNote) return number;

  return (
    <span className="inline-flex items-center gap-1">
      {number}
      <Tooltip>
        <TooltipTrigger
          aria-label={businessNote}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex size-6 cursor-help items-center justify-center rounded-sm focus-visible:ring-2"
        >
          <ArrowLeftRight className="size-3.5" aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent className="max-w-64" sideOffset={4}>
          {businessNote}
        </TooltipContent>
      </Tooltip>
    </span>
  );
}

export function CasheaOrderStatusBadge({ status }: { status: CasheaOrderStatus }) {
  return <Badge variant={casheaOrderStatusBadgeVariants[status]}>{casheaOrderStatusLabels[status]}</Badge>;
}

type CasheaDiscrepancyBadgeProps = {
  saleTotalUsd?: number | null;
  orderTotalUsd?: number | null;
  discrepancyUsd?: number | null;
  label?: string;
  className?: string;
};

export function CasheaDiscrepancyBadge({
  saleTotalUsd,
  orderTotalUsd,
  discrepancyUsd,
  label = "Discrepancia",
  className,
}: CasheaDiscrepancyBadgeProps) {
  const details =
    saleTotalUsd != null && orderTotalUsd != null
      ? [
          `Venta ${formatCurrencyUSD(saleTotalUsd)}`,
          `Orden ${formatCurrencyUSD(orderTotalUsd)}`,
          discrepancyUsd != null ? `(${formatSignedDiscrepancyUsd(discrepancyUsd)})` : null,
          "Pendiente de revisión",
        ]
          .filter(Boolean)
          .join(" · ")
      : "Discrepancia pendiente de revisión";

  return (
    <Badge variant="warning" title={details} className={cn("gap-1 whitespace-nowrap", className)}>
      <TriangleAlert className="size-3 shrink-0" aria-hidden="true" />
      {label}
    </Badge>
  );
}

type CasheaOrderLinkBadgeProps = {
  orderId: string;
  orderNumber: string;
  status?: CasheaOrderStatus;
  voidReason?: CasheaVoidReason | null;
  stopPropagation?: boolean;
  className?: string;
};

export function CasheaOrderLinkBadge({
  orderId,
  orderNumber,
  status,
  voidReason,
  stopPropagation = false,
  className,
}: CasheaOrderLinkBadgeProps) {
  const isVoided = status === "voided";
  const label = isVoided
    ? voidReason === "customer_return"
      ? `Ver orden Cashea ${orderNumber} (Anulada por devolución)`
      : `Ver orden Cashea ${orderNumber} (Anulada)`
    : `Ver orden Cashea ${orderNumber}`;

  return (
    <Link
      to="/receivables/cashea"
      search={{ orderId, onlyOrder: true }}
      title={label}
      aria-label={label}
      onClick={stopPropagation ? (event) => event.stopPropagation() : undefined}
      className={cn(
        "focus-visible:ring-ring inline-flex size-5 shrink-0 items-center justify-center rounded-[5px] border transition-colors outline-none focus-visible:ring-2",
        isVoided
          ? "border-muted-foreground/45 hover:border-muted-foreground/75 hover:bg-muted/60 border-dashed"
          : "border-border bg-card hover:border-muted-foreground/50 hover:bg-muted/60",
        className,
      )}
    >
      <CasheaLogoIcon className={cn("size-3.5 rounded-[3px]", isVoided && "opacity-60 grayscale")} />
    </Link>
  );
}

export function CasheaCouponBadge({ amount }: { amount: number }) {
  return (
    <span className="bg-cashea-badge text-cashea-badge-foreground inline-flex items-center gap-1 rounded px-1.5 text-[0.6875rem] leading-4 font-medium whitespace-nowrap">
      <TicketPercent aria-hidden="true" className="size-3 shrink-0" />
      Cupón {formatCurrencyUSD(-amount)}
    </span>
  );
}

export function CasheaBusinessLabel({
  business,
  className,
  nameClassName,
}: {
  business: Business;
  className?: string;
  nameClassName?: string;
}) {
  const theme = getBusinessTheme(business);
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span className="size-1.5 shrink-0 rounded-full" style={getBusinessDotStyle(theme)} aria-hidden="true" />
      <span className={nameClassName}>{business.name}</span>
    </span>
  );
}

export function CasheaBusinessBreakdown({
  groups,
  allocations,
}: {
  groups: ReconciledBusinessGroup[];
  allocations?: ReadonlyMap<string, number> | null;
}) {
  return (
    <ul className="min-w-0 flex-auto divide-y text-xs">
      {groups.map(({ business, orders, depositNetUsd }) => {
        const amount = allocations?.get(business.id);
        return (
          <li key={business.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div
              className={cn(
                "flex flex-auto flex-wrap items-center justify-between gap-1.5",
                allocations !== undefined && "grid justify-start gap-1",
              )}
            >
              <CasheaBusinessLabel business={business} nameClassName="font-medium" />
              <span className="text-muted-foreground tabular-value">
                {formatInteger(orders.length)} {orders.length === 1 ? "orden" : "órdenes"} ·{" "}
                {formatCurrencyUSD(depositNetUsd)}
              </span>
            </div>
            {allocations !== undefined && (
              <span className="data-value text-sm font-semibold">
                {amount === undefined ? "—" : formatCurrencyVES(amount)}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
