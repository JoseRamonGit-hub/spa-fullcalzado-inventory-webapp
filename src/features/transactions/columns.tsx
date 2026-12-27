import type { DataTableFeatures } from "@/types/table";
import { createColumnHelper, type Row } from "@tanstack/react-table";
import type { ReturnDeliveryOrigin, SaleLinkedReturn } from "@/types";
import { preloadReturnModal } from "@/components/modals/preload";
import { Badge } from "@/components/ui/badge";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { narrowActionsColumn } from "@/components/ui/data-table-actions-column";
import { OverflowTooltip } from "@/components/ui/overflow-tooltip";
import { formatCurrencyUSD, formatCurrencyVES, formatDateTime, formatExchangeRate } from "@/utils/formatters";
import { formatDocumentProductDescription } from "@/utils/document-product";
import { useNavigate } from "@tanstack/react-router";
import { ChevronRight, IterationCcw } from "lucide-react";
import { CasheaDiscrepancyBadge, CasheaLogoIcon, CasheaOrderLinkBadge } from "@/features/cashea";
import { Button } from "@/components/ui/button";
import type { SaleTableRow } from "./sales-display";

const columnHelper = createColumnHelper<DataTableFeatures, SaleTableRow>();

export function saleRowClassName(row: Row<DataTableFeatures, SaleTableRow>) {
  if (row.depth) {
    return "sale-line bg-card hover:bg-table-hover border-transparent [&>td]:h-7 [&>td]:text-xs";
  }
  if (row.getIsExpanded()) {
    return "border-border/60";
  }
}

export type TransactionsTableMeta = {
  canAttachCasheaOrder: (sale: SaleTableRow) => boolean;
  onAttachCasheaOrder: (saleId: string) => void;
  getReturnOrigin?: (sale: SaleTableRow) => ReturnDeliveryOrigin | null;
  onStartReturn?: (origin: ReturnDeliveryOrigin) => void;
};

