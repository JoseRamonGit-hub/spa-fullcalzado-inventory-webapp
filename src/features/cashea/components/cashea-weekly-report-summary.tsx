import { CircleAlert, CircleCheck, ReceiptText, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getBusinessTheme } from "@/features/business/utils/business-theme";
import { cn } from "@/lib/utils";
import type { Business } from "@/types";
import { formatCurrencyUSD, formatInteger, formatPercent } from "@/utils/formatters";
import type { ParsedCasheaWeeklyReport } from "../parse-cashea-weekly-report";
import { isReconciledOrderNeedingAttention, type CasheaReconciliationResult } from "../reconcile-cashea-weekly-report";
import { CasheaDetails } from "./cashea-details";
import { CasheaDialogWarning } from "./cashea-dialog-summary";
import { CasheaBusinessBreakdown } from "./cashea-order-primitives";

type CasheaWeeklyReportSummaryProps = {
  report: ParsedCasheaWeeklyReport;
  reconciliation: CasheaReconciliationResult;
  businesses: Business[];
  activeBusinessId: string;
  transitionDuration: number | null;
  isMultiBusinessSearchEnabled: boolean;
  onToggleMultiBusinessSearch: (enabled: boolean) => void;
};

function BusinessSearchStatus({
  businesses,
  activeBusinessId,
  returning,
  duration,
}: Pick<CasheaWeeklyReportSummaryProps, "businesses" | "activeBusinessId"> & { returning: boolean; duration: number }) {
  const active = businesses.find((business) => business.id === activeBusinessId);
  const others = businesses.filter((business) => business.id !== activeBusinessId);
  const other = others.length === 1 ? others[0] : null;
  const destination = returning ? active : other;
  const accent = destination ? getBusinessTheme(destination).accent : undefined;
  const animationDuration = `${duration}ms`;
  const pulse = "motion-safe:animate-[cashea-receive_ease-out_infinite]";

  return (
    <div
      role="status"
      className="motion-safe:animate-in motion-safe:fade-in flex min-w-0 items-center gap-3 duration-200"
    >
      <div className="flex shrink-0 items-center" aria-hidden="true">
        <span
          className={cn("size-2 rounded-full", returning && pulse)}
          style={{ background: getBusinessTheme(active).gradient, color: accent, animationDuration }}
        />
        <span className={cn("bg-border relative mx-1 h-0.5 w-8 rounded-full sm:w-12", returning && "-scale-x-100")}>
          <span
            className="text-primary absolute inset-0 motion-safe:animate-[cashea-search_ease-in-out_infinite]"
            style={{ color: accent, animationDuration }}
          >
            <span className="absolute top-1/2 -left-0.5 size-1.5 -translate-y-1/2 rounded-full bg-current shadow-[0_0_6px_currentColor] motion-reduce:left-1/2" />
          </span>
        </span>
        <span
          className={cn("bg-primary text-primary size-2 rounded-full", !returning && pulse)}
          style={{ background: other ? getBusinessTheme(other).gradient : undefined, color: accent, animationDuration }}
        />
      </div>
      <div className="min-w-0">
        <p className="font-medium">{returning ? "Solo el negocio activo" : "Buscando en otros negocios…"}</p>
        <p className="text-muted-foreground truncate">
          {destination?.name ?? `${formatInteger(others.length)} negocios adicionales`}
        </p>
      </div>
    </div>
  );
}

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

function getReconciliationDetail(reconciliation: CasheaReconciliationResult, allMatch: boolean) {
  const { blockingReasons, counts, hasAnyFinancialComparisonDiscrepancy } = reconciliation;
  if (blockingReasons.length > 0) return blockingReasons.join(" ");
  if (allMatch) return hasAnyFinancialComparisonDiscrepancy ? "Hay diferencias en el desglose financiero." : null;
  return counts.collectible === 1
    ? "1 orden pendiente de cobro."
    : `${formatInteger(counts.collectible)} órdenes pendientes de cobro.`;
}

