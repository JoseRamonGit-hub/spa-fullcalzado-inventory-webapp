import type { DeliveryKind } from "@/types";

export type PendingReturnItem = {
  tempId: string;
  productId: string;
  code: string;
  description: string;
  quantity: number;
  priceUsd: number;
  priceVes: number;
  totalUsd: number;
  totalVes: number;
  originTransactionId?: string;
  originDeliveryKind?: DeliveryKind;
};

export type PendingExchangeItem = {
  tempId: string;
  productId: string;
  code: string;
  description: string;
  quantity: number;
  priceUsd: number;
  priceVes: number;
  totalUsd: number;
  totalVes: number;
  availableStock: number;
};

export type ReturnSummary = {
  returnType: "exchange" | "refund";
  creditUsd: number;
  creditVes: number;
  newPurchaseUsd: number;
  newPurchaseVes: number;
  differenceUsd: number;
  differenceVes: number;
};
