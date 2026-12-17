import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";
import { useBusinessStore } from "@/features/business";
import { productKeys } from "@/features/inventory";
import { inventoryMovementsService } from "@/services/inventory-movements-service";
import type { ProductHistoryRange } from "@/types";

export const productHistoryQueryOptions = (
  businessId: string | null,
  productId: string,
  range: ProductHistoryRange | null,
) =>
  queryOptions({
    queryKey: productKeys.history(businessId, productId, range),
    queryFn:
      businessId && range ? () => inventoryMovementsService.getProductHistory(businessId, productId, range) : skipToken,
  });

export function useProductHistory(productId: string, range: ProductHistoryRange | null) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery(productHistoryQueryOptions(businessId, productId, range));
}
