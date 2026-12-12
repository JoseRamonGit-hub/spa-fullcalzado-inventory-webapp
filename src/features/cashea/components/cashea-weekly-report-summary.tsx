import { Building2, CircleAlert, CircleCheck, ReceiptText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatCurrencyUSD, formatInteger, formatPercent } from "@/utils/formatters";
import type { ParsedCasheaWeeklyReport } from "../parse-cashea-weekly-report";
import { isReconciledOrderNeedingAttention, type CasheaReconciliationResult } from "../reconcile-cashea-weekly-report";
import { CasheaDetails } from "./cashea-details";
import { CasheaDialogWarning } from "./cashea-dialog-summary";
import { CasheaBusinessBreakdown } from "./cashea-order-primitives";

type CasheaWeeklyReportSummaryProps = {
  report: ParsedCasheaWeeklyReport;
  reconciliation: CasheaReconciliationResult;
  canExpandToOtherBusinesses: boolean;
  isMultiBusinessSearchEnabled: boolean;
  onToggleMultiBusinessSearch: (enabled: boolean) => void;
};

function formatSignedDifferenceUsd(value: number): string {
  if (Math.abs(value) < 0.005) return formatCurrencyUSD(0);
  return value > 0 ? `+${formatCurrencyUSD(value)}` : formatCurrencyUSD(value);
}

function getReportAlertMessages(report: ParsedCasheaWeeklyReport): string[] {
  const messages: string[] = [];
  const { alerts, summary, serviceDetails } = report;
  if (alerts.hasPriorPeriodAdjustments)
    messages.push(`Ajustes de períodos anteriores · ${formatCurrencyUSD(summary.priorPeriodTotalAdjustmentsUsd)}`);
  if (alerts.hasBankErrorsAdjustment)
    messages.push(`Errores bancarios · ${formatCurrencyUSD(summary.bankErrorsAdjustmentUsd)}`);
  if (alerts.hasInitialCouponReversal)
    messages.push(`Reverso de Cupón de cuota inicial · ${formatCurrencyUSD(summary.initialCouponReversalUsd)}`);
  if (alerts.hasIvaWithholding) messages.push(`IVA retenido · ${formatCurrencyUSD(summary.ivaWithheldUsd)}`);
  if (alerts.hasServiceIncidences)
    messages.push(`Incidencias en servicios · ${formatCurrencyUSD(serviceDetails.totalIncidencesUsd)}`);
  if (alerts.hasSamePeriodCanceledOrders) {
    const count = report.samePeriodCanceledOrders.length;
    messages.push(
      count === 1 ? "1 orden cancelada en el período." : `${formatInteger(count)} órdenes canceladas en el período.`,
    );
  }
  if (alerts.hasInternalOrdersTotalMismatch)
    messages.push("Las cuotas y los totales del reporte no coinciden. Verifica el Excel.");
  return messages;
}

