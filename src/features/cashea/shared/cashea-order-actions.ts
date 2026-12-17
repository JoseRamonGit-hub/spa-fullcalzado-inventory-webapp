import type { CasheaOrder } from "@/types";

export type PendingIndividualOrder = CasheaOrder & { status: "pending"; sale_id: string };

export type CasheaOrderActions = {
  onCollectOrder: (order: CasheaOrder) => void;
  onAdjustOrder: (order: PendingIndividualOrder) => void;
  onReturnOrder: (order: PendingIndividualOrder) => void;
  onVoidOrder: (order: PendingIndividualOrder) => void;
  onRevertDeposit: (order: CasheaOrder) => void;
};

export function canCollectOrder(order: CasheaOrder) {
  return order.status === "pending";
}

export function isPendingIndividualOrder(order: CasheaOrder): order is PendingIndividualOrder {
  return canCollectOrder(order) && Boolean(order.sale_id);
}

export function getCasheaOrderActions(order: CasheaOrder) {
  if (order.status === "collected") return { canRevertDeposit: true, individualOrder: null };
  if (!canCollectOrder(order)) return null;
  return { canRevertDeposit: false, individualOrder: isPendingIndividualOrder(order) ? order : null };
}
