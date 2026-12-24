import type { EntryCatalogEdit, EntryProduct } from "@/types";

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

export function getBatchDisplayItems(items: BatchItem[], products: EntryProduct[] = []): BatchItem[] {
  const byId = new Map(products.map((product) => [product.id, product]));
  return items.map((item) => {
    if (item.kind === "new") return item;
    const product = byId.get(item.productId);
    return {
      ...item,
      code: product?.code ?? item.code,
      description: item.catalogEdit?.description ?? product?.description ?? item.description,
      currentPriceUsd: product?.price_usd ?? item.currentPriceUsd,
      currentStock: product?.stock ?? item.currentStock,
    };
  });
}
