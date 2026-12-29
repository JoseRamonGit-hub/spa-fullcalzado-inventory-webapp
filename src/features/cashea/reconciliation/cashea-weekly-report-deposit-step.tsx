import { useId, useState } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ActiveBusinessContext } from "@/features/business";
import { getBusinessRuleErrorMessage } from "@/lib/errors";
import type { Business, CasheaDepositInput } from "@/types";
import { formatCompactCalendarRange, formatCurrencyUSD, formatCurrencyVES, formatInteger } from "@/utils/formatters";
import { CASHEA_DEPOSIT_REGISTER_ERROR_MESSAGE, type CasheaDepositDraft } from "../deposits/cashea-deposit-draft";
import { adjustmentAmounts, adjustmentLabels, signedAdjustment } from "./cashea-report-adjustments";
import { useCasheaDepositForm } from "../deposits/use-cashea-deposit-form";
import { useRegisterCasheaDeposit, useRegisterCasheaDepositsAcrossBusinesses } from "../data/use-cashea-mutations";
import type { ParsedCasheaWeeklyReport } from "./parse-cashea-weekly-report";
import { prorateReceivedVesAcrossBusinesses, type CasheaReconciliationResult } from "./reconcile-cashea-weekly-report";
import { CasheaDepositFormFields, CasheaDepositPreviewSummary } from "../deposits/cashea-deposit-preview";
import { CasheaDialogError, CasheaDialogSummary, CasheaDialogWarning } from "../shared/cashea-dialog-summary";
import { CasheaBusinessBreakdown, CasheaReportAlly } from "../shared/cashea-order-primitives";
import { useIdempotentRequestId } from "../shared/use-idempotent-request-id";
import { CasheaWeeklyReportStep } from "./cashea-weekly-report-step";

type CasheaWeeklyReportDepositStepProps = {
  reportBusiness: Business;
  report: ParsedCasheaWeeklyReport;
  reconciliation: CasheaReconciliationResult;
  initialDraft?: CasheaDepositDraft;
  adjustmentNote: string;
  isRefreshing: boolean;
  onRetry?: () => void;
  onBack: (draft: CasheaDepositDraft) => void;
  onSuccess: () => void;
};

