import { useMutation, useQueryClient } from "@tanstack/react-query";
import { productsService } from "@/services/products-service";
import { productKeys } from "./use-product-queries";
import { movementKeys } from "@/features/movements";
import type { AdjustProductStockPayload, UpdateProductCatalogPayload } from "@/types";
import { activeBusinessMutationOptions } from "@/features/business";
import { dashboardKeys } from "@/features/dashboard";

export function useConfirmInventoryEntry() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: productsService.confirmEntry,
    onError: (_, { businessId }) => {
      queryClient.invalidateQueries({ queryKey: productKeys.entry(businessId) });
    },
    onSuccess: (_, { businessId }) => {
      queryClient.invalidateQueries({ queryKey: productKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: movementKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: dashboardKeys.business(businessId) });
    },
  });
}

export function useUpdateProductCatalog() {
  const queryClient = useQueryClient();

  return useMutation({
    ...activeBusinessMutationOptions((businessId, payload: UpdateProductCatalogPayload) =>
      productsService.updateCatalog(businessId, payload),
    ),
    onSuccess: (_, payload, { businessId }) => {
      queryClient.invalidateQueries({ queryKey: productKeys.lists(businessId) });
      queryClient.invalidateQueries({ queryKey: productKeys.detail(businessId, payload.p_product_id) });
      queryClient.invalidateQueries({ queryKey: movementKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: dashboardKeys.business(businessId) });
    },
  });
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

export function useToggleProductActive() {
  const queryClient = useQueryClient();

  return useMutation({
    ...activeBusinessMutationOptions((businessId, { id, active }: { id: string; active: boolean }) =>
      productsService.toggleActive(businessId, id, active),
    ),
    onSuccess: (_, { id }, { businessId }) => {
      queryClient.invalidateQueries({ queryKey: productKeys.lists(businessId) });
      queryClient.invalidateQueries({ queryKey: productKeys.detail(businessId, id) });
      queryClient.invalidateQueries({ queryKey: movementKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: dashboardKeys.business(businessId) });
    },
  });
}
