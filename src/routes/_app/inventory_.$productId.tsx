import { createFileRoute } from "@tanstack/react-router";
import { ProductDetailPage } from "@/features/product-detail/page";
import { productDetailQueryOptions } from "@/features/inventory";
import { productHistoryQueryOptions, getProductHistoryRange } from "@/features/product-detail";
import { useBusinessStore } from "@/features/business";
import { queryClient } from "@/lib/query-client";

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
