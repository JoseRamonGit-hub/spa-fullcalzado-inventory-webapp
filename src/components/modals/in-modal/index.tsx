import { useState } from "react";
import { ResponsiveModal } from "@/components/modals/shared/responsive-modal";
import { useBatch } from "./hooks/use-batch";
import { useSubmitBatch } from "./hooks/use-submit-batch";
import { UnifiedEntryForm } from "./components/unified-entry-form";
import { ConfirmBatchDialog } from "./components/confirm-batch-dialog";
import { EntryReceipt } from "@/components/modals/shared/entry-receipt";
import { BatchSummaryFooter } from "./components/batch-summary-footer";
import { useModalKeyboardShortcuts } from "@/components/modals/shared/use-modal-keyboard-shortcuts";
import { PendingBatchPanel } from "./components/pending-batch-panel";
import { BatchSummaryBlock } from "./components/batch-summary-block";

type InModalProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
};

export function InModal({ isOpen, onOpenChange }: InModalProps) {
  const [isConfirmDialogOpen, setIsConfirmDialogOpen] = useState(false);

  const { pendingBatchItems, addPendingBatchItem, removePendingBatchItem, clearPendingBatchItems } = useBatch();

  const { submitPendingBatchItems, isSubmissionPending, receipt, submissionError, resetSubmission } = useSubmitBatch({
    pendingBatchItems,
    clearPendingBatchItems,
    onSuccess: () => setIsConfirmDialogOpen(false),
  });

  const handleModalOpenChange = (isCurrentlyOpen: boolean) => {
    if (!isCurrentlyOpen) {
      resetSubmission();
      clearPendingBatchItems();
    }
    onOpenChange(isCurrentlyOpen);
  };

  const keyboardShortcuts = [
    {
      key: "enter",
      shiftKey: true,
      when: pendingBatchItems.length > 0,
      stopPropagation: true,
      onTrigger: () => setIsConfirmDialogOpen(true),
    },
  ];

  useModalKeyboardShortcuts({ enabled: isOpen, shortcuts: keyboardShortcuts });

  if (receipt) {
    return <EntryReceipt receipt={receipt} isOpen={isOpen} onOpenChange={handleModalOpenChange} />;
  }

  return (
    <>
      <ResponsiveModal
        open={isOpen}
        onOpenChange={handleModalOpenChange}
        title="Carga de Inventario"
        description="Busca un producto existente o ingresa un código nuevo para agregarlo al lote."
        dialogClassName="sm:max-w-5xl"
        avoidCloseFromOutsideClick
        footer={
          <BatchSummaryFooter
            pendingBatchItems={pendingBatchItems}
            isSubmissionPending={isSubmissionPending}
            onOpenConfirmDialog={() => setIsConfirmDialogOpen(true)}
          />
        }
      >
        <section className="flex flex-col gap-3 md:gap-4">
          <UnifiedEntryForm
            pendingBatchItems={pendingBatchItems}
            onAddPendingBatchItem={(item) => {
              resetSubmission();
              addPendingBatchItem(item);
            }}
          />

          {!isConfirmDialogOpen && submissionError && (
            <p role="alert" className="text-destructive text-xs">
              {submissionError}
            </p>
          )}
          <div className="grid min-h-0 gap-3 md:grid-cols-[minmax(0,1fr)_17rem]">
            <PendingBatchPanel
              pendingBatchItems={pendingBatchItems}
              onRemovePendingBatchItem={(id) => {
                resetSubmission();
                removePendingBatchItem(id);
              }}
            />
            <BatchSummaryBlock pendingBatchItems={pendingBatchItems} />
          </div>
        </section>
      </ResponsiveModal>

      <ConfirmBatchDialog
        isOpen={isConfirmDialogOpen}
        onOpenChange={setIsConfirmDialogOpen}
        pendingBatchItems={pendingBatchItems}
        isSubmissionPending={isSubmissionPending}
        onConfirmSubmit={submitPendingBatchItems}
      />
    </>
  );
}