export function CasheaWeeklyReportSummary({
  report,
  reconciliation,
  canExpandToOtherBusinesses,
  isMultiBusinessSearchEnabled,
  onToggleMultiBusinessSearch,
}: CasheaWeeklyReportSummaryProps) {
  const alertMessages = getReportAlertMessages(report);
  const { counts, businessGroups, hasAnyFinancialComparisonDiscrepancy, depositExpectedNetUsd } = reconciliation;
  const showSearch = canExpandToOtherBusinesses && (counts.missingInApp > 0 || counts.voidedInApp > 0);
  const showBreakdown = isMultiBusinessSearchEnabled && businessGroups.length > 0;
  const matchingOrders = reconciliation.reportOrderRows.filter((row) => !isReconciledOrderNeedingAttention(row)).length;
  const allMatch = matchingOrders === counts.totalInReport && counts.totalInReport > 0;
  const showSuccess = allMatch && !hasAnyFinancialComparisonDiscrepancy && !report.alerts.hasAnyAlert;
  const countLabel =
    counts.totalInReport === 1 ? "1 orden coincide" : `${formatInteger(counts.totalInReport)} órdenes coinciden`;
  const StatusIcon = showSuccess ? CircleCheck : CircleAlert;

  return (
    <>
      <section
        aria-label="Resumen de conciliación Cashea"
        aria-live="polite"
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-3 sm:px-4",
          showSuccess ? "border-success/20 bg-success/5" : "bg-muted/40",
        )}
      >
        <p className="flex min-w-32 flex-1 items-center gap-2 text-sm font-semibold sm:gap-3">
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-full",
              showSuccess ? "text-success bg-success/10" : "text-warning-foreground dark:text-warning bg-warning/15",
            )}
          >
            <StatusIcon className="size-5" aria-hidden="true" />
          </span>
          {allMatch
            ? countLabel
            : `${formatInteger(matchingOrders)} de ${formatInteger(counts.totalInReport)} ${matchingOrders === 1 ? "coincide" : "coinciden"}`}
        </p>
        <div className="ml-auto text-right">
          <p className="text-muted-foreground text-xs">Neto esperado</p>
          <p className="data-value text-lg font-semibold tracking-tight sm:text-xl">
            {formatCurrencyUSD(depositExpectedNetUsd)}
          </p>
        </div>
      </section>

      {(showSearch || isMultiBusinessSearchEnabled) && (
        <section
          aria-label="Búsqueda en otros negocios"
          className="bg-muted/40 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 rounded-md border px-3 py-2 text-xs"
        >
          {showBreakdown ? (
            <CasheaBusinessBreakdown groups={businessGroups} />
          ) : (
            <p className="flex items-center gap-2">
              <Building2 className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
              {isMultiBusinessSearchEnabled
                ? "Sin pendientes en otros negocios."
                : counts.missingInApp === 0
                  ? "Hay órdenes anuladas en el negocio activo."
                  : counts.missingInApp === 1
                    ? "Falta 1 orden en el negocio activo."
                    : `Faltan ${formatInteger(counts.missingInApp)} órdenes en el negocio activo.`}
            </p>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => onToggleMultiBusinessSearch(!isMultiBusinessSearchEnabled)}
          >
            {isMultiBusinessSearchEnabled ? "Solo el negocio activo" : "Buscar en otros negocios"}
          </Button>
        </section>
      )}

      {alertMessages.length > 0 && (
        <CasheaDialogWarning role="status">
          {alertMessages.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </CasheaDialogWarning>
      )}
    </>
  );
}

export function CasheaWeeklyReportFinancialDetails({
  report,
  reconciliation,
}: Pick<CasheaWeeklyReportSummaryProps, "report" | "reconciliation">) {
  const { hasAnyFinancialComparisonDiscrepancy, hasNetDiscrepancy } = reconciliation;
  return (
    <CasheaDetails
      icon={ReceiptText}
      label="Desglose financiero"
      note={
        hasAnyFinancialComparisonDiscrepancy && (
          <Badge variant="warning">
            {hasNetDiscrepancy
              ? `Diferencia ${formatSignedDifferenceUsd(reconciliation.netDifferenceUsd)}`
              : "Diferencias en conceptos"}
          </Badge>
        )
      }
    >
      <div className="space-y-2">
        <p className="text-muted-foreground text-xs">
          {report.allyName}
          {report.serviceDetails.storeCommissionPct !== null &&
            ` · Comisión de tienda ${formatPercent(report.serviceDetails.storeCommissionPct)}`}
        </p>
        <div className="bg-card overflow-hidden rounded-md border">
          <Table density="compact" scrollAreaLabel="Comparativa financiera del Reporte semanal Cashea">
            <TableHeader className="bg-muted/60">
              <TableRow className="hover:bg-transparent">
                <TableHead>Concepto</TableHead>
                <TableHead className="text-right">Reporte Cashea</TableHead>
                <TableHead className="text-right">App</TableHead>
                <TableHead className="text-right">Diferencia</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {reconciliation.financialComparisonRows.map((row) => (
                <TableRow key={row.key} className={cn(row.isKey && "bg-muted/35 font-semibold")}>
                  <TableCell className={cn(row.isKey ? "text-foreground font-semibold" : "text-muted-foreground")}>
                    {row.label}
                  </TableCell>
                  <TableCell className="data-value text-right">{formatCurrencyUSD(row.reportUsd)}</TableCell>
                  <TableCell className="data-value text-right">{formatCurrencyUSD(row.appUsd)}</TableCell>
                  <TableCell
                    className={cn(
                      "data-value text-right",
                      row.isWithinTolerance
                        ? "text-muted-foreground"
                        : "text-warning-foreground dark:text-warning font-semibold",
                    )}
                  >
                    {row.isWithinTolerance && Math.abs(row.differenceUsd) < 0.005
                      ? "—"
                      : formatSignedDifferenceUsd(row.differenceUsd)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </CasheaDetails>
  );
}
