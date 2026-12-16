import { useCan } from "@/features/auth/permissions";
import { useState } from "react";
import { hashKey } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MetricsSkeleton } from "@/components/ui/metrics-skeleton";
import { BusinessModuleTitle } from "@/features/business/components/business-module-title";
import { useBusinesses } from "@/features/business/hooks/useBusinessQueries";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { useDialogTarget } from "@/hooks/use-dialog-target";
import type { CasheaAdjustmentKey } from "@/types";
import { formatCompactCalendarRange } from "@/utils/formatters";
import type { PendingIndividualOrder } from "./cashea-order-actions";
import type { CasheaDepositDraft } from "./cashea-deposit-draft";
import { AdjustCasheaOrderDialog } from "./components/adjust-cashea-order-dialog";
import { CasheaDialogError } from "./components/cashea-dialog-summary";
import { CasheaReportAdjustments } from "./components/cashea-report-adjustments";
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
  const [review, setReview] = useState<{ ordersKey: string; keys: CasheaAdjustmentKey[] }>();
  const [adjustmentNote, setAdjustmentNote] = useState("");
  const [draft, setDraft] = useState<CasheaDepositDraft>();
  const adjustDialog = useDialogTarget<{
    order: PendingIndividualOrder;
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
  const isFetching = businessesQuery.isFetching || orderQueries.some((query) => query.isFetching);
  const isSearching = searchOtherBusinesses && orderQueries.some((query) => query.isPending);

  function toggleBusinessSearch(enabled: boolean) {
    setReview(undefined);
    setSearchOtherBusinesses(enabled);
  }

  const visibleQueries = businessIds
    .map((id, index) => [id, orderQueries[index]] as const)
    .filter(([id]) => !isSearching || id === activeBusinessId);
  const hasError = businessesQuery.isError || visibleQueries.some(([, query]) => query.isError);
  const activeBusiness = businessesById.get(activeBusinessId);
  const hasCompleteData = activeBusiness && visibleQueries.every(([, query]) => query.data !== undefined);
  const ordersByBusiness = new Map(visibleQueries.map(([id, query]) => [id, query.data ?? []]));
  const ordersKey = hashKey([...ordersByBusiness]);
  const staleReview = review && review.keys.length > 0 && review.ordersKey !== ordersKey;
  const reconciliation = hasCompleteData
    ? reconcileCasheaWeeklyReport({
        report,
        selectedAdjustments: staleReview ? [] : review?.keys,
        ordersByBusiness,
        activeBusinessId,
        businessesById,
      })
    : null;

  function retry() {
    if (businessesQuery.isError || !activeBusiness) void businessesQuery.refetch();
    for (const query of orderQueries) {
      if (query.isError) void query.refetch();
    }
  }

  return (
    <>
      {showDeposit && !staleReview && reconciliation?.canRegisterDeposit && activeBusiness ? (
        <CasheaWeeklyReportDepositStep
          reportBusiness={activeBusiness}
          report={report}
          reconciliation={reconciliation}
          initialDraft={draft}
          adjustmentNote={adjustmentNote.trim()}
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
            <p className="text-muted-foreground tabular-value text-xs">
              {formatCompactCalendarRange(report.periodFrom, report.periodTo)}
            </p>
          }
          action={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Cambiar reporte"
              className="-mr-2 text-xs max-sm:min-h-10 sm:text-sm"
              onClick={onClearReport}
            >
              <FileUp className="hidden size-4 sm:block" aria-hidden="true" />
              <span>
                Cambiar<span className="hidden sm:inline"> reporte</span>
              </span>
            </Button>
          }
        >
          {isPending && !isSearching ? (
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
                businesses={businesses}
                activeBusinessId={activeBusinessId}
                isSearching={isSearching}
                isMultiBusinessSearchEnabled={searchOtherBusinesses}
                onToggleMultiBusinessSearch={toggleBusinessSearch}
              />
              {staleReview && (
                <p role="alert" className="text-warning-foreground text-sm">
                  Las órdenes cambiaron. Vuelve a revisar los ajustes antes de cobrar.
                </p>
              )}
              {reconciliation.availableAdjustments.length > 0 && (
                <CasheaReportAdjustments
                  reconciliation={reconciliation}
                  note={adjustmentNote}
                  onNoteChange={setAdjustmentNote}
                  onChange={(keys) => setReview({ keys, ordersKey })}
                  disabled={isSearching || isFetching || hasError}
                />
              )}
              <div className="bg-card @container/report divide-y rounded-xl border px-3 py-1 shadow-xs sm:px-5">
                <CasheaWeeklyReportFinancialDetails report={report} reconciliation={reconciliation} />
                <CasheaWeeklyReportOrdersTable
                  reconciliation={reconciliation}
                  activeBusinessId={activeBusinessId}
                  showBusinessColumn={searchOtherBusinesses && !isSearching}
                  onAdjustOrder={adjustDialog.open}
                />
              </div>
              {reconciliation.canRegisterDeposit && (
                <Button
                  type="button"
                  className="w-full sm:w-auto sm:self-end"
                  disabled={isSearching || isFetching || hasError}
                  onClick={() => {
                    if (staleReview) setReview(undefined);
                    setShowDeposit(true);
                  }}
                >
                  {reconciliation.requiresExplicitConfirmation ? "Revisar depósito" : "Continuar al depósito"}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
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
  const canManageCashea = useCan("cashea.manage");
  const activeBusinessId = useBusinessStore((state) => state.activeBusinessId);
  const [report, setReport] = useState<ParsedCasheaWeeklyReport | null>(null);

  if (!canManageCashea) return null;
  return (
    <section className="bg-background flex min-h-0 flex-1 flex-col">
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
