import type { CasheaOrder } from "@/types";
import { fromCents, roundCents, toCents } from "@/utils/money";
import { getCasheaReceivableUsd } from "./cashea-receivables";

export type CasheaReturnOriginalLine = {
  productId: string;
  code: string;
  description: string;
  quantity: number;
  priceUsd: number;
};

export type CasheaReturnPriceSource = "historical" | "catalog";

export type CasheaReturnDraftItem = {
  productId: string;
  code: string;
  description: string;
  quantity: number;
  unitPriceUsd: number;
  priceSource: CasheaReturnPriceSource;
};

export type CasheaReturnCashDirection = "refund_to_customer" | "collect_from_customer" | "even";
export type CasheaReturnOrderStatus = "live" | "canceled";

export type CasheaReturnDraftEvaluation = {
  itemsCreditUsd: number;
  itemsCreditVes: number | null;
  saleTotalUsd: number;
  matchesOriginalSale: boolean;
  isAlteredFromOriginalSale: boolean;
  hasOrderSaleTotalMismatch: boolean;
  useOrderTotalCredit: boolean;
  orderTotalAdjustmentUsd: number;
  orderTotalAdjustmentVes: number | null;
  creditUsd: number;
  creditVes: number | null;
  exchangeTotalUsd: number;
  exchangeTotalVes: number | null;
  receivableUsd: number;
  receivableVes: number | null;
  cashDeltaUsd: number;
  cashDeltaVes: number | null;
  cashAmountUsd: number;
  cashAmountVes: number | null;
  cashDirection: CasheaReturnCashDirection;
  cashActionLabel: "Entregar al cliente en caja" | "Cobrar al cliente en caja" | "Sin movimiento en caja";
  hasPriorReturns: boolean;
  isFullRefundOfLiveOrder: boolean;
  canProceedToConfirm: boolean;
  canSubmit: boolean;
};

type CasheaReturnOrderAmounts = Pick<
  CasheaOrder,
  "total_usd" | "paid_today_usd" | "financed_usd" | "initial_coupon_usd"
>;

type AddableProduct = {
  id: string;
  code: string;
  description: string;
  priceUsd: number;
};

export function getCasheaReturnLineTotalUsd(item: Pick<CasheaReturnDraftItem, "unitPriceUsd" | "quantity">): number {
  return fromCents(getCasheaReturnLineTotalCents(item));
}

function getCasheaReturnLineTotalCents(item: Pick<CasheaReturnDraftItem, "unitPriceUsd" | "quantity">): number {
  return toCents(item.unitPriceUsd) * item.quantity;
}

function totalCasheaReturnItemsCents(items: readonly CasheaReturnDraftItem[]): number {
  return items.reduce((sum, item) => sum + getCasheaReturnLineTotalCents(item), 0);
}

export function priceCasheaReturnItem(item: CasheaReturnDraftItem, exchangeRate: number) {
  const rateInTenThousandths = BigInt(Math.round(exchangeRate * 10_000));
  const exactPrice = BigInt(toCents(item.unitPriceUsd)) * rateInTenThousandths;
  return {
    product_id: item.productId,
    quantity: item.quantity,
    price_usd: item.unitPriceUsd,
    price_ves: fromCents(Number((exactPrice + 5_000n) / 10_000n)),
  };
}

function totalCasheaReturnItemsVes(items: readonly CasheaReturnDraftItem[], exchangeRate: number): number {
  return fromCents(
    items.reduce((sum, item) => sum + toCents(priceCasheaReturnItem(item, exchangeRate).price_ves) * item.quantity, 0),
  );
}

export function buildInitialCasheaReturnItems(
  originalLines: readonly CasheaReturnOriginalLine[],
  preserveHistoricalPrices = false,
): CasheaReturnDraftItem[] {
  const aggregated = new Map<string, CasheaReturnDraftItem>();

  for (const line of originalLines) {
    const itemKey = preserveHistoricalPrices ? `${line.productId}:${line.priceUsd}` : line.productId;
    const existing = aggregated.get(itemKey);
    if (existing) {
      existing.quantity += line.quantity;
    } else {
      aggregated.set(itemKey, {
        productId: line.productId,
        code: line.code,
        description: line.description,
        quantity: line.quantity,
        unitPriceUsd: line.priceUsd,
        priceSource: "historical",
      });
    }
  }

  return Array.from(aggregated.values());
}

