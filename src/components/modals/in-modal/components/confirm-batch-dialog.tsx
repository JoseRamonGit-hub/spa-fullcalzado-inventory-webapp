import { getBusinessRuleErrorMessage } from "@/lib/errors";
import { useCan } from "@/features/auth";
import { BatchActionBadge } from "./batch-action-badge";
import { TableHead } from "@/components/ui/table";
import { formatCurrencyUSD } from "@/utils/formatters";
import type { BatchItem } from "../types";
import { MODAL_SUBMISSION_ERROR_MESSAGES } from "@/components/modals/shared/submission-messages";
import {
  ConfirmDialogLineRow,
  ConfirmDialogLineTable,
  ConfirmDialogTableSection,
  ModalConfirmDialog,
  ModalProductIdentity,
} from "@/components/modals/shared/modal-ui";

type ConfirmBatchDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  pendingBatchItems: BatchItem[];
  isSubmissionPending: boolean;
  onConfirmSubmit: () => void | Promise<void>;
};

export function ConfirmBatchDialog({
  isOpen,
  onOpenChange,
  pendingBatchItems,
  isSubmissionPending,
  onConfirmSubmit,
}: ConfirmBatchDialogProps) {
  const hasCatalogEdits = pendingBatchItems.some((item) => item.kind === "existing" && item.catalogEdit);
  const canEditCatalog = useCan("products.manage");
  const permissionLost = hasCatalogEdits && !canEditCatalog;
  const isMultipleProducts = pendingBatchItems.length !== 1;
  const productLabel = pendingBatchItems.length === 1 ? "producto" : "productos";

  return (
    <ModalConfirmDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title="Confirmar carga"
      description={`${pendingBatchItems.length} ${productLabel} para cargar`}
      confirmLabel={`Cargar ${isMultipleProducts ? "productos" : "producto"}`}
      pendingLabel="Procesando..."
      submissionErrorMessage={(error) =>
        getBusinessRuleErrorMessage(error, MODAL_SUBMISSION_ERROR_MESSAGES.inventoryLoad)
      }
      isSubmissionPending={isSubmissionPending}
      confirmDisabled={permissionLost}
      onConfirmSubmit={onConfirmSubmit}
      contentClassName="data-[size=default]:sm:max-w-2xl"
    >
      {permissionLost ? (
        <p role="alert" className="text-destructive text-xs">
          Ya no tienes permiso para editar el catálogo. Vuelve al lote y agrega de nuevo los productos marcados «Reponer
          y editar» sin cambiar sus datos.
        </p>
      ) : (
        hasCatalogEdits && (
          <p className="text-muted-foreground text-xs">
            Los cambios de precio o descripción se guardarán en el catálogo junto con la entrada.
          </p>
        )
      )}
      <ConfirmDialogTableSection className="bg-card border-border/80 sm:max-h-64">
        <ConfirmDialogLineTable
          header={
            <>
              <TableHead scope="col" className="hidden sm:table-cell">
                Acción
              </TableHead>
              <TableHead scope="col">Producto</TableHead>
              <TableHead scope="col" className="text-right">
                <span className="sm:hidden" aria-label="Cantidad">
                  Cant.
                </span>
                <span className="hidden sm:inline">Cantidad</span>
              </TableHead>
              <TableHead scope="col" className="text-right">
                Precio USD
              </TableHead>
            </>
          }
        >
          {pendingBatchItems.map((item, index) => (
            <ConfirmDialogLineRow key={item.tempId}>
              <td className="hidden p-0 align-middle sm:table-cell">
                <BatchActionBadge item={item} />
              </td>
              <td className="min-w-0 p-0 align-middle">
                <div className="flex items-baseline gap-1">
                  <span className="tabular-value text-muted-foreground">{index + 1}.</span>
                  <ModalProductIdentity
                    code={item.code}
                    description={
                      item.kind === "existing" ? (item.catalogEdit?.description ?? item.description) : item.description
                    }
                  />
                </div>
                <div className="mt-1 sm:hidden">
                  <BatchActionBadge item={item} />
                </div>
              </td>
              <td className="tabular-value p-0 text-right align-middle whitespace-nowrap">
                {item.kind === "new" ? (
                  <span className="text-foreground font-semibold">{item.initialStock}</span>
                ) : (
                  <span className="inline-flex items-center gap-1 sm:w-full sm:justify-end">
                    <span className="text-muted-foreground">{item.currentStock}</span>
                    <span className="text-muted-foreground">→</span>
                    <span className="text-foreground font-medium">{item.currentStock + item.addedQuantity}</span>
                    <span className="text-muted-foreground hidden text-[11px] sm:inline-block">
                      ({item.addedQuantity > 0 ? "+" : ""}
                      {item.addedQuantity})
                    </span>
                  </span>
                )}
              </td>
              <td className="data-value p-0 text-right align-middle font-semibold whitespace-nowrap">
                {formatCurrencyUSD(
                  item.kind === "new" ? item.priceUsd : (item.catalogEdit?.price_usd ?? item.currentPriceUsd),
                )}
              </td>
            </ConfirmDialogLineRow>
          ))}
        </ConfirmDialogLineTable>
      </ConfirmDialogTableSection>
    </ModalConfirmDialog>
  );
}
