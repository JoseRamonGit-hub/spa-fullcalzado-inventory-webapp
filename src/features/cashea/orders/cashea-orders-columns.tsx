import { createColumnHelper, type Row, type Table } from "@tanstack/react-table";
import { Ban, Check, IterationCcw, Pencil, Undo2 } from "lucide-react";
import type { DataTableFeatures } from "@/types/table";
import type { CasheaOrder } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { formatCalendarDateString, formatCurrencyUSD, formatDateTime } from "@/utils/formatters";
import { formatCasheaAgeDays, getCasheaOrderAgeDays, isCasheaOrderLate } from "../data/cashea-filters";
import { canCollectOrder, getCasheaOrderActions, type CasheaOrderActions } from "../shared/cashea-order-actions";
import { getCasheaOrderPlanUsd, getCasheaSaleTimestamp } from "../data/cashea-receivables";
import {
  CasheaDiscrepancyBadge,
  CasheaInvoiceNumber,
  CasheaOrderNumber,
  CasheaOrderStatusBadge,
} from "../shared/cashea-order-primitives";

export type CasheaTableMeta = CasheaOrderActions & {
  selectedOrderIds: ReadonlySet<string>;
  onSelectOrders: (orders: CasheaOrder[], selected: boolean) => void;
};

const columnHelper = createColumnHelper<DataTableFeatures, CasheaOrder>();

function getCasheaTableMeta(table: Table<DataTableFeatures, CasheaOrder>): CasheaTableMeta | undefined {
  return table.options.meta as CasheaTableMeta | undefined;
}

function saleWeekStart(saleDate: string) {
  const date = new Date(saleDate);
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  return date.setUTCDate(date.getUTCDate() - daysSinceMonday);
}

export function casheaRowClassName(row: Row<DataTableFeatures, CasheaOrder>) {
  const { table, original: order } = row;
  const sortBy = table.atoms.sorting.get()[0]?.id;
  const chronological = !sortBy || sortBy === "sale_date" || sortBy === "age";
  const previous = table.getRowsInDisplayOrder()[row.getDisplayIndex() - 1]?.original;
  const newWeek = chronological && previous && saleWeekStart(previous.sale_date) !== saleWeekStart(order.sale_date);

  return cn(
    newWeek && "[&>td]:border-foreground/30 [&>td]:border-t-2",
    order.status === "collected" &&
      "text-muted-foreground bg-muted/40 [&_.product-code]:text-muted-foreground [&_.data-value]:font-normal",
    canCollectOrder(order) &&
      getCasheaTableMeta(table)?.selectedOrderIds.has(row.id) &&
      "bg-primary/5 hover:bg-primary/8",
  );
}

function compareSaleDates(a: CasheaOrder, b: CasheaOrder) {
  const day = a.sale_date.localeCompare(b.sale_date);
  if (day) return day;
  const timeA = getCasheaSaleTimestamp(a);
  const timeB = getCasheaSaleTimestamp(b);
  if (timeA && timeB) return Date.parse(timeA) - Date.parse(timeB);
  if (timeA || timeB) return timeA ? 1 : -1;
  return a.order_number.localeCompare(b.order_number);
}

function amountColumn(key: "total_usd" | "paid_today_usd" | "financed_usd" | "expected_net_usd", title: string) {
  return columnHelper.accessor(key, {
    enableSorting: true,
    meta: { align: "right" },
    header: ({ column }) => <DataTableColumnHeader column={column} title={title} />,
    cell: ({ getValue, row }) => {
      const showCoupon = key === "total_usd" && row.original.coupon_usd > 0;
      const amount = (
        <span className={cn("data-value", (key === "total_usd" || key === "paid_today_usd") && "font-bold")}>
          {showCoupon && <span className="sr-only">Total de la orden: </span>}
          {formatCurrencyUSD(getValue())}
        </span>
      );

      return showCoupon ? (
        <span className="flex items-center justify-end gap-1.5 whitespace-nowrap">
          <span
            title="Total en Cashea con el cupón aplicado"
            className="border-cashea-badge-border bg-cashea-badge text-cashea-badge-foreground rounded border px-1 text-[0.6875rem] leading-none font-bold tabular-nums"
          >
            <span className="sr-only">Total en Cashea con cupón: </span>
            {formatCurrencyUSD(getCasheaOrderPlanUsd(row.original))}
          </span>
          {amount}
        </span>
      ) : (
        amount
      );
    },
  });
}

const selectColumn = columnHelper.display({
  id: "select",
  meta: { className: "w-10" },
  header: ({ table }) => {
    const meta = getCasheaTableMeta(table);
    if (!meta) return null;
    const pendingOrders = table
      .getCoreRowModel()
      .rows.map((row) => row.original)
      .filter(canCollectOrder);
    const selectedCount = pendingOrders.filter((order) => meta.selectedOrderIds.has(order.id)).length;
    const allSelected = pendingOrders.length > 0 && selectedCount === pendingOrders.length;

    return (
      <Checkbox
        aria-label="Seleccionar todas las órdenes pendientes"
        disabled={pendingOrders.length === 0}
        checked={allSelected ? true : selectedCount > 0 ? "indeterminate" : false}
        onCheckedChange={() => meta.onSelectOrders(pendingOrders, !allSelected)}
      />
    );
  },
  cell: ({ row, table }) => {
    const meta = getCasheaTableMeta(table);
    const order = row.original;
    if (!meta || !canCollectOrder(order)) return null;

    return (
      <Checkbox
        aria-label={`Seleccionar la orden Cashea ${order.order_number}`}
        checked={meta.selectedOrderIds.has(order.id)}
        onCheckedChange={(checked) => meta.onSelectOrders([order], checked === true)}
      />
    );
  },
});

