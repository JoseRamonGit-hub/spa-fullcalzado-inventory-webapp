import { CircleAlert, CircleCheck, ReceiptText, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getBusinessTheme } from "@/features/business";
import { cn } from "@/lib/utils";
import type { Business } from "@/types";
import { formatCurrencyUSD, formatInteger, formatPercent } from "@/utils/formatters";
import type { ParsedCasheaWeeklyReport } from "./parse-cashea-weekly-report";
import {
  hasOrderAmountDifference,
  isReconciledOrderNeedingAttention,
  type CasheaReconciliationResult,
} from "./reconcile-cashea-weekly-report";
import { CasheaDetails } from "../shared/cashea-details";
import { CasheaDialogWarning } from "../shared/cashea-dialog-summary";
import { CasheaBusinessBreakdown, CasheaReportAlly } from "../shared/cashea-order-primitives";

type CasheaWeeklyReportSummaryProps = {
  report: ParsedCasheaWeeklyReport;
  reconciliation: CasheaReconciliationResult;
  businesses: Business[];
  activeBusinessId: string;
  isSearching: boolean;
  isMultiBusinessSearchEnabled: boolean;
  onToggleMultiBusinessSearch: (enabled: boolean) => void;
};

function BusinessSearchStatus({
  businesses,
  activeBusinessId,
}: Pick<CasheaWeeklyReportSummaryProps, "businesses" | "activeBusinessId">) {
  const active = businesses.find((business) => business.id === activeBusinessId);
  const others = businesses.filter((business) => business.id !== activeBusinessId);
  const other = others.length === 1 ? others[0] : null;
  const accent = other ? getBusinessTheme(other).accent : undefined;

  return (
    <div
      role="status"
      className="motion-safe:animate-in motion-safe:fade-in mr-auto flex min-w-0 items-center gap-3 duration-200"
    >
      <div className="flex shrink-0 items-center" aria-hidden="true">
        <span
          className="size-2 rounded-full"
          style={{ background: getBusinessTheme(active).gradient, color: accent }}
        />
        <span className="bg-border relative mx-1 h-0.5 w-8 rounded-full sm:w-12">
          <span
            className="text-primary absolute inset-0 motion-safe:animate-[cashea-search_850ms_ease-in-out_infinite]"
            style={{ color: accent }}
          >
            <span className="absolute top-1/2 -left-0.5 size-1.5 -translate-y-1/2 rounded-full bg-current shadow-[0_0_6px_currentColor] motion-reduce:left-1/2" />
          </span>
        </span>
        <span
          className="bg-primary text-primary size-2 rounded-full motion-safe:animate-[cashea-receive_850ms_ease-out_infinite]"
          style={{ background: other ? getBusinessTheme(other).gradient : undefined, color: accent }}
        />
      </div>
      <div className="min-w-0">
        <p className="font-medium">Buscando en otros negocios…</p>
        <p className="text-muted-foreground truncate">
          {other?.name ?? `${formatInteger(others.length)} negocios adicionales`}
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
  if (
    alerts.hasPriorPeriodAdjustments &&
    !summary.priorPeriodTotalAdjustmentsUsd &&
    !summary.priorPeriodCanceledServicesRefundUsd
  )
    messages.push("Revisa las cancelaciones de períodos anteriores sin ajuste neto.");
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

function getReconciliationDetail(reconciliation: CasheaReconciliationResult, matchingOrders: number) {
  const { blockingReasons, counts, hasAnyFinancialComparisonDiscrepancy } = reconciliation;
  if (blockingReasons.length > 0) return blockingReasons.join(" ");
  if (matchingOrders === counts.totalInReport)
    return hasAnyFinancialComparisonDiscrepancy ? "Hay diferencias en el desglose financiero." : null;
  if (counts.collectible === matchingOrders) return null;
  return counts.collectible === 1
    ? "1 orden pendiente de cobro."
    : `${formatInteger(counts.collectible)} órdenes pendientes de cobro.`;
}

function getReconciliationSummary(report: ParsedCasheaWeeklyReport, reconciliation: CasheaReconciliationResult) {
  const { counts, reportOrderRows } = reconciliation;
  if (reconciliation.allOrdersCollected) {
    const orderDifferences = reportOrderRows.some(
      (row) =>
        row.hasDateDifference ||
        hasOrderAmountDifference(row.totalDifferenceUsd) ||
        hasOrderAmountDifference(row.financedDifferenceUsd),
    );
    const settled =
      !orderDifferences && !reconciliation.hasNetDiscrepancy && !report.alerts.hasInternalOrdersTotalMismatch;
    const collected =
      counts.totalInReport === 1
        ? "La orden ya está cobrada."
        : `Las ${formatInteger(counts.totalInReport)} órdenes ya están cobradas.`;
    return {
      success: settled,
      title: settled ? "Reporte ya conciliado" : "Todas las órdenes están cobradas",
      detail: orderDifferences
        ? "Revisa las diferencias de fecha o monto en las órdenes."
        : reconciliation.hasNetDiscrepancy
          ? `El neto de los depósitos (${formatCurrencyUSD(reconciliation.previouslyCollectedUsd)}) difiere del reporte.`
          : settled
            ? `${collected} No hay depósitos pendientes.`
            : null,
      amountLabel: "Neto del reporte",
      amount: report.summary.totalPayableUsd,
    };
  }

  const matchingOrders = reportOrderRows.filter((row) => !isReconciledOrderNeedingAttention(row)).length;
  const allMatch = matchingOrders === counts.totalInReport && counts.totalInReport > 0;
  const adjusted = reconciliation.appliedAdjustments.length > 0;
  return {
    success:
      allMatch &&
      reconciliation.canRegisterDeposit &&
      !reconciliation.hasAnyFinancialComparisonDiscrepancy &&
      !reconciliation.requiresExplicitConfirmation,
    title: allMatch
      ? counts.totalInReport === 1
        ? "1 orden coincide"
        : `${formatInteger(counts.totalInReport)} órdenes coinciden`
      : `${formatInteger(matchingOrders)} de ${formatInteger(counts.totalInReport)} ${matchingOrders === 1 ? "coincide" : "órdenes coinciden"}`,
    detail: getReconciliationDetail(reconciliation, matchingOrders),
    amountLabel:
      counts.collectible < counts.totalInReport ? "Neto parcial" : adjusted ? "Neto ajustado" : "Neto esperado",
    amount: reconciliation.depositExpectedNetUsd,
  };
}

export function CasheaWeeklyReportSummary({
  report,
  reconciliation,
  businesses,
  activeBusinessId,
  isSearching,
  isMultiBusinessSearchEnabled,
  onToggleMultiBusinessSearch,
}: CasheaWeeklyReportSummaryProps) {
  const alertMessages = getReportAlertMessages(report);
  const { counts, businessGroups } = reconciliation;
  const activeBusiness = businesses.find((business) => business.id === activeBusinessId);
  const searchReasons: string[] = [];
  if (counts.missingInApp > 0) {
    const missing =
      counts.missingInApp === 1 ? "Falta 1 orden" : `Faltan ${formatInteger(counts.missingInApp)} órdenes`;
    searchReasons.push(
      isMultiBusinessSearchEnabled ? missing : `${missing} en ${activeBusiness?.name ?? "el negocio activo"}`,
    );
  }
  if (counts.voidedInApp > 0)
    searchReasons.push(
      counts.voidedInApp === 1 ? "1 orden anulada" : `${formatInteger(counts.voidedInApp)} órdenes anuladas`,
    );
  const showSearch = businesses.length > 1 && searchReasons.length > 0;
  const showBreakdown = isMultiBusinessSearchEnabled && businessGroups.length > 0;
  const { success, title, detail, amountLabel, amount } = getReconciliationSummary(report, reconciliation);
  const showSuccess = success && alertMessages.length === 0;
  const StatusIcon = showSuccess ? CircleCheck : CircleAlert;
  const hasDuplicates = counts.duplicateOrderNumber > 0;

  return (
    <section
      aria-label="Resumen de conciliación Cashea"
      className="bg-card @container overflow-hidden rounded-xl border shadow-xs"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3 px-3 py-3 @lg:px-5">
        <span
          className={cn(
            "grid size-8 shrink-0 place-items-center rounded-full @max-xs:hidden",
            showSuccess ? "text-success bg-success/10" : "text-warning-foreground dark:text-warning bg-warning/15",
            hasDuplicates && "text-destructive bg-destructive/10 dark:text-destructive",
          )}
        >
          <StatusIcon
            className="motion-safe:animate-in motion-safe:zoom-in-75 size-5 motion-safe:duration-300"
            aria-hidden="true"
          />
        </span>
        <div role="status" className="min-w-0 flex-1 basis-32">
          <p className="text-sm font-semibold">{title}</p>
          {detail && (
            <p className={cn("text-muted-foreground mt-0.5 text-xs", hasDuplicates && "text-destructive")}>{detail}</p>
          )}
          {searchReasons.length > 0 && (
            <p className="text-muted-foreground mt-0.5 text-xs [overflow-wrap:anywhere]">{searchReasons.join(" · ")}</p>
          )}
        </div>
        <div className="ml-auto text-right @2xl:order-1 @2xl:pl-3">
          <p className="text-muted-foreground text-xs">{amountLabel}</p>
          <p className="data-value text-lg font-semibold tracking-tight sm:text-xl">{formatCurrencyUSD(amount)}</p>
        </div>
        {(showSearch || isMultiBusinessSearchEnabled) && (
          <section
            aria-label="Búsqueda en otros negocios"
            className={cn(
              "flex flex-wrap items-center justify-end gap-x-5 gap-y-2 text-xs @max-2xl:w-full",
              isMultiBusinessSearchEnabled && "order-2 w-full border-t pt-3",
            )}
          >
            {isSearching ? (
              <BusinessSearchStatus businesses={businesses} activeBusinessId={activeBusinessId} />
            ) : showBreakdown ? (
              <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 min-w-0 flex-auto motion-safe:duration-300">
                <CasheaBusinessBreakdown groups={businessGroups} />
              </div>
            ) : isMultiBusinessSearchEnabled ? (
              <p role="status" className="text-muted-foreground mr-auto">
                Se revisaron los {formatInteger(businesses.length)} negocios.
              </p>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              className="@max-2xl:min-h-10 @max-2xl:w-full"
              onClick={() => onToggleMultiBusinessSearch(!isMultiBusinessSearchEnabled)}
            >
              {!isMultiBusinessSearchEnabled && <Search className="size-3.5" aria-hidden="true" />}
              {isSearching
                ? "Cancelar"
                : isMultiBusinessSearchEnabled
                  ? "Solo el negocio activo"
                  : "Buscar en otros negocios"}
            </Button>
          </section>
        )}
      </div>
      {alertMessages.length > 0 && (
        <CasheaDialogWarning role="status" className="rounded-none border-0 border-t px-4 sm:px-5">
          {alertMessages.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </CasheaDialogWarning>
      )}
    </section>
  );
}

export function CasheaWeeklyReportFinancialDetails({
  report,
  reconciliation,
}: Pick<CasheaWeeklyReportSummaryProps, "report" | "reconciliation">) {
  const { counts, hasAnyFinancialComparisonDiscrepancy, hasNetDiscrepancy } = reconciliation;
  const partial = counts.collectible < counts.totalInReport;
  return (
    <CasheaDetails
      icon={ReceiptText}
      label="Desglose financiero"
      open
      note={
        hasAnyFinancialComparisonDiscrepancy && (
          <Badge variant={partial ? "secondary" : "warning"} className="group-open/details:hidden">
            {hasNetDiscrepancy
              ? `Diferencia ${formatSignedDifferenceUsd(reconciliation.netDifferenceUsd)}`
              : "Diferencias en conceptos"}
          </Badge>
        )
      }
    >
      <div className="space-y-2">
        <p className="text-muted-foreground flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs">
          <span className="[overflow-wrap:anywhere]">
            Aliado del Excel · <CasheaReportAlly name={report.allyName} />
          </span>
          {report.serviceDetails.storeCommissionPct !== null && (
            <span>Comisión de tienda {formatPercent(report.serviceDetails.storeCommissionPct)}</span>
          )}
        </p>
        <Table
          density="compact"
          scrollAreaLabel="Comparativa financiera del Reporte semanal Cashea"
          className="@max-xl/report:block"
        >
          <TableHeader className="bg-muted/60 @max-xl/report:sr-only">
            <TableRow className="hover:bg-transparent">
              <TableHead>Concepto</TableHead>
              <TableHead className="text-right">Reporte Cashea</TableHead>
              <TableHead className="text-right">{partial ? "App (parcial)" : "App"}</TableHead>
              <TableHead className="text-right">Diferencia</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="@max-xl/report:block">
            {reconciliation.financialComparisonRows.map((row) => (
              <TableRow
                key={row.key}
                className={cn(
                  "@max-xl/report:grid @max-xl/report:grid-cols-3 @max-xl/report:gap-x-1 @max-xl/report:gap-y-1 @max-xl/report:py-2 @max-xl/report:[&>td]:h-auto @max-xl/report:[&>td]:p-0 @max-xl/report:[&>td]:[overflow-wrap:anywhere] @max-xl/report:[&>td]:whitespace-normal",
                  row.isKey && "bg-muted/35 font-semibold",
                )}
              >
                <TableCell
                  className={cn(
                    "@max-xl/report:col-span-full @max-xl/report:font-medium",
                    row.isKey
                      ? "text-foreground font-semibold"
                      : "text-muted-foreground @max-xl/report:text-foreground",
                  )}
                >
                  {row.label}
                </TableCell>
                <TableCell className="data-value text-right @max-xl/report:text-left">
                  <span
                    aria-hidden="true"
                    className="text-muted-foreground block text-[11px] font-normal @xl/report:hidden"
                  >
                    Reporte
                  </span>
                  {formatCurrencyUSD(row.reportUsd)}
                </TableCell>
                <TableCell className="data-value text-right @max-xl/report:text-center">
                  <span
                    aria-hidden="true"
                    className="text-muted-foreground block text-[11px] font-normal @xl/report:hidden"
                  >
                    {partial ? "App (parcial)" : "App"}
                  </span>
                  {formatCurrencyUSD(row.appUsd)}
                </TableCell>
                <TableCell
                  className={cn(
                    "data-value text-right",
                    row.isWithinTolerance || partial
                      ? !row.isKey && "text-muted-foreground"
                      : "text-warning-foreground dark:text-warning",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="text-muted-foreground block text-[11px] font-normal @xl/report:hidden"
                  >
                    Diferencia
                  </span>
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