export function resolveCasheaReturnItemPrice(
  product: Pick<AddableProduct, "id" | "priceUsd">,
  originalLines: readonly CasheaReturnOriginalLine[],
): { unitPriceUsd: number; priceSource: CasheaReturnPriceSource } {
  const original = originalLines.find((line) => line.productId === product.id);
  if (original) {
    return { unitPriceUsd: original.priceUsd, priceSource: "historical" };
  }
  return { unitPriceUsd: product.priceUsd, priceSource: "catalog" };
}

export function addProductToCasheaReturnItems(
  items: readonly CasheaReturnDraftItem[],
  product: AddableProduct,
  quantity: number,
  originalLines: readonly CasheaReturnOriginalLine[],
): CasheaReturnDraftItem[] {
  if (!Number.isInteger(quantity) || quantity <= 0) return [...items];

  const resolved = resolveCasheaReturnItemPrice(product, originalLines);
  const existingIndex = items.findIndex((item) => item.productId === product.id);
  if (existingIndex >= 0) {
    return items.map((item, index) =>
      index === existingIndex
        ? {
            ...item,
            quantity: item.quantity + quantity,
            unitPriceUsd: resolved.unitPriceUsd,
            priceSource: resolved.priceSource,
          }
        : item,
    );
  }

  return [
    ...items,
    {
      productId: product.id,
      code: product.code,
      description: product.description,
      quantity,
      unitPriceUsd: resolved.unitPriceUsd,
      priceSource: resolved.priceSource,
    },
  ];
}

export function updateCasheaReturnItemQuantity(
  items: readonly CasheaReturnDraftItem[],
  itemToUpdate: CasheaReturnDraftItem,
  quantity: number,
): CasheaReturnDraftItem[] {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return removeCasheaReturnItem(items, itemToUpdate);
  }

  return items.map((item) => (item === itemToUpdate ? { ...item, quantity } : item));
}

export function removeCasheaReturnItem(
  items: readonly CasheaReturnDraftItem[],
  itemToRemove: CasheaReturnDraftItem,
): CasheaReturnDraftItem[] {
  return items.filter((item) => item !== itemToRemove);
}

function aggregateQuantities(lines: readonly { productId: string; quantity: number }[]): Map<string, number> {
  const quantities = new Map<string, number>();
  for (const line of lines) {
    quantities.set(line.productId, (quantities.get(line.productId) ?? 0) + line.quantity);
  }
  return quantities;
}

function matchesOriginalSaleLines(
  originalLines: readonly CasheaReturnOriginalLine[],
  returnedItems: readonly CasheaReturnDraftItem[],
): boolean {
  if (originalLines.length === 0 || returnedItems.length === 0) return false;

  const originalQuantities = aggregateQuantities(originalLines);
  const returnedQuantities = aggregateQuantities(returnedItems);
  if (originalQuantities.size !== returnedQuantities.size) return false;

  for (const [productId, quantity] of originalQuantities) {
    if (returnedQuantities.get(productId) !== quantity) return false;
  }

  return true;
}

function coversOriginalSale(
  originalLines: readonly CasheaReturnOriginalLine[],
  returnedItems: readonly CasheaReturnDraftItem[],
): boolean {
  const returnedQuantities = aggregateQuantities(returnedItems);
  return (
    originalLines.length > 0 &&
    Array.from(aggregateQuantities(originalLines)).every(
      ([productId, quantity]) => (returnedQuantities.get(productId) ?? 0) >= quantity,
    )
  );
}

function getCashPresentation(cashDeltaSign: number): {
  cashDirection: CasheaReturnCashDirection;
  cashActionLabel: CasheaReturnDraftEvaluation["cashActionLabel"];
} {
  if (cashDeltaSign < 0) {
    return { cashDirection: "refund_to_customer", cashActionLabel: "Entregar al cliente en caja" };
  }
  if (cashDeltaSign > 0) {
    return { cashDirection: "collect_from_customer", cashActionLabel: "Cobrar al cliente en caja" };
  }
  return { cashDirection: "even", cashActionLabel: "Sin movimiento en caja" };
}