const dataColumns = [
  columnHelper.accessor("order_number", {
    enableSorting: true,
    header: ({ column }) => <DataTableColumnHeader column={column} title="Orden" />,
    cell: ({ getValue, row }) => <CasheaOrderNumber value={getValue()} deposit={row.original.deposit} />,
  }),
  columnHelper.accessor("invoice_number", {
    header: "Factura",
    cell: ({ getValue }) => (
      <span className="product-code text-muted-foreground">
        <CasheaInvoiceNumber value={getValue()} />
      </span>
    ),
  }),
  columnHelper.accessor("sale_date", {
    enableSorting: true,
    sortDescFirst: true,
    sortFn: (rowA, rowB) => compareSaleDates(rowA.original, rowB.original),
    header: ({ column }) => <DataTableColumnHeader column={column} title="Fecha y hora" />,
    cell: ({ getValue, row }) => {
      const timestamp = getCasheaSaleTimestamp(row.original);
      return (
        <time
          className="tabular-value text-muted-foreground text-xs"
          dateTime={timestamp ?? getValue()}
          title={timestamp ? undefined : "Hora de venta desconocida"}
        >
          {timestamp ? formatDateTime(timestamp) : formatCalendarDateString(getValue())}
        </time>
      );
    },
  }),
  amountColumn("total_usd", "Total"),
  amountColumn("paid_today_usd", "Inicial"),
  amountColumn("financed_usd", "Monto financiado"),
  amountColumn("expected_net_usd", "Neto esperado"),
];

const statusColumn = columnHelper.accessor("status", {
  header: "Estado",
  meta: { align: "center" },
  cell: ({ getValue, row }) => (
    <span className="inline-flex items-center justify-center gap-1 whitespace-nowrap">
      <CasheaOrderStatusBadge status={getValue()} />
      {row.original.has_pending_discrepancy && (
        <CasheaDiscrepancyBadge
          saleTotalUsd={row.original.sale_total_usd}
          orderTotalUsd={row.original.total_usd}
          discrepancyUsd={row.original.discrepancy_usd}
        />
      )}
    </span>
  ),
});

const ageColumn = columnHelper.accessor((order) => getCasheaOrderAgeDays(order.sale_date), {
  id: "age",
  enableSorting: true,
  meta: { align: "right" },
  header: ({ column }) => <DataTableColumnHeader column={column} title="Antigüedad" />,
  cell: ({ getValue, row }) => {
    const ageDays = getValue();
    const label = formatCasheaAgeDays(ageDays);

    return (
      <span className="tabular-value text-muted-foreground">
        {isCasheaOrderLate(row.original, ageDays) ? <Badge variant="warning">{label}</Badge> : label}
      </span>
    );
  },
});

const actionsColumn = columnHelper.display({
  id: "actions",
  header: "Acciones",
  meta: { align: "center", hideOnMobile: true },
  cell: ({ row, table }) => {
    const order = row.original;
    const meta = getCasheaTableMeta(table);
    if (!meta) return null;

    return <OrderActions order={order} meta={meta} />;
  },
});

const READ_ONLY_COLUMNS = columnHelper.columns([...dataColumns, statusColumn, ageColumn]);

const MANAGEMENT_COLUMNS = columnHelper.columns([selectColumn, ...dataColumns, statusColumn, ageColumn, actionsColumn]);

type CasheaColumnsOptions = {
  canManageCashea: boolean;
};

export function getCasheaColumns({ canManageCashea }: CasheaColumnsOptions) {
  return canManageCashea ? MANAGEMENT_COLUMNS : READ_ONLY_COLUMNS;
}

function OrderActions({ order, meta }: { order: CasheaOrder; meta: CasheaTableMeta }) {
  const available = getCasheaOrderActions(order);
  if (!available) return null;
  const { canRevertDeposit, individualOrder } = available;
  const orderLabel = `orden Cashea ${order.order_number}`;

  return (
    <div className="flex items-center justify-center gap-1">
      {canRevertDeposit ? (
        <Button
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground hover:text-destructive"
          aria-label={`Revertir depósito de la ${orderLabel}`}
          title="Revertir depósito"
          onClick={() => meta.onRevertDeposit(order)}
        >
          <Undo2 aria-hidden="true" />
        </Button>
      ) : (
        <>
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-muted-foreground hover:text-primary"
            aria-label={`Cobrar ${orderLabel}`}
            title="Cobrar orden"
            onClick={() => meta.onCollectOrder(order)}
          >
            <Check aria-hidden="true" />
          </Button>
          {individualOrder && (
            <>
              <Button
                variant="ghost"
                size="icon-xs"
                className="text-muted-foreground hover:text-primary"
                aria-label={`Ajustar ${orderLabel}`}
                title="Ajustar orden"
                onClick={() => meta.onAdjustOrder(individualOrder)}
              >
                <Pencil aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                className="text-muted-foreground hover:text-primary"
                aria-label={`Devolución / Cambio de la ${orderLabel}`}
                title="Devolución / Cambio"
                onClick={() => meta.onReturnOrder(individualOrder)}
              >
                <IterationCcw aria-hidden="true" />
              </Button>
              <Separator orientation="vertical" className="mx-0.5 data-[orientation=vertical]:h-4" />
              <Button
                variant="ghost"
                size="icon-xs"
                className="text-muted-foreground hover:text-destructive"
                aria-label={`Anular ${orderLabel}`}
                title="Anular orden"
                onClick={() => meta.onVoidOrder(individualOrder)}
              >
                <Ban aria-hidden="true" />
              </Button>
            </>
          )}
        </>
      )}
    </div>
  );
}
