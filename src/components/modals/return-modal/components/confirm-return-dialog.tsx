import { ConfirmationAmounts } from "../../shared/confirmation-amounts";
import { TableHead } from "@/components/ui/table";
import { formatCurrencyUSD } from "@/utils/formatters";
import type { PendingReturnItem, PendingExchangeItem, ReturnSummary } from "../types";
import { getReturnSubmissionErrorMessage } from "@/components/modals/shared/submission-messages";
import { formatPendingReturnOrigin, getReturnAmountDetails, getReturnPresentation } from "../return-presentation";
import {
  ConfirmDialogLineRow,
  ConfirmDialogLineTable,
  ConfirmDialogTableSection,
  ModalConfirmDialog,
  ModalProductIdentity,
} from "@/components/modals/shared/modal-ui";
import type { ModalExchangeRate } from "@/components/modals/shared/use-modal-exchange-rate";
import { ReturnMovementBadge } from "@/features/returns";

type ConfirmReturnDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  returnItems: readonly PendingReturnItem[];
  exchangeItems: readonly PendingExchangeItem[];
  summary: ReturnSummary;
  exchangeRate: ModalExchangeRate;
  permissionBlockedReason: string | null;
  isSubmissionPending: boolean;
  notes: string;
  onConfirmSubmit: () => void | Promise<void>;
};

export function ConfirmReturnDialog({
  isOpen,
  onOpenChange,
  returnItems,
  exchangeItems,
  summary,
  exchangeRate,
  permissionBlockedReason,
  isSubmissionPending,
  notes,
  onConfirmSubmit,
}: ConfirmReturnDialogProps) {
  const presentation = getReturnPresentation(summary, true);
  const { isExchange } = presentation;
  const returnedUnitCount = returnItems.reduce((total, item) => total + item.quantity, 0);
  const exchangedUnitCount = exchangeItems.reduce((total, item) => total + item.quantity, 0);
  const allItems = [
    ...returnItems.map((item) => ({
      ...item,
      movement: "Entrada" as const,
      originNote: formatPendingReturnOrigin(item),
    })),
    ...exchangeItems.map((item) => ({
      ...item,
      movement: "Salida" as const,
      originNote: undefined,
    })),
  ];

  return (
    <ModalConfirmDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={presentation.confirmTitle}
      description={`${returnedUnitCount} ${returnedUnitCount === 1 ? "unidad" : "unidades"} de entrada${isExchange ? ` · ${exchangedUnitCount} ${exchangedUnitCount === 1 ? "unidad" : "unidades"} de salida` : ""}`}
      confirmLabel={presentation.actionLabel}
      pendingLabel="Registrando..."
      submissionErrorMessage={(error) => getReturnSubmissionErrorMessage(error, summary.returnType)}
      isSubmissionPending={isSubmissionPending}
      onConfirmSubmit={onConfirmSubmit}
      confirmDisabled={!exchangeRate.isReady || Boolean(permissionBlockedReason)}
      contentClassName="data-[size=default]:sm:max-w-2xl"
    >
      <ConfirmDialogTableSection className="bg-card border-border/80 sm:max-h-52">
        <ConfirmDialogLineTable
          header={
            <>
              <TableHead scope="col" className="hidden sm:table-cell">
                Movimiento
              </TableHead>
              <TableHead scope="col">Producto</TableHead>
              <TableHead scope="col" className="text-right">
                <span className="sm:hidden" aria-label="Cantidad">
                  Cant.
                </span>
                <span className="hidden sm:inline">Cantidad</span>
              </TableHead>
              <TableHead scope="col" className="text-right">
                Importe USD
              </TableHead>
            </>
          }
        >
          {allItems.map((item) => (
            <ConfirmDialogLineRow key={item.tempId}>
              <td className="hidden p-0 align-middle sm:table-cell">
                <ReturnMovementBadge kind={item.movement === "Entrada" ? "entry" : "exit"} />
              </td>
              <td className="min-w-0 p-0 align-middle">
                <ModalProductIdentity code={item.code} description={item.description} />
                {item.originNote && <p className="text-muted-foreground mt-0.5 text-[11px]">{item.originNote}</p>}
                <div className="mt-1 sm:hidden">
                  <ReturnMovementBadge kind={item.movement === "Entrada" ? "entry" : "exit"} />
                </div>
              </td>
              <td className="p-0 text-right align-middle whitespace-nowrap">
                <span className="tabular-value font-semibold">{item.quantity}</span>
              </td>
              <td className="p-0 text-right align-middle whitespace-nowrap">
                <span className="data-value font-semibold">{formatCurrencyUSD(item.totalUsd)}</span>
              </td>
            </ConfirmDialogLineRow>
          ))}
        </ConfirmDialogLineTable>
      </ConfirmDialogTableSection>

      <ConfirmationAmounts
        details={getReturnAmountDetails(summary, exchangeRate.isReady)}
        totalClassName={`text-sm leading-tight ${presentation.differenceClassName}`}
        total={{
          label: presentation.outcomeLabel,
          usd: presentation.differenceUsd,
          ves: exchangeRate.isReady ? presentation.differenceVes : null,
        }}
        rate={exchangeRate.isReady ? exchangeRate.displayValue : null}
      />
      {!exchangeRate.isReady && <p className="text-warning-foreground text-xs">{exchangeRate.statusMessage}</p>}
      {permissionBlockedReason && (
        <p role="alert" className="text-destructive text-xs font-medium">
          {permissionBlockedReason}
        </p>
      )}
      {notes && (
        <p className="text-xs break-words whitespace-pre-wrap">
          <span className="text-muted-foreground">Motivo: </span>
          {notes}
        </p>
      )}
    </ModalConfirmDialog>
  );
}
