import type { PendingSaleLine } from "../types";
import { usePendingItems } from "@/components/modals/shared/use-pending-items";
import { allocateVesAmounts, convertUsdToVes, isValidExchangeRate, roundCents, sumAmounts } from "@/utils/money";

export interface PendingSaleLinesState {
  pendingSaleLines: PendingSaleLine[];
  addPendingSaleLine: (saleLine: PendingSaleLine) => void;
  removePendingSaleLine: (tempId: string) => void;
  clearPendingSaleLines: () => void;
  productsTotalUsd: number;
  productsTotalVes: number;
  surchargeUsd: number;
  surchargeVes: number;
  totalAmountUsd: number;
  totalAmountVes: number;
}

export function usePendingSaleLines(exchangeRate?: number, rawSurchargeUsd: number | null = 0): PendingSaleLinesState {
  const { items, addItem, removeItem, clearItems } = usePendingItems<PendingSaleLine>();

  const hasValidRate = isValidExchangeRate(exchangeRate);
  const surchargeUsd =
    typeof rawSurchargeUsd === "number" && Number.isFinite(rawSurchargeUsd) && rawSurchargeUsd > 0
      ? roundCents(rawSurchargeUsd)
      : 0;

  const hasSurcharge = items.length > 0 && surchargeUsd > 0;
  const lineTotalsUsd = items.map((line) => line.totalUsd);
  const allocationInputs = hasSurcharge ? [...lineTotalsUsd, surchargeUsd] : lineTotalsUsd;
  const allocatedVes = hasValidRate ? allocateVesAmounts(allocationInputs, exchangeRate) : null;

  const pendingSaleLines = allocatedVes
    ? items.map((line, index) => ({ ...line, totalVes: allocatedVes[index] }))
    : items;

  const productsTotalUsd = sumAmounts(lineTotalsUsd);
  const productsTotalVes = sumAmounts(pendingSaleLines.map((line) => line.totalVes));
  const surchargeVes = hasSurcharge && allocatedVes ? allocatedVes[items.length] : 0;
  const totalAmountUsd = items.length > 0 ? sumAmounts([productsTotalUsd, surchargeUsd]) : 0;
  const totalAmountVes =
    items.length > 0
      ? hasValidRate
        ? convertUsdToVes(totalAmountUsd, exchangeRate)
        : sumAmounts([productsTotalVes, surchargeVes])
      : 0;

  return {
    pendingSaleLines,
    addPendingSaleLine: addItem,
    removePendingSaleLine: removeItem,
    clearPendingSaleLines: clearItems,
    productsTotalUsd,
    productsTotalVes,
    surchargeUsd,
    surchargeVes,
    totalAmountUsd,
    totalAmountVes,
  };
}
