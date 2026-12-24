import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { productsService } from "@/services/products-service";
import { productKeys } from "./use-product-queries";
import { movementKeys } from "@/features/movements";
import type { AdjustProductStockPayload } from "@/types";
import { transactionKeys } from "@/features/transactions";
import { returnKeys } from "@/features/returns";
import { activeBusinessMutationOptions } from "@/features/business";
import { dashboardKeys } from "@/features/dashboard";

function invalidateCatalogReferences(queryClient: QueryClient, businessId: string) {
  queryClient.invalidateQueries({ queryKey: transactionKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: returnKeys.business(businessId) });
}

export function useConfirmInventoryEntry() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: productsService.confirmEntry,
    onError: (_, { businessId }) => {
      queryClient.invalidateQueries({ queryKey: productKeys.entry(businessId) });
    },
    onSuccess: (_, { businessId, lines }) => {
      queryClient.invalidateQueries({ queryKey: productKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: movementKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: dashboardKeys.business(businessId) });
      if (lines.some((line) => "catalog_edit" in line && line.catalog_edit)) {
        invalidateCatalogReferences(queryClient, businessId);
      }
    },
  });
}

function useCatalogMutation<Payload extends { p_business_id: string; p_product_id: string }>(
  mutationFn: (payload: Payload) => Promise<void>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: (_, { p_business_id: businessId, p_product_id: productId }) => {
      queryClient.invalidateQueries({ queryKey: productKeys.lists(businessId) });
      queryClient.invalidateQueries({ queryKey: productKeys.detail(businessId, productId) });
      queryClient.invalidateQueries({ queryKey: movementKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: dashboardKeys.business(businessId) });
      invalidateCatalogReferences(queryClient, businessId);
    },
  });
}

export function useUpdateProductCatalog() {
  return useCatalogMutation(productsService.updateCatalog);
}

export function useToggleProductActive() {
  return useCatalogMutation(productsService.toggleActive);
}

export function useAdjustProductStock() {
  const queryClient = useQueryClient();

  return useMutation({
    ...activeBusinessMutationOptions((businessId, payload: AdjustProductStockPayload) =>
      productsService.adjustStock(businessId, payload),
    ),
    onSuccess: (_, payload, { businessId }) => {
      queryClient.invalidateQueries({ queryKey: productKeys.lists(businessId) });
      queryClient.invalidateQueries({ queryKey: productKeys.detail(businessId, payload.p_product_id) });
      queryClient.invalidateQueries({ queryKey: movementKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: dashboardKeys.business(businessId) });
    },
    onError: (_, payload, context) => {
      if (!context) return;
      const { businessId } = context;
      queryClient.invalidateQueries({ queryKey: productKeys.lists(businessId) });
      queryClient.invalidateQueries({ queryKey: productKeys.detail(businessId, payload.p_product_id) });
    },
  });
}
