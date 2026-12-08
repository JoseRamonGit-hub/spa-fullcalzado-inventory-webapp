import { createFileRoute } from "@tanstack/react-router";
import { ProductDetailPage } from "@/features/product-detail/page";
import { productDetailQueryOptions } from "@/features/inventory/hooks/useProductQueries";
import { productHistoryQueryOptions } from "@/features/product-detail/hooks/useProductHistory";
import { getProductHistoryRange } from "@/features/product-detail/product-history-filter";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { queryClient } from "@/lib/queryClient";

export const Route = createFileRoute("/_app/inventory_/$productId")({
  loader: ({ params: { productId } }) => {
    const businessId = useBusinessStore.getState().activeBusinessId;
    if (!businessId) return;

    const defaultHistoryRange = getProductHistoryRange("last-30-days");
    void queryClient.prefetchQuery(productDetailQueryOptions(businessId, productId));
    void queryClient.prefetchQuery(productHistoryQueryOptions(businessId, productId, defaultHistoryRange));
  },
  component: ProductDetailPage,
});
