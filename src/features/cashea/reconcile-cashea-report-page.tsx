import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, CalendarDays, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MetricsSkeleton } from "@/components/ui/metrics-skeleton";
import { BusinessModuleTitle } from "@/features/business/components/business-module-title";
import { useBusinesses } from "@/features/business/hooks/useBusinessQueries";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { useDialogTarget } from "@/hooks/use-dialog-target";
import type { CasheaOrder } from "@/types";
import { formatCompactCalendarRange } from "@/utils/formatters";
import type { CasheaDepositDraft } from "./cashea-deposit-draft";
import { AdjustCasheaOrderDialog } from "./components/adjust-cashea-order-dialog";
import { CasheaDialogError } from "./components/cashea-dialog-summary";
import { CasheaWeeklyReportDepositStep } from "./components/cashea-weekly-report-deposit-step";
import { CasheaWeeklyReportOrdersTable } from "./components/cashea-weekly-report-orders-table";
import { CasheaWeeklyReportStep } from "./components/cashea-weekly-report-step";
import {
  CasheaWeeklyReportFinancialDetails,
  CasheaWeeklyReportSummary,
} from "./components/cashea-weekly-report-summary";
import { CasheaWeeklyReportUploadStep } from "./components/cashea-weekly-report-upload-step";
import { useCasheaReconciliationOrders } from "./hooks/useCasheaQueries";
import type { CasheaWeeklyReportOrder, ParsedCasheaWeeklyReport } from "./parse-cashea-weekly-report";
import { reconcileCasheaWeeklyReport } from "./reconcile-cashea-weekly-report";

type ReportWorkspaceProps = {
  activeBusinessId: string;
  report: ParsedCasheaWeeklyReport;
  onClearReport: () => void;
};

function ReportHeader() {
  return (
    <header className="bg-background flex min-h-11 shrink-0 items-center gap-2 border-b px-3 py-1.5 md:px-4">
      <Button asChild variant="ghost" size="sm" className="-ml-2 px-2">
        <Link to="/receivables/cashea" aria-label="Volver a Cashea">
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span className="hidden sm:inline">Cashea</span>
        </Link>
      </Button>
      <BusinessModuleTitle title="Conciliar reporte" />
    </header>
  );
}

