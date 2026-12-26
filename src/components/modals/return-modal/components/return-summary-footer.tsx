import { IterationCcw } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ModalFooterActionRow, ModalShortcutActionButton } from "@/components/modals/shared/modal-ui";
import type { ModalExchangeRate } from "@/components/modals/shared/use-modal-exchange-rate";
import { ConfirmationAmounts } from "@/components/modals/shared/confirmation-amounts";
import type { ReturnSummary } from "../types";
import { getReturnAmountDetails, getReturnPresentation } from "../return-presentation";

type ReturnSummaryFooterProps = {
  hasReturnItems: boolean;
  summary: ReturnSummary;
  exchangeRate: ModalExchangeRate;
  permissionBlockedReason: string | null;
  isSubmissionPending: boolean;
  notes: string;
  onNotesChange: (notes: string) => void;
  onOpenConfirmDialog: () => void;
};

export function ReturnSummaryFooter({
  hasReturnItems,
  summary,
  exchangeRate,
  permissionBlockedReason,
  isSubmissionPending,
  notes,
  onNotesChange,
  onOpenConfirmDialog,
}: ReturnSummaryFooterProps) {
  const presentation = getReturnPresentation(summary, hasReturnItems);
  const isBlockedByExchangeRate = !exchangeRate.isReady;
  const canSubmit = hasReturnItems && !isSubmissionPending && !permissionBlockedReason && !isBlockedByExchangeRate;

  const buttonLabel = isSubmissionPending ? "Registrando..." : presentation.actionLabel;
  const blockedTooltip = permissionBlockedReason ?? (isBlockedByExchangeRate ? exchangeRate.statusMessage : undefined);

  return (
    <footer className="flex w-full flex-col gap-3">
      {!exchangeRate.isReady && (
        <section className="border-warning/40 bg-warning/8 rounded-md border px-3 py-2 text-xs">
          <p className="text-warning-foreground font-medium">{exchangeRate.statusTitle}</p>
          <p className="text-muted-foreground mt-1">{exchangeRate.statusMessage}</p>
        </section>
      )}

      <Input
        value={notes}
        onChange={(event) => onNotesChange(event.target.value)}
        placeholder="Motivo de la devolución (opcional)"
        aria-label="Motivo de la devolución"
        className="h-9 text-xs"
      />

      {hasReturnItems && (
        <ConfirmationAmounts
          details={getReturnAmountDetails(summary, exchangeRate.isReady)}
          total={{
            label: presentation.outcomeLabel,
            usd: presentation.differenceUsd,
            ves: exchangeRate.isReady ? presentation.differenceVes : null,
          }}
          totalClassName={`text-sm leading-tight ${presentation.differenceClassName}`}
          rate={exchangeRate.isReady ? exchangeRate.displayValue : null}
        />
      )}

      <ModalFooterActionRow message={hasReturnItems ? "" : "Agrega productos de entrada"}>
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="w-full md:w-auto">
              <ModalShortcutActionButton
                icon={<IterationCcw data-icon="inline-start" />}
                label={buttonLabel}
                disabled={!canSubmit}
                onClick={onOpenConfirmDialog}
              />
            </span>
          </TooltipTrigger>
          {blockedTooltip && (
            <TooltipContent>
              <p>{blockedTooltip}</p>
            </TooltipContent>
          )}
        </Tooltip>
      </ModalFooterActionRow>
    </footer>
  );
}
