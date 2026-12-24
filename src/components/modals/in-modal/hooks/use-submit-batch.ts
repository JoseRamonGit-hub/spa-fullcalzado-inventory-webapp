import { useRef } from "react";
import { getBusinessRuleErrorMessage } from "@/lib/errors";
import { useConfirmInventoryEntry } from "@/features/inventory";
import { useCan } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import type { BatchItem } from "../batch-item";

type UseSubmitBatchProps = {
  pendingBatchItems: BatchItem[];
  clearPendingBatchItems: () => void;
  onSuccess: () => void;
};

export function useSubmitBatch({ pendingBatchItems, clearPendingBatchItems, onSuccess }: UseSubmitBatchProps) {
  const canConfirm = useCan("operations.use");
  const businessId = useBusinessStore((state) => state.activeBusinessId);
  const confirmEntryMutation = useConfirmInventoryEntry();
  const pendingEntryRequest = useRef<{ items: BatchItem[]; requestId: string } | null>(null);

  const submitPendingBatchItems = async () => {
    if (!canConfirm || !businessId || !pendingBatchItems.length) return;

    if (pendingEntryRequest.current?.items !== pendingBatchItems) {
      pendingEntryRequest.current = { items: pendingBatchItems, requestId: crypto.randomUUID() };
    }
    await confirmEntryMutation.mutateAsync(
      {
        businessId,
        requestId: pendingEntryRequest.current.requestId,
        lines: pendingBatchItems.map((item) =>
          item.kind === "new"
            ? { code: item.code, description: item.description, price_usd: item.priceUsd, quantity: item.initialStock }
            : {
                product_id: item.productId,
                quantity: item.addedQuantity,
                ...(item.catalogEdit && { catalog_edit: item.catalogEdit }),
              },
        ),
      },
      {
        onSuccess: () => {
          pendingEntryRequest.current = null;
          clearPendingBatchItems();
          onSuccess();
        },
      },
    );
  };

  return {
    submitPendingBatchItems,
    isSubmissionPending: confirmEntryMutation.isPending,
    receipt: confirmEntryMutation.data,
    submissionError: getBusinessRuleErrorMessage(confirmEntryMutation.error, ""),
    resetSubmission: confirmEntryMutation.reset,
  };
}