function ReconcileCasheaReportWorkspace({ activeBusinessId, report, onClearReport }: ReportWorkspaceProps) {
  const navigate = useNavigate();
  const businessesQuery = useBusinesses();
  const businesses = businessesQuery.data ?? [];
  const [searchOtherBusinesses, setSearchOtherBusinesses] = useState(false);
  const [showDeposit, setShowDeposit] = useState(false);
  const [draft, setDraft] = useState<CasheaDepositDraft>();
  const adjustDialog = useDialogTarget<{
    order: CasheaOrder;
    businessId: string;
    reportOrder?: CasheaWeeklyReportOrder;
  }>();
  const businessesById = new Map(businesses.map((business) => [business.id, business]));
  const businessIds = searchOtherBusinesses ? businesses.map((business) => business.id) : [activeBusinessId];
  const orderQueries = useCasheaReconciliationOrders(businessIds, {
    orderNumbers: report.orders.map((order) => order.orderNumber),
    from: report.periodFrom,
    to: report.periodTo,
  });
  const isPending = businessesQuery.isPending || orderQueries.some((query) => query.isPending);
  const hasError = businessesQuery.isError || orderQueries.some((query) => query.isError);
  const isFetching = businessesQuery.isFetching || orderQueries.some((query) => query.isFetching);
  const hasCompleteData =
    businessesById.has(activeBusinessId) && orderQueries.every((query) => query.data !== undefined);
  const reconciliation = hasCompleteData
    ? reconcileCasheaWeeklyReport({
        report,
        ordersByBusiness: new Map(businessIds.map((id, index) => [id, orderQueries[index].data ?? []])),
        activeBusinessId,
        businessesById,
      })
    : null;

  function retry() {
    if (businessesQuery.isError || !businessesById.has(activeBusinessId)) void businessesQuery.refetch();
    for (const query of orderQueries) {
      if (query.isError) void query.refetch();
    }
  }

  const isDepositStep = showDeposit && reconciliation?.canRegisterDeposit;

  return (
    <>
      {isDepositStep && reconciliation ? (
        <CasheaWeeklyReportDepositStep
          report={report}
          reconciliation={reconciliation}
          initialDraft={draft}
          isRefreshing={isFetching}
          onRetry={hasError ? retry : undefined}
          onBack={(values) => {
            setDraft(values);
            setShowDeposit(false);
          }}
          onSuccess={() => void navigate({ to: "/receivables/cashea" })}
        />
      ) : (
        <CasheaWeeklyReportStep
          step="reconcile"
          title="Reporte semanal Cashea"
          subtitle={
            <p className="text-muted-foreground tabular-value flex items-center gap-1.5 text-xs">
              <CalendarDays className="size-3.5" aria-hidden="true" />
              {formatCompactCalendarRange(report.periodFrom, report.periodTo)}
            </p>
          }
          action={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Cambiar reporte"
              className="-mr-2 text-xs sm:text-sm"
              onClick={onClearReport}
            >
              <FileUp className="hidden size-4 sm:block" aria-hidden="true" />
              <span>
                Cambiar<span className="hidden sm:inline"> reporte</span>
              </span>
            </Button>
          }
        >
          {isPending ? (
            <MetricsSkeleton count={2} />
          ) : (
            (hasError || !reconciliation) && (
              <CasheaDialogError onRetry={retry} isRetrying={isFetching}>
                {reconciliation
                  ? "No se pudieron actualizar las órdenes. Se muestran los últimos datos."
                  : "No se pudieron consultar las Órdenes Cashea."}
              </CasheaDialogError>
            )
          )}
          {reconciliation && (
            <>
              <CasheaWeeklyReportSummary
                report={report}
                reconciliation={reconciliation}
                canExpandToOtherBusinesses={businesses.length > 1}
                isMultiBusinessSearchEnabled={searchOtherBusinesses}
                onToggleMultiBusinessSearch={setSearchOtherBusinesses}
              />
              {reconciliation.blockingReasons.map((reason) => (
                <CasheaDialogError key={reason}>{reason}</CasheaDialogError>
              ))}
              <div className="divide-y">
                <CasheaWeeklyReportFinancialDetails report={report} reconciliation={reconciliation} />
                <CasheaWeeklyReportOrdersTable
                  reconciliation={reconciliation}
                  activeBusinessId={activeBusinessId}
                  showBusinessColumn={searchOtherBusinesses}
                  onAdjustOrder={adjustDialog.open}
                />
              </div>
              {reconciliation.canRegisterDeposit && (
                <div className="bg-card sticky bottom-0 flex justify-end border-t pt-3 pb-4 md:pb-0">
                  <Button
                    type="button"
                    className="w-full sm:w-auto"
                    disabled={isFetching || hasError}
                    onClick={() => setShowDeposit(true)}
                  >
                    {reconciliation.requiresExplicitConfirmation ? "Revisar depósito" : "Continuar al depósito"}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              )}
            </>
          )}
        </CasheaWeeklyReportStep>
      )}
      {adjustDialog.target && businessesById.has(adjustDialog.target.businessId) && (
        <AdjustCasheaOrderDialog
          key={adjustDialog.key}
          isOpen={adjustDialog.isOpen}
          onOpenChange={adjustDialog.setIsOpen}
          order={adjustDialog.target.order}
          businessId={adjustDialog.target.businessId}
          reportOrder={adjustDialog.target.reportOrder}
        />
      )}
    </>
  );
}

export function ReconcileCasheaReportPage() {
  const activeBusinessId = useBusinessStore((state) => state.activeBusinessId);
  const [report, setReport] = useState<ParsedCasheaWeeklyReport | null>(null);

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <ReportHeader />
      {report && activeBusinessId ? (
        <ReconcileCasheaReportWorkspace
          key={activeBusinessId}
          activeBusinessId={activeBusinessId}
          report={report}
          onClearReport={() => setReport(null)}
        />
      ) : (
        <CasheaWeeklyReportUploadStep onReportLoaded={setReport} />
      )}
    </section>
  );
}