export const columns = columnHelper.columns([
  columnHelper.display({
    id: "expand",
    meta: { className: "w-8 px-0" },
    header: () => <span className="sr-only">Detalle</span>,
    cell: ({ row }) =>
      row.getCanExpand() && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground ml-1"
          aria-label={`${row.getIsExpanded() ? "Ocultar" : "Ver"} ${row.original.products.description}`}
          aria-expanded={row.getIsExpanded()}
          onClick={row.getToggleExpandedHandler()}
        >
          <ChevronRight aria-hidden="true" className={row.getIsExpanded() ? "rotate-90" : undefined} />
        </Button>
      ),
  }),
  columnHelper.accessor("created_at", {
    enableSorting: true,
    header: ({ column }) => <DataTableColumnHeader column={column} title="Fecha y hora" />,
    cell: ({ row }) =>
      row.depth ? null : (
        <span className="tabular-value text-muted-foreground text-xs">
          {formatDateTime(row.original.created_at) || "—"}
        </span>
      ),
  }),
  columnHelper.accessor("products.code", {
    enableSorting: true,
    header: ({ column }) => <DataTableColumnHeader column={column} title="Código" />,
    cell: ({ getValue, row }) => {
      const linkedReturn = row.depth ? null : row.original.linked_return;
      const casheaOrder = row.depth ? null : row.original.cashea_order;
      const surchargeUsd = row.depth ? undefined : row.original.surcharge_usd;

      return (
        <span className="relative flex items-center gap-1.5">
          {row.depth > 0 && <span aria-hidden="true" className="sale-line-branch" />}
          {row.original.is_surcharge ? (
            <span className="text-muted-foreground text-xs">Recargo</span>
          ) : row.original.lines && getValue() === "Varios" ? (
            <span className="text-muted-foreground text-xs">Varios</span>
          ) : (
            <OverflowTooltip className="product-code max-w-36 uppercase">{getValue() || "—"}</OverflowTooltip>
          )}
          {surchargeUsd != null && surchargeUsd > 0 && (
            <Badge variant="secondary" className="px-1.5 py-0 text-[11px]">
              +{formatCurrencyUSD(surchargeUsd)} recargo
            </Badge>
          )}
          {linkedReturn && <LinkedReturnBadge linkedReturn={linkedReturn} />}
          {casheaOrder && (
            <CasheaOrderLinkBadge
              orderId={casheaOrder.id}
              orderNumber={casheaOrder.order_number}
              status={casheaOrder.status}
              voidReason={casheaOrder.void_reason}
            />
          )}
          {casheaOrder?.has_pending_discrepancy && (
            <CasheaDiscrepancyBadge
              saleTotalUsd={row.original.total_usd}
              orderTotalUsd={casheaOrder.total_usd}
              discrepancyUsd={casheaOrder.discrepancy_usd}
              className="px-1.5 py-0 text-[11px]"
            />
          )}
        </span>
      );
    },
  }),
  columnHelper.accessor("products.description", {
    enableSorting: true,
    header: ({ column }) => <DataTableColumnHeader column={column} title="Descripción" />,
    cell: ({ row }) =>
      row.original.lines ? (
        <span className="text-muted-foreground text-xs">
          {row.getIsExpanded() ? null : formatDocumentProductDescription(row.original.products)}
        </span>
      ) : (
        <OverflowTooltip className="max-w-table-row">
          {formatDocumentProductDescription(row.original.products)}
        </OverflowTooltip>
      ),
  }),
  columnHelper.accessor("quantity", {
    enableSorting: true,
    meta: { align: "right" },
    header: ({ column }) => <DataTableColumnHeader column={column} title="Cantidad" />,
    cell: ({ getValue, row }) => {
      const value = getValue();
      return (
        <span className={row.depth ? "tabular-value text-muted-foreground" : "tabular-value"}>
          {value == null ? "—" : value}
        </span>
      );
    },
  }),
  columnHelper.accessor("total_usd", {
    enableSorting: true,
    meta: { align: "right" },
    header: ({ column }) => <DataTableColumnHeader column={column} title="USD" />,
    cell: ({ getValue, row }) => {
      const value = getValue();
      const showUnitPrice =
        !row.original.lines &&
        row.original.quantity != null &&
        row.original.quantity > 1 &&
        row.original.price_usd != null;

      return (
        <span className="inline-flex items-baseline justify-end gap-1.5">
          {showUnitPrice && (
            <span className="data-value text-muted-foreground text-[11px] font-normal">
              {formatCurrencyUSD(row.original.price_usd!)} c/u
            </span>
          )}
          <span className={row.depth ? "data-value text-muted-foreground" : "data-value font-medium"}>
            {value == null ? "—" : formatCurrencyUSD(value)}
          </span>
        </span>
      );
    },
  }),
  columnHelper.accessor("total_ves", {
    enableSorting: true,
    meta: { align: "right" },
    header: ({ column }) => <DataTableColumnHeader column={column} title="Bs." />,
    cell: ({ getValue }) => {
      const value = getValue();
      return <span className="data-value text-muted-foreground">{value == null ? "—" : formatCurrencyVES(value)}</span>;
    },
  }),
  columnHelper.accessor("exchange_rate", {
    header: () => <div className="text-right">Tasa</div>,
    cell: ({ getValue, row }) =>
      row.depth ? null : (
        <span className="data-value text-muted-foreground block text-right text-xs">
          {formatExchangeRate(getValue())}
        </span>
      ),
  }),
  columnHelper.accessor("seller_fullname", {
    enableSorting: true,
    header: ({ column }) => <DataTableColumnHeader column={column} title="Vendedor" />,
    cell: ({ getValue, row }) =>
      row.depth ? null : (
        <OverflowTooltip focusable={false} className="text-muted-foreground max-w-44">
          {getValue() || "—"}
        </OverflowTooltip>
      ),
  }),
  {
    ...narrowActionsColumn<SaleTableRow, TransactionsTableMeta>((sale, meta, row) => {
      if (row.depth) return null;
      const { sale_id: saleId } = sale;
      const showAttach = Boolean(saleId && meta.canAttachCasheaOrder(sale));
      const { onStartReturn } = meta;
      const returnOrigin = onStartReturn ? (meta.getReturnOrigin?.(sale) ?? null) : null;
      if (!showAttach && !returnOrigin) return null;

      return (
        <div className="flex items-center justify-end gap-0.5">
          {returnOrigin && onStartReturn && <StartReturnButton onClick={() => onStartReturn(returnOrigin)} />}
          {showAttach && saleId && <AttachCasheaOrderButton onClick={() => meta.onAttachCasheaOrder(saleId)} />}
        </div>
      );
    }),
    meta: { className: "w-16" },
  },
]);

function LinkedReturnBadge({ linkedReturn }: { linkedReturn: SaleLinkedReturn }) {
  const navigate = useNavigate();
  const isOriginReturn = linkedReturn.kind === "origin";
  const label = isOriginReturn ? "Devuelta" : "Devolución";
  const ariaLabel = isOriginReturn ? "Ver devolución registrada" : "Ver devolución de reemplazo";

  return (
    <Badge
      asChild
      variant={isOriginReturn ? "refund" : "exchange"}
      className="px-1.5 py-0 text-[11px] transition-opacity hover:opacity-80"
    >
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          navigate({
            to: "/returns",
            search: { from: linkedReturn.date, to: linkedReturn.date, returnId: linkedReturn.id },
          });
        }}
        aria-label={ariaLabel}
        title={`${ariaLabel} del ${linkedReturn.date}`}
      >
        <IterationCcw aria-hidden="true" />
        {label}
      </button>
    </Badge>
  );
}

function StartReturnButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      className="text-muted-foreground hover:text-foreground"
      onMouseEnter={() => void preloadReturnModal()}
      onFocus={() => void preloadReturnModal()}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      aria-label="Devolver o cambiar"
      title="Devolver o cambiar"
    >
      <IterationCcw className="size-3.5" aria-hidden="true" />
    </Button>
  );
}

function AttachCasheaOrderButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      className="opacity-60 grayscale transition hover:opacity-100 hover:grayscale-0 focus-visible:opacity-100 focus-visible:grayscale-0"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      aria-label="Asociar orden Cashea"
      title="Asociar orden Cashea"
    >
      <CasheaLogoIcon />
    </Button>
  );
}
