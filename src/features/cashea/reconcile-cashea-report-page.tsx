import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MetricsSkeleton } from "@/components/ui/metrics-skeleton";
import { BusinessModuleTitle } from "@/features/business/components/business-module-title";
import { useBusinesses } from "@/features/business/hooks/useBusinessQueries";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { useDialogTarget } from "@/hooks/use-dialog-target";
import type { CasheaAdjustmentKey, CasheaOrder } from "@/types";
import { formatCompactCalendarRange } from "@/utils/formatters";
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

const BUSINESS_SEARCH_MIN_MS = 850;
const BUSINESS_RETURN_MS = 550;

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
  const [transitionStartedAt, setTransitionStartedAt] = useState<number | null>(null);
  const [showDeposit, setShowDeposit] = useState(false);
  const [review, setReview] = useState<{ snapshot: string; keys: CasheaAdjustmentKey[] }>();
  const [adjustmentNote, setAdjustmentNote] = useState("");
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
  const isFetching = businessesQuery.isFetching || orderQueries.some((query) => query.isFetching);
  const isSearching = searchOtherBusinesses && transitionStartedAt !== null;
  const transitionDuration = searchOtherBusinesses ? BUSINESS_SEARCH_MIN_MS : BUSINESS_RETURN_MS;

  useEffect(() => {
    if (transitionStartedAt === null || (isSearching && (isFetching || isPending))) return;
    const remaining = transitionDuration - (Date.now() - transitionStartedAt);
    const timer = window.setTimeout(() => setTransitionStartedAt(null), Math.max(0, remaining));
    return () => window.clearTimeout(timer);
  }, [transitionStartedAt, transitionDuration, isSearching, isFetching, isPending]);

  function toggleBusinessSearch(enabled: boolean) {
    setReview(undefined);
    setSearchOtherBusinesses(enabled);
    setTransitionStartedAt(isSearching ? null : Date.now());
  }

  // Keep the active report visible until the other businesses can be shown together.
  const visibleQueries = businessIds
    .map((id, index) => [id, orderQueries[index]] as const)
    .filter(([id]) => !isSearching || id === activeBusinessId);
  const hasError = businessesQuery.isError || visibleQueries.some(([, query]) => query.isError);
  const activeBusiness = businessesById.get(activeBusinessId);
  const hasCompleteData = activeBusiness && visibleQueries.every(([, query]) => query.data !== undefined);
  // A refresh can change a business's share, even if the report itself hasn't changed.
  const snapshot = JSON.stringify(
    visibleQueries.map(([id, query]) => [
      id,
      query.data?.map((o) => [
        o.id,
        o.status,
        o.sale_date,
        o.order_number,
        o.total_usd,
        o.paid_today_usd,
        o.financed_usd,
        o.initial_coupon_usd,
        o.service_fee_pct,
        o.advance_fee_pct,
        o.iva_pct,
        o.islr_pct,
        o.expected_net_usd,
        o.deposit_id,
      ]),
    ]),
  );
  const staleReview = review && review.keys.length > 0 && review.snapshot !== snapshot;
  const reconciliation = hasCompleteData
    ? reconcileCasheaWeeklyReport({
        report,
        selectedAdjustments: staleReview ? [] : review?.keys,
        ordersByBusiness: new Map(visibleQueries.map(([id, query]) => [id, query.data ?? []])),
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
                transitionDuration={transitionStartedAt !== null ? transitionDuration : null}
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
                  onChange={(keys) => setReview({ keys, snapshot })}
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
  const activeBusinessId = useBusinessStore((state) => state.activeBusinessId);
  const [report, setReport] = useState<ParsedCasheaWeeklyReport | null>(null);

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