export function CasheaWeeklyReportSummary({
  report,
  reconciliation,
  businesses,
  activeBusinessId,
  transitionDuration,
  isMultiBusinessSearchEnabled,
  onToggleMultiBusinessSearch,
}: CasheaWeeklyReportSummaryProps) {
  const alertMessages = getReportAlertMessages(report);
  const { counts, businessGroups, hasAnyFinancialComparisonDiscrepancy, depositExpectedNetUsd } = reconciliation;
  const activeBusiness = businesses.find((business) => business.id === activeBusinessId);
  const searchReasons: string[] = [];
  if (counts.missingInApp > 0)
    searchReasons.push(
      counts.missingInApp === 1 ? "Falta 1 orden" : `Faltan ${formatInteger(counts.missingInApp)} órdenes`,
    );
  if (counts.voidedInApp > 0)
    searchReasons.push(
      counts.voidedInApp === 1 ? "1 orden anulada" : `${formatInteger(counts.voidedInApp)} órdenes anuladas`,
    );
  const showSearch = businesses.length > 1 && searchReasons.length > 0;
  const showBreakdown = isMultiBusinessSearchEnabled && businessGroups.length > 0;
  const matchingOrders = reconciliation.reportOrderRows.filter((row) => !isReconciledOrderNeedingAttention(row)).length;
  const allMatch = matchingOrders === counts.totalInReport && counts.totalInReport > 0;
  const showSuccess = allMatch && !hasAnyFinancialComparisonDiscrepancy && !report.alerts.hasAnyAlert;
  const countLabel = allMatch
    ? counts.totalInReport === 1
      ? "1 orden coincide"
      : `${formatInteger(counts.totalInReport)} órdenes coinciden`
    : `${formatInteger(matchingOrders)} de ${formatInteger(counts.totalInReport)} ${matchingOrders === 1 ? "coincide" : "coinciden"}`;
  const detail = getReconciliationDetail(reconciliation, allMatch);
  const StatusIcon = showSuccess ? CircleCheck : CircleAlert;
  const hasDuplicates = counts.duplicateOrderNumber > 0;

  return (
    <section
      aria-label="Resumen de conciliación Cashea"
      className="bg-card overflow-hidden rounded-xl border shadow-xs"
    >
      <div
        role="status"
        className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 p-4 sm:gap-x-3 sm:px-5"
      >
        <span
          className={cn(
            "grid size-8 place-items-center rounded-full sm:row-span-2",
            showSuccess ? "text-success bg-success/10" : "text-warning-foreground dark:text-warning bg-warning/15",
            hasDuplicates && "text-destructive bg-destructive/10 dark:text-destructive",
          )}
        >
          <StatusIcon
            className="motion-safe:animate-in motion-safe:zoom-in-75 size-5 motion-safe:duration-300"
            aria-hidden="true"
          />
        </span>
        <p className={cn("text-sm font-semibold", detail ? "sm:self-end" : "sm:row-span-2")}>{countLabel}</p>
        <div className="text-right sm:row-span-2">
          <p className="text-muted-foreground text-xs">Neto esperado</p>
          <p className="data-value text-lg font-semibold tracking-tight sm:text-xl">
            {formatCurrencyUSD(depositExpectedNetUsd)}
          </p>
        </div>
        {detail && (
          <p
            className={cn(
              "text-muted-foreground col-span-full mt-1 text-xs sm:col-span-1 sm:col-start-2 sm:mt-0.5 sm:self-start",
              hasDuplicates && "text-destructive",
            )}
          >
            {detail}
          </p>
        )}
      </div>

      {alertMessages.length > 0 && (
        <CasheaDialogWarning role="status" className="rounded-none border-0 border-t px-4 sm:px-5">
          {alertMessages.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </CasheaDialogWarning>
      )}

      {(showSearch || isMultiBusinessSearchEnabled) && (
        <section
          aria-label="Búsqueda en otros negocios"
          className="bg-muted/40 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t px-4 py-2.5 text-xs sm:px-5"
        >
          {transitionDuration !== null ? (
            <BusinessSearchStatus
              key={isMultiBusinessSearchEnabled ? "search" : "return"}
              businesses={businesses}
              activeBusinessId={activeBusinessId}
              returning={!isMultiBusinessSearchEnabled}
              duration={transitionDuration}
            />
          ) : showBreakdown ? (
            <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 min-w-0 flex-auto motion-safe:duration-300">
              <CasheaBusinessBreakdown groups={businessGroups} />
            </div>
          ) : isMultiBusinessSearchEnabled ? (
            <p role="status" className="text-muted-foreground">
              Se revisaron los {formatInteger(businesses.length)} negocios.
            </p>
          ) : (
            <p className="motion-safe:animate-in motion-safe:fade-in min-w-0 motion-safe:duration-200 max-sm:w-full sm:flex-1">
              <span className="font-medium">{activeBusiness?.name ?? "Negocio activo"}</span>
              <span className="text-muted-foreground"> · {searchReasons.join(" · ")}</span>
            </p>
          )}
          <Button
            variant="outline"
            size="sm"
            className="max-sm:w-full"
            onClick={() => onToggleMultiBusinessSearch(!isMultiBusinessSearchEnabled)}
          >
            {!isMultiBusinessSearchEnabled && <Search className="size-3.5" aria-hidden="true" />}
            {isMultiBusinessSearchEnabled && transitionDuration !== null
              ? "Cancelar"
              : isMultiBusinessSearchEnabled
                ? "Solo el negocio activo"
                : "Buscar en otros negocios"}
          </Button>
        </section>
      )}
    </section>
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
      open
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
    </CasheaDetails>
  );
}
