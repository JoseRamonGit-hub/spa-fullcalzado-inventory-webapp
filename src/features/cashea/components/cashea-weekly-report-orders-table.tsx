import { Link } from "@tanstack/react-router";
import { Clock3, ExternalLink, ListChecks, Pen } from "lucide-react";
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
} from "../reconcile-cashea-weekly-report";
import { CasheaDetails } from "./cashea-details";
import { CasheaBusinessLabel, CasheaOrderNumber } from "./cashea-order-primitives";

type CasheaWeeklyReportOrdersTableProps = {
  reconciliation: CasheaReconciliationResult;
  activeBusinessId: string | null;
  showBusinessColumn: boolean;
  onAdjustOrder: (target: {
    order: CasheaOrder;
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

  return (
    <>
      {attention.length > 0 && (
        <section className="py-3">
          <h3 className="mb-2 text-sm font-medium">Por revisar · {formatInteger(attention.length)}</h3>
          <ReportOrders {...props} rows={attention} showStatus />
        </section>
      )}
      {pendingOrdersMissingFromReport.length > 0 && (
        <CasheaDetails
          icon={Clock3}
          label={`Pendientes fuera del reporte · ${formatInteger(pendingOrdersMissingFromReport.length)}`}
        >
          <Table density="operational" scrollAreaLabel="Pendientes fuera del reporte">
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
                <TableRow key={appOrder.id} className="even:bg-table-stripe">
                  <TableCell>
                    <CasheaOrderNumber value={appOrder.order_number} />
                    {wasCanceledInSamePeriodReport && (
                      <Badge variant="warning" className="ml-2">
                        Cancelada en reporte
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <AdjustButton order={appOrder} businessId={business.id} onAdjustOrder={props.onAdjustOrder} />
                    {business.id === props.activeBusinessId && <OrderLink order={appOrder} />}
                  </TableCell>
                  <TableCell>{appOrder.invoice_number}</TableCell>
                  {props.showBusinessColumn && (
                    <TableCell>
                      <CasheaBusinessLabel business={business} />
                    </TableCell>
                  )}
                  <TableCell className="tabular-value">{formatCalendarDateString(appOrder.sale_date)}</TableCell>
                  <TableCell className="data-value text-right">{formatCurrencyUSD(appOrder.total_usd)}</TableCell>
                  <TableCell className="data-value text-right">{formatCurrencyUSD(appOrder.financed_usd)}</TableCell>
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
  order: CasheaOrder;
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
  return (
    <Table density="operational" scrollAreaLabel={showStatus ? "Órdenes por revisar" : "Órdenes que coinciden"}>
      <TableHeader className="bg-muted/80">
        <TableRow>
          <TableHead>Orden</TableHead>
          {showStatus && <TableHead>Estado</TableHead>}
          <TableHead>Acción</TableHead>
          {showBusinessColumn && <TableHead>Negocio</TableHead>}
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
            "ml-1 text-xs",
            critical ? "text-destructive font-semibold" : "text-warning-foreground dark:text-warning",
          );
          return (
            <TableRow
              key={reportOrder.orderNumber}
              className={cn(
                critical ? "bg-destructive/5" : "even:bg-table-stripe",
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
                <TableCell>
                  <Badge variant={badge.variant}>{badge.label}</Badge>
                </TableCell>
              )}
              <TableCell>
                {appOrder?.status === "pending" && business ? (
                  <AdjustButton
                    order={appOrder}
                    businessId={business.id}
                    reportOrder={reportOrder}
                    onAdjustOrder={onAdjustOrder}
                  />
                ) : appOrder && business?.id === activeBusinessId ? (
                  <OrderLink order={appOrder} />
                ) : (
                  "—"
                )}
              </TableCell>
              {showBusinessColumn && (
                <TableCell>
                  {business ? (
                    <CasheaBusinessLabel business={business} />
                  ) : (
                    row.duplicateBusinesses.map((item) => item.name).join(" / ") || "—"
                  )}
                </TableCell>
              )}
              <TableCell className="data-value text-right">
                {formatCurrencyUSD(reportOrder.financedUsd)}
                {appOrder && hasOrderAmountDifference(row.financedDifferenceUsd) && (
                  <span className={diffClass}>(App: {formatCurrencyUSD(appOrder.financed_usd)})</span>
                )}
              </TableCell>
              <TableCell className="data-value text-right">
                {formatCurrencyUSD(reportOrder.totalUsd)}
                {appOrder && hasOrderAmountDifference(row.totalDifferenceUsd) && (
                  <span className={diffClass}>(App: {formatCurrencyUSD(appOrder.total_usd)})</span>
                )}
              </TableCell>
              <TableCell className="tabular-value">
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
