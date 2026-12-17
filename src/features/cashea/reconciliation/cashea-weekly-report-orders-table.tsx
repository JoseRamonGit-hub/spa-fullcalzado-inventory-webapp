import { Link } from "@tanstack/react-router";
import { ClipboardList, Clock3, ExternalLink, ListChecks, Pen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { CasheaOrder } from "@/types";
import { formatCalendarDateString, formatCurrencyUSD, formatInteger } from "@/utils/formatters";
import {
  hasOrderAmountDifference,
  isReconciledOrderNeedingAttention,
  type CasheaReconciliationResult,
  type ReconciledCasheaOrderStatus,
  type ReconciledReportOrderRow,
} from "./reconcile-cashea-weekly-report";
import { isPendingIndividualOrder, type PendingIndividualOrder } from "../shared/cashea-order-actions";
import { CasheaDetails } from "../shared/cashea-details";
import { CasheaBusinessLabel, CasheaInvoiceNumber, CasheaOrderNumber } from "../shared/cashea-order-primitives";

type CasheaWeeklyReportOrdersTableProps = {
  reconciliation: CasheaReconciliationResult;
  activeBusinessId: string | null;
  showBusinessColumn: boolean;
  onAdjustOrder: (target: {
    order: PendingIndividualOrder;
    businessId: string;
    reportOrder?: ReconciledReportOrderRow["reportOrder"];
  }) => void;
};

const STATUS_SORT_PRIORITY: Record<ReconciledCasheaOrderStatus, number> = {
  duplicate_order_number: 0,
  major_amount_difference: 1,
  missing_in_app: 2,
  voided_in_app: 3,
  minor_amount_difference: 4,
  already_collected: 6,
  matched: 7,
};

const SECTION_LABELS: Record<ReconciledCasheaOrderStatus, string> = {
  duplicate_order_number: "Órdenes duplicadas",
  major_amount_difference: "Órdenes con diferencia mayor",
  missing_in_app: "Órdenes faltantes",
  voided_in_app: "Órdenes anuladas",
  minor_amount_difference: "Órdenes con diferencia menor",
  already_collected: "Órdenes ya cobradas",
  matched: "Órdenes con fecha distinta",
};

const orderTableClass =
  "@max-3xl/report:block @max-3xl/report:[&>thead]:sr-only @max-3xl/report:[&>tbody]:block @3xl/report:[&_:is(th,td)]:px-2";
const orderRowClass =
  "even:bg-table-stripe @max-3xl/report:grid @max-3xl/report:grid-cols-2 @max-3xl/report:items-center @max-3xl/report:gap-x-2 @max-3xl/report:gap-y-1 @max-3xl/report:py-2 @max-3xl/report:[&>td]:h-auto @max-3xl/report:[&>td]:px-1 @max-3xl/report:[&>td]:whitespace-normal @max-3xl/report:[&>td]:[overflow-wrap:anywhere]";
const dateClass =
  "tabular-value @max-3xl/report:col-start-2 @max-3xl/report:row-start-1 @max-3xl/report:text-right @max-3xl/report:text-xs @max-3xl/report:text-muted-foreground";
const actionClass =
  "@max-3xl/report:order-last @max-3xl/report:col-span-full @max-3xl/report:[&_button]:min-h-9 @max-3xl/report:[&_a]:min-h-9";
const amountLabelClass = "text-muted-foreground block text-[11px] @3xl/report:hidden";

function getRowSortPriority(row: ReconciledReportOrderRow): number {
  if (row.status === "matched" && row.hasDateDifference) return 5;
  return STATUS_SORT_PRIORITY[row.status];
}

function getStatusBadgeConfig(row: ReconciledReportOrderRow): {
  label: string;
  variant: "success" | "warning" | "destructive" | "secondary";
} {
  switch (row.status) {
    case "matched":
      return row.hasDateDifference
        ? { label: "Fecha distinta", variant: "warning" }
        : { label: "Coincide", variant: "success" };
    case "minor_amount_difference":
      return { label: "Diferencia menor", variant: "warning" };
    case "major_amount_difference":
      return { label: "Diferencia mayor", variant: "destructive" };
    case "already_collected":
      return { label: "Ya cobrada", variant: "secondary" };
    case "voided_in_app":
      return { label: "Anulada", variant: "destructive" };
    case "missing_in_app":
      return { label: "Faltante", variant: "warning" };
    case "duplicate_order_number":
      return { label: "Duplicada", variant: "destructive" };
  }
}

export function CasheaWeeklyReportOrdersTable(props: CasheaWeeklyReportOrdersTableProps) {
  const { reportOrderRows, pendingOrdersMissingFromReport } = props.reconciliation;
  const attention = reportOrderRows
    .filter(isReconciledOrderNeedingAttention)
    .sort((a, b) => getRowSortPriority(a) - getRowSortPriority(b));
  const matches = reportOrderRows.filter((row) => !isReconciledOrderNeedingAttention(row));
  const sharedStatus =
    attention.length > 0 && attention.every((row) => row.status === attention[0].status) ? attention[0].status : null;

  return (
    <>
      {attention.length > 0 && (
        <CasheaDetails
          icon={ClipboardList}
          label={`${sharedStatus ? SECTION_LABELS[sharedStatus] : "Por revisar"} · ${formatInteger(attention.length)}`}
          open
        >
          <ReportOrders {...props} rows={attention} showStatus={!sharedStatus} />
        </CasheaDetails>
      )}
      {pendingOrdersMissingFromReport.length > 0 && (
        <CasheaDetails
          icon={Clock3}
          label={`Pendientes fuera del reporte · ${formatInteger(pendingOrdersMissingFromReport.length)}`}
        >
          <Table density="operational" className={orderTableClass} scrollAreaLabel="Pendientes fuera del reporte">
            <TableHeader className="bg-muted/80">
              <TableRow>
                <TableHead>Orden</TableHead>
                <TableHead>Acción</TableHead>
                <TableHead>Factura</TableHead>
                {props.showBusinessColumn && <TableHead>Negocio</TableHead>}
                <TableHead>Fecha</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Monto financiado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pendingOrdersMissingFromReport.map(({ appOrder, business, wasCanceledInSamePeriodReport }) => (
                <TableRow key={appOrder.id} className={orderRowClass}>
                  <TableCell>
                    <CasheaOrderNumber value={appOrder.order_number} />
                    {wasCanceledInSamePeriodReport && (
                      <Badge variant="warning" className="block whitespace-normal">
                        Cancelada en reporte
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className={actionClass}>
                    {isPendingIndividualOrder(appOrder) && (
                      <AdjustButton order={appOrder} businessId={business.id} onAdjustOrder={props.onAdjustOrder} />
                    )}
                    {business.id === props.activeBusinessId && <OrderLink order={appOrder} />}
                  </TableCell>
                  <TableCell className="[overflow-wrap:anywhere] whitespace-normal @max-3xl/report:col-span-full">
                    <span className="@3xl/report:hidden">
                      <CasheaInvoiceNumber value={appOrder.invoice_number} withLabel />
                    </span>
                    <span className="@max-3xl/report:hidden">
                      <CasheaInvoiceNumber value={appOrder.invoice_number} />
                    </span>
                  </TableCell>
                  {props.showBusinessColumn && (
                    <TableCell className="whitespace-normal @max-3xl/report:col-span-full">
                      <CasheaBusinessLabel business={business} />
                    </TableCell>
                  )}
                  <TableCell className={dateClass}>{formatCalendarDateString(appOrder.sale_date)}</TableCell>
                  <TableCell className="data-value text-right @max-3xl/report:text-left">
                    <span aria-hidden="true" className={amountLabelClass}>
                      Total
                    </span>
                    {formatCurrencyUSD(appOrder.total_usd)}
                  </TableCell>
                  <TableCell className="data-value text-right">
                    <span aria-hidden="true" className={amountLabelClass}>
                      Financiado
                    </span>
                    {formatCurrencyUSD(appOrder.financed_usd)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CasheaDetails>
      )}
      {matches.length > 0 && (
        <CasheaDetails icon={ListChecks} label={attention.length ? "Órdenes que coinciden" : "Ver órdenes"}>
          <ReportOrders {...props} rows={matches} />
        </CasheaDetails>
      )}
    </>
  );
}

function OrderLink({ order }: { order: CasheaOrder }) {
  return (
    <Button asChild variant="ghost" size="xs">
      <Link
        to="/receivables/cashea"
        search={{ orderId: order.id, onlyOrder: true }}
        target="_blank"
        rel="noopener"
        aria-label={`Ver orden ${order.order_number} en otra pestaña`}
      >
        Ver orden
        <ExternalLink className="size-3" aria-hidden="true" />
      </Link>
    </Button>
  );
}

function AdjustButton({
  order,
  businessId,
  reportOrder,
  onAdjustOrder,
}: {
  order: PendingIndividualOrder;
  businessId: string;
  reportOrder?: ReconciledReportOrderRow["reportOrder"];
  onAdjustOrder: CasheaWeeklyReportOrdersTableProps["onAdjustOrder"];
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="xs"
      aria-label={`Ajustar orden ${order.order_number}`}
      onClick={() => onAdjustOrder({ order, businessId, reportOrder })}
    >
      <Pen className="size-3" aria-hidden="true" /> Ajustar
    </Button>
  );
}

function ReportOrders({
  rows,
  showStatus,
  activeBusinessId,
  showBusinessColumn,
  onAdjustOrder,
}: CasheaWeeklyReportOrdersTableProps & {
  rows: ReconciledReportOrderRow[];
  showStatus?: boolean;
}) {
  const showActions = rows.some(
    ({ appOrder, business }) =>
      appOrder && business && (isPendingIndividualOrder(appOrder) || business.id === activeBusinessId),
  );
  const showBusinesses = showBusinessColumn && rows.some((row) => row.business || row.duplicateBusinesses.length);
  return (
    <Table
      density="operational"
      className={orderTableClass}
      scrollAreaLabel={isReconciledOrderNeedingAttention(rows[0]) ? "Órdenes por revisar" : "Órdenes que coinciden"}
    >
      <TableHeader className="bg-muted/80">
        <TableRow>
          <TableHead>Orden</TableHead>
          {showStatus && <TableHead>Estado</TableHead>}
          {showActions && <TableHead>Acción</TableHead>}
          {showBusinesses && <TableHead>Negocio</TableHead>}
          <TableHead className="text-right">Monto financiado</TableHead>
          <TableHead className="text-right">Total</TableHead>
          <TableHead>Fecha</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const { reportOrder, appOrder, business } = row;
          const badge = getStatusBadgeConfig(row);
          const critical = badge.variant === "destructive";
          const diffClass = cn(
            "block text-xs",
            critical ? "text-destructive font-semibold" : "text-warning-foreground dark:text-warning",
          );
          return (
            <TableRow
              key={reportOrder.orderNumber}
              className={cn(
                orderRowClass,
                critical && "bg-destructive/5 even:bg-destructive/5",
                row.status === "already_collected" && "text-muted-foreground [&_.product-code]:text-muted-foreground",
              )}
            >
              <TableCell>
                <CasheaOrderNumber
                  value={reportOrder.orderNumber}
                  deposit={appOrder?.deposit}
                  registeredElsewhere={business && business.id !== activeBusinessId ? business.name : undefined}
                />
              </TableCell>
              {showStatus && (
                <TableCell className="@max-3xl/report:col-span-full">
                  <Badge variant={badge.variant}>{badge.label}</Badge>
                </TableCell>
              )}
              {showActions && (
                <TableCell className={cn(actionClass, "@max-3xl/report:empty:hidden")}>
                  {appOrder && business && isPendingIndividualOrder(appOrder) ? (
                    <AdjustButton
                      order={appOrder}
                      businessId={business.id}
                      reportOrder={reportOrder}
                      onAdjustOrder={onAdjustOrder}
                    />
                  ) : appOrder && business?.id === activeBusinessId ? (
                    <OrderLink order={appOrder} />
                  ) : null}
                </TableCell>
              )}
              {showBusinesses && (
                <TableCell className="[overflow-wrap:anywhere] whitespace-normal @max-3xl/report:col-span-full @max-3xl/report:empty:hidden">
                  {business ? (
                    <CasheaBusinessLabel business={business} />
                  ) : (
                    row.duplicateBusinesses.map((item) => item.name).join(" / ")
                  )}
                </TableCell>
              )}
              <TableCell className="data-value text-right @max-3xl/report:text-left">
                <span aria-hidden="true" className={amountLabelClass}>
                  Financiado
                </span>
                {formatCurrencyUSD(reportOrder.financedUsd)}
                {appOrder && hasOrderAmountDifference(row.financedDifferenceUsd) && (
                  <span className={diffClass}>(App: {formatCurrencyUSD(appOrder.financed_usd)})</span>
                )}
              </TableCell>
              <TableCell className="data-value text-right">
                <span aria-hidden="true" className={amountLabelClass}>
                  Total
                </span>
                {formatCurrencyUSD(reportOrder.totalUsd)}
                {appOrder && hasOrderAmountDifference(row.totalDifferenceUsd) && (
                  <span className={diffClass}>(App: {formatCurrencyUSD(appOrder.total_usd)})</span>
                )}
              </TableCell>
              <TableCell className={dateClass}>
                {formatCalendarDateString(reportOrder.purchaseDate)}
                {row.hasDateDifference && appOrder && (
                  <span className={diffClass}>(App: {formatCalendarDateString(appOrder.sale_date)})</span>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
