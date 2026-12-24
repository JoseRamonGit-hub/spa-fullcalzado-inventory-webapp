import type { DataTableFeatures } from "@/types/table";
import { createColumnHelper } from "@tanstack/react-table";
import { ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { OverflowTooltip } from "@/components/ui/overflow-tooltip";
import { CasheaOrderLinkBadge } from "@/features/cashea";
import {
  EntryDetailButton,
  MovementStockChange,
  MovementTypeBadge,
  getMovementSignedQuantity,
} from "@/features/movements";
import { cn } from "@/lib/utils";
import type { ProductHistoryEvent } from "@/types";
import { formatCurrencyUSD, formatDateTime } from "@/utils/formatters";

const columnHelper = createColumnHelper<DataTableFeatures, ProductHistoryEvent>();

function EditContext({ event }: { event: ProductHistoryEvent }) {
  const codeChange = event.code_before && event.code_after ? `${event.code_before} → ${event.code_after}` : null;
  const priceChange =
    event.price_usd_before != null && event.price_usd != null
      ? `${formatCurrencyUSD(event.price_usd_before)} → ${formatCurrencyUSD(event.price_usd)}`
      : null;
  const summary =
    event.adjustment_reason ||
    [codeChange && "Código", event.description_before && "Descripción", priceChange].filter(Boolean).join(" · ");
  if (!summary)
    return <span className="text-muted-foreground truncate">{event.quantity ? "Existencias" : "Catálogo"}</span>;

  return (
    <Popover>
      <PopoverTrigger
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring flex h-6 min-w-0 items-center gap-1 rounded-sm focus-visible:ring-2"
        aria-label="Ver detalle del ajuste"
      >
        <span className="truncate">{summary}</span>
        <ChevronDown className="size-3 shrink-0" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="start" aria-label="Detalle del ajuste" className="space-y-2 p-3 text-sm wrap-anywhere">
        {event.adjustment_reason ? <p>{event.adjustment_reason}</p> : null}
        {codeChange ? (
          <p>
            <span className="text-muted-foreground block text-xs">Código</span>
            <span className="product-code">{codeChange}</span>
          </p>
        ) : null}
        {event.description_before ? (
          <p>
            <span className="text-muted-foreground block text-xs">
              {event.description_after ? "Descripción" : "Descripción anterior"}
            </span>
            {event.description_before}
            {event.description_after && ` → ${event.description_after}`}
          </p>
        ) : null}
        {priceChange ? (
          <p className="tabular-value">
            <span className="text-muted-foreground block text-xs">Precio</span>
            {priceChange}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

export const productHistoryColumns = columnHelper.columns([
  columnHelper.display({
    id: "movement",
    meta: { className: "w-[clamp(11rem,18cqi,16rem)]" },
    header: ({ table }) => (
      <span>
        Movimientos <span className="tabular-value ml-1">({table.options.data.length})</span>
      </span>
    ),
    cell: ({ row }) => (
      <div className="flex min-w-0 items-center gap-2">
        <MovementTypeBadge movement={row.original} labelBy="reason" />
        {row.original.type === "entry" && <EntryDetailButton movement={row.original} />}
        {row.original.type === "edit" ? <EditContext event={row.original} /> : null}
        {row.original.cashea_order_id && row.original.cashea_order_number ? (
          <CasheaOrderLinkBadge
            orderId={row.original.cashea_order_id}
            orderNumber={row.original.cashea_order_number}
            status={row.original.cashea_order_status ?? undefined}
            voidReason={row.original.cashea_order_void_reason}
          />
        ) : null}
      </div>
    ),
  }),
  columnHelper.accessor("quantity", {
    meta: { className: "w-[clamp(5.75rem,10cqi,7rem)]" },
    header: () => <div className="text-right">Cantidad</div>,
    cell: ({ row }) => {
      const signedQuantity = getMovementSignedQuantity(row.original);
      if (signedQuantity == null || signedQuantity === 0) {
        return <span className="text-muted-foreground block text-right">—</span>;
      }

      return (
        <span
          className={cn(
            "tabular-value block text-right font-semibold",
            signedQuantity > 0 ? "text-success" : "text-destructive",
          )}
        >
          {signedQuantity > 0 ? "+" : "−"}
          {Math.abs(signedQuantity)}
        </span>
      );
    },
  }),
  columnHelper.display({
    id: "stock",
    meta: { className: "w-[clamp(6.75rem,12cqi,9rem)]" },
    header: () => <div className="text-right">Stock</div>,
    cell: ({ row }) => <MovementStockChange movement={row.original} fallback="empty" showDelta={false} />,
  }),
  columnHelper.accessor("created_at", {
    enableSorting: true,
    meta: { className: "w-[30%] pl-8" },
    header: ({ column }) => <DataTableColumnHeader column={column} title="Fecha y hora" />,
    cell: ({ row }) => (
      <span className="tabular-value text-muted-foreground">{formatDateTime(row.original.created_at) || "—"}</span>
    ),
  }),
  columnHelper.accessor("user_fullname", {
    header: "Usuario",
    cell: ({ getValue }) => <OverflowTooltip className="text-muted-foreground">{getValue() || "—"}</OverflowTooltip>,
  }),
]);
