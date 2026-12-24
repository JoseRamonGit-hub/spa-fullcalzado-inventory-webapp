import type { EntryCatalogEdit } from "@/types";

export type NewBatchItem = {
  kind: "new";
  tempId: string;
  code: string;
  description: string;
  priceUsd: number;
  initialStock: number;
};

export type ExistingBatchItem = {
  kind: "existing";
  tempId: string;
  productId: string;
  code: string;
  description: string;
  addedQuantity: number;
  currentStock: number;
  currentPriceUsd: number;
  catalogEdit?: EntryCatalogEdit;
};

export type BatchItem = NewBatchItem | ExistingBatchItem;
