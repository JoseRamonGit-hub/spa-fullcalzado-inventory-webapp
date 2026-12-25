import type { PendingSaleLine } from "../types";
import { sumCurrencyTotals } from "@/components/modals/shared/currency-totals";
import { usePendingItems } from "@/components/modals/shared/use-pending-items";
import { allocateVesAmounts } from "@/utils/money";

export interface PendingSaleLinesState {
  pendingSaleLines: PendingSaleLine[];
  addPendingSaleLine: (saleLine: PendingSaleLine) => void;
  removePendingSaleLine: (tempId: string) => void;
  clearPendingSaleLines: () => void;
  totalAmountUsd: number;
  totalAmountVes: number;
}

export function usePendingSaleLines(exchangeRate?: number): PendingSaleLinesState {
  const { items, addItem, removeItem, clearItems } = usePendingItems<PendingSaleLine>();

  const hasValidRate = exchangeRate !== undefined && Number.isFinite(exchangeRate) && exchangeRate > 0;
  const allocatedVes = hasValidRate
    ? allocateVesAmounts(
        items.map((line) => line.totalUsd),
        exchangeRate,
      )
    : null;
  const pendingSaleLines = allocatedVes
    ? items.map((line, index) => ({ ...line, totalVes: allocatedVes[index] }))
    : items;

  const totals = sumCurrencyTotals(pendingSaleLines, hasValidRate ? exchangeRate : undefined);

  return {
    pendingSaleLines,
    addPendingSaleLine: addItem,
    removePendingSaleLine: removeItem,
    clearPendingSaleLines: clearItems,
    totalAmountUsd: totals.usd,
    totalAmountVes: totals.ves,
  };
}