export function evaluateCasheaReturnDraft({
  order,
  originalLines,
  returnedItems,
  exchangeItems = [],
  orderStatus = "canceled",
  exchangeRate,
  note,
  priorReturnsCount = 0,
}: {
  order: CasheaReturnOrderAmounts;
  originalLines: readonly CasheaReturnOriginalLine[];
  returnedItems: readonly CasheaReturnDraftItem[];
  exchangeItems?: readonly CasheaReturnDraftItem[];
  orderStatus?: CasheaReturnOrderStatus;
  exchangeRate: number | null;
  note: string;
  priorReturnsCount?: number;
}): CasheaReturnDraftEvaluation {
  const itemsCreditCents = totalCasheaReturnItemsCents(returnedItems);
  const saleTotalCents = originalLines.reduce((sum, line) => sum + toCents(line.priceUsd) * line.quantity, 0);
  const orderTotalCents = toCents(order.total_usd);

  const matchesOriginalSale = matchesOriginalSaleLines(originalLines, returnedItems);
  const isAlteredFromOriginalSale = !matchesOriginalSale;
  const hasOrderSaleTotalMismatch = originalLines.length > 0 && orderTotalCents !== saleTotalCents;
  const isLiveOrder = orderStatus === "live";
  const useOrderTotalCredit = !isLiveOrder && matchesOriginalSale && hasOrderSaleTotalMismatch;
  const orderTotalAdjustmentCents = useOrderTotalCredit ? orderTotalCents - itemsCreditCents : 0;

  const creditCents = useOrderTotalCredit ? orderTotalCents : itemsCreditCents;
  const itemsCreditUsd = fromCents(itemsCreditCents);
  const creditUsd = fromCents(creditCents);

  const receivableUsd = getCasheaReceivableUsd(order);
  const receivableCents = toCents(receivableUsd);

  const exchangeTotalCents = totalCasheaReturnItemsCents(exchangeItems);
  const cashDeltaCents = (isLiveOrder ? exchangeTotalCents : receivableCents) - creditCents;
  const cashDeltaUsd = fromCents(cashDeltaCents);

  const hasValidRate = exchangeRate !== null && Number.isFinite(exchangeRate) && exchangeRate > 0;
  const itemsCreditVes = hasValidRate
    ? isLiveOrder
      ? totalCasheaReturnItemsVes(returnedItems, exchangeRate)
      : roundCents(itemsCreditUsd * exchangeRate)
    : null;
  const creditVes = hasValidRate && useOrderTotalCredit ? roundCents(creditUsd * exchangeRate) : itemsCreditVes;
  const orderTotalAdjustmentVes =
    useOrderTotalCredit && creditVes !== null && itemsCreditVes !== null
      ? fromCents(toCents(creditVes) - toCents(itemsCreditVes))
      : hasValidRate
        ? 0
        : null;
  const receivableVes = hasValidRate ? roundCents(receivableUsd * exchangeRate) : null;
  const exchangeTotalVes = hasValidRate ? totalCasheaReturnItemsVes(exchangeItems, exchangeRate) : null;
  const cashOffsetVes = isLiveOrder ? exchangeTotalVes : receivableVes;
  const cashDeltaVes =
    creditVes !== null && cashOffsetVes !== null ? fromCents(toCents(cashOffsetVes) - toCents(creditVes)) : null;

  const cashDeltaSign = Math.sign(cashDeltaCents) || (isLiveOrder ? Math.sign(cashDeltaVes ?? 0) : 0);
  const { cashDirection, cashActionLabel } = getCashPresentation(cashDeltaSign);

  const hasValidItems =
    returnedItems.length > 0 &&
    [...returnedItems, ...exchangeItems].every(
      (item) => Number.isInteger(item.quantity) && item.quantity > 0 && item.unitPriceUsd > 0,
    );
  const isFullRefundOfLiveOrder =
    isLiveOrder && exchangeItems.length === 0 && coversOriginalSale(originalLines, returnedItems);
  const canProceedToConfirm = hasValidItems && !isFullRefundOfLiveOrder && (isLiveOrder || note.trim().length > 0);

  return {
    itemsCreditUsd,
    itemsCreditVes,
    saleTotalUsd: fromCents(saleTotalCents),
    matchesOriginalSale,
    isAlteredFromOriginalSale,
    hasOrderSaleTotalMismatch,
    useOrderTotalCredit,
    orderTotalAdjustmentUsd: fromCents(orderTotalAdjustmentCents),
    orderTotalAdjustmentVes,
    creditUsd,
    creditVes,
    exchangeTotalUsd: fromCents(exchangeTotalCents),
    exchangeTotalVes,
    receivableUsd,
    receivableVes,
    cashDeltaUsd,
    cashDeltaVes,
    cashAmountUsd: fromCents(Math.abs(cashDeltaCents)),
    cashAmountVes: cashDeltaVes && cashDeltaSign < 0 ? -cashDeltaVes : cashDeltaVes,
    cashDirection,
    cashActionLabel,
    hasPriorReturns: priorReturnsCount > 0,
    isFullRefundOfLiveOrder,
    canProceedToConfirm,
    canSubmit: canProceedToConfirm && hasValidRate,
  };
}