export function CasheaWeeklyReportDepositStep({
  reportBusiness,
  report,
  reconciliation,
  onBack,
  initialDraft,
  adjustmentNote,
  isRefreshing,
  onRetry,
  onSuccess,
}: CasheaWeeklyReportDepositStepProps) {
  const adjusted = reconciliation.appliedAdjustments.length > 0;
  const confirmCheckboxId = useId();
  const [confirmedReview, setConfirmedReview] = useState<string | null>(null);
  const review = JSON.stringify([
    reconciliation.appliedAdjustments,
    reconciliation.depositExpectedNetUsd,
    reconciliation.reportOrderRows.map(({ status, appOrder }) => [
      status,
      appOrder?.business_id,
      appOrder?.id,
      appOrder?.order_number,
      appOrder?.total_usd,
      appOrder?.financed_usd,
      appOrder?.initial_coupon_usd,
      appOrder?.expected_net_usd,
    ]),
  ]);
  const hasConfirmedDifferences = confirmedReview === review;
  const [submissionError, setSubmissionError] = useState<string | null>(null);

  const singleGroup = reconciliation.businessGroups.length === 1 ? reconciliation.businessGroups[0] : null;
  const includesOtherBusinesses = singleGroup?.business.id !== reportBusiness.id;
  const registerSingleMutation = useRegisterCasheaDeposit(singleGroup?.business.id);
  const registerMultiMutation = useRegisterCasheaDepositsAcrossBusinesses();
  const { getRequestId, clearRequestId } = useIdempotentRequestId();
  const isSubmitting = registerSingleMutation.isPending || registerMultiMutation.isPending;

  const depositForm = useCasheaDepositForm({
    orders: reconciliation.collectibleOrders,
    initialDraft,
    expectedNetUsdOverride: reconciliation.depositExpectedNetUsd,
    onSubmit: handleSubmitDeposit,
  });

  const businessAllocations =
    depositForm.preview.receivedVes !== null && reconciliation.businessGroups.length > 1
      ? new Map(
          prorateReceivedVesAcrossBusinesses(
            depositForm.preview.receivedVes,
            reconciliation.businessGroups.map((group) => ({
              businessId: group.business.id,
              expectedNetUsd: group.depositNetUsd,
              financedUsd: group.totals.financedUsd,
            })),
          ).map((item) => [item.businessId, item.receivedVes]),
        )
      : null;

  const invalidAllocation =
    businessAllocations && Array.from(businessAllocations.values()).some((amount) => amount <= 0);
  const isConfirmationSatisfied = !reconciliation.requiresExplicitConfirmation || hasConfirmedDifferences;
  const canSubmit = Boolean(
    depositForm.deposit &&
    reconciliation.canRegisterDeposit &&
    isConfirmationSatisfied &&
    !isSubmitting &&
    !isRefreshing &&
    !onRetry &&
    !invalidAllocation,
  );

  async function handleSubmitDeposit(deposit: CasheaDepositInput) {
    if (!canSubmit) return;
    setSubmissionError(null);

    try {
      if (singleGroup && !includesOtherBusinesses && !adjusted) {
        const orderIds = singleGroup.orders.map((order) => order.id);
        const expectedOriginalNetUsd = singleGroup.totals.expectedNetUsd;
        const requestId = getRequestId([
          "single",
          singleGroup.business.id,
          [...orderIds].sort(),
          deposit.receivedVes,
          deposit.depositDate,
          deposit.appliedRate,
          deposit.reference,
          expectedOriginalNetUsd,
        ]);
        await registerSingleMutation.mutateAsync({
          requestId,
          orderIds,
          receivedVes: deposit.receivedVes,
          depositDate: deposit.depositDate,
          appliedRate: deposit.appliedRate,
          reference: deposit.reference,
          expectedOriginalNetUsd,
        });
      } else {
        const appliedAdjustments = adjusted ? adjustmentAmounts(reconciliation.appliedAdjustments) : undefined;
        const entries = reconciliation.businessGroups.map((group) => ({
          businessId: group.business.id,
          originalNetUsd: group.totals.expectedNetUsd,
          ...(adjusted && { adjustments: adjustmentAmounts(group.adjustments) }),
          orderIds: group.orders.map((order) => order.id),
          receivedVes: singleGroup ? deposit.receivedVes : (businessAllocations?.get(group.business.id) ?? 0),
        }));
        const requestId = getRequestId([
          "multi",
          reportBusiness.id,
          deposit.receivedVes,
          deposit.depositDate,
          deposit.appliedRate,
          deposit.reference,
          appliedAdjustments ?? null,
          adjusted ? adjustmentNote || null : null,
          entries.map((entry) => ({
            ...entry,
            orderIds: [...entry.orderIds].sort(),
          })),
        ]);
        await registerMultiMutation.mutateAsync({
          requestId,
          reportBusinessId: reportBusiness.id,
          ...(adjusted && {
            adjustments: appliedAdjustments,
            adjustmentNote: adjustmentNote || undefined,
          }),
          entries,
          totalReceivedVes: deposit.receivedVes,
          depositDate: deposit.depositDate,
          appliedRate: deposit.appliedRate,
          reference: deposit.reference,
        });
      }

      clearRequestId();
      const count = reconciliation.counts.collectible;
      toast.success(
        singleGroup
          ? count === 1
            ? "Orden Cashea cobrada"
            : `${formatInteger(count)} órdenes Cashea cobradas`
          : `${formatInteger(count)} órdenes cobradas en ${formatInteger(reconciliation.businessGroups.length)} negocios`,
      );
      onSuccess();
    } catch (error) {
      setSubmissionError(getBusinessRuleErrorMessage(error, CASHEA_DEPOSIT_REGISTER_ERROR_MESSAGE));
    }
  }

  return (
    <CasheaWeeklyReportStep
      step="deposit"
      title={singleGroup ? "Depósito Cashea" : "Depósitos Cashea por negocio"}
      subtitle={
        singleGroup && includesOtherBusinesses && <ActiveBusinessContext businessId={singleGroup.business.id} />
      }
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit) void depositForm.form.handleSubmit();
        }}
        className="bg-card flex flex-col gap-4 rounded-xl border p-4 shadow-xs sm:p-5"
      >
        <CasheaDialogSummary
          label="Resumen del depósito"
          className="border-t-0"
          rows={[
            { label: "Período", value: formatCompactCalendarRange(report.periodFrom, report.periodTo) },
            { label: "Aliado del Excel", value: <CasheaReportAlly name={report.allyName} /> },
            { label: "Negocio de origen del reporte", value: reportBusiness.name },
            { label: "Órdenes a cobrar", value: formatInteger(reconciliation.counts.collectible) },
            ...(adjusted
              ? [
                  { label: "Neto original", value: formatCurrencyUSD(reconciliation.originalNetUsd) },
                  ...reconciliation.appliedAdjustments.map(({ key, amountUsd }) => ({
                    label: adjustmentLabels[key],
                    value: signedAdjustment(amountUsd),
                  })),
                ]
              : []),
            ...(reconciliation.previouslyCollectedUsd > 0
              ? [{ label: "Ya cobrado", value: formatCurrencyUSD(reconciliation.previouslyCollectedUsd) }]
              : []),
            ...(adjusted || reconciliation.netDifferenceUsd !== 0
              ? [{ label: "Neto del reporte", value: formatCurrencyUSD(report.summary.totalPayableUsd) }]
              : []),
            {
              label:
                reconciliation.counts.collectible < reconciliation.counts.totalInReport
                  ? adjusted
                    ? "Neto parcial ajustado"
                    : "Neto parcial"
                  : adjusted
                    ? "Neto ajustado"
                    : "Neto esperado",
              value: formatCurrencyUSD(reconciliation.depositExpectedNetUsd),
              isKey: true,
            },
          ]}
        />

        {adjusted && adjustmentNote && (
          <p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">Observación · {adjustmentNote}</p>
        )}
        <CasheaDepositFormFields
          depositForm={depositForm}
          collapseOptionalFields
          disabled={isSubmitting}
          className="grid-cols-1 sm:grid-cols-2"
        />

        {!singleGroup && (
          <section aria-label="Prorrateo por negocio" className="divide-y text-xs">
            {reconciliation.businessGroups.some((group) => group.depositNetUsd <= 0) && (
              <CasheaDialogWarning>
                El reparto usa el Monto financiado porque un negocio tiene un Neto esperado igual o inferior a cero.
              </CasheaDialogWarning>
            )}
            <CasheaBusinessBreakdown groups={reconciliation.businessGroups} allocations={businessAllocations} />
            {invalidAllocation && (
              <CasheaDialogError>
                El monto debe cubrir al menos {formatCurrencyVES(0.01)} por negocio.
              </CasheaDialogError>
            )}
          </section>
        )}
        <CasheaDepositPreviewSummary preview={depositForm.preview} />

        {reconciliation.requiresExplicitConfirmation && (
          <CasheaDialogWarning role="status">
            <ul className="list-disc space-y-0.5 pl-4">
              {reconciliation.confirmationReasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
            <label
              htmlFor={confirmCheckboxId}
              className="text-foreground mt-1.5 flex cursor-pointer items-center gap-2 font-medium"
            >
              <Checkbox
                id={confirmCheckboxId}
                checked={hasConfirmedDifferences}
                onCheckedChange={(checked) => setConfirmedReview(checked === true ? review : null)}
                disabled={isSubmitting}
              />
              <span>Acepto estas diferencias</span>
            </label>
          </CasheaDialogWarning>
        )}

        {onRetry && (
          <CasheaDialogError onRetry={onRetry} isRetrying={isRefreshing}>
            Actualiza las órdenes antes de cobrar.
          </CasheaDialogError>
        )}
        {submissionError && <CasheaDialogError>{submissionError}</CasheaDialogError>}
        <div className="flex flex-col-reverse gap-2 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={() => onBack(depositForm.form.state.values)}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Volver a conciliación
          </Button>
          <Button type="submit" disabled={!canSubmit}>
            {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {isSubmitting
              ? "Registrando..."
              : reconciliation.isMultiBusiness
                ? "Registrar depósitos"
                : "Registrar depósito"}
          </Button>
        </div>
      </form>
    </CasheaWeeklyReportStep>
  );
}
