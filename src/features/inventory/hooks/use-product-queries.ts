import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";
import { productsService } from "@/services/products-service";
import { useBusinessStore } from "@/features/business";
import type { CalendarDateRange, ProductHistoryRange, ProductStockAlertType } from "@/types";

export const productKeys = {
  all: ["products"] as const,
  business: (businessId: string | null) => [...productKeys.all, businessId] as const,
  lists: (businessId: string | null) => [...productKeys.business(businessId), "list"] as const,
  entry: (businessId: string | null) => [...productKeys.lists(businessId), "entry"] as const,
  list: (businessId: string | null, range?: CalendarDateRange, stockStatus?: ProductStockAlertType) =>
    [...productKeys.lists(businessId), { from: range?.from, to: range?.to, stockStatus }] as const,
  details: (businessId: string | null) => [...productKeys.business(businessId), "detail"] as const,
  detail: (businessId: string | null, productId: string) => [...productKeys.details(businessId), productId] as const,
  history: (businessId: string | null, productId: string, range: ProductHistoryRange | null) =>
    [...productKeys.detail(businessId, productId), "history", range] as const,
};

export const entryProductsQueryOptions = (businessId: string | null) =>
  queryOptions({
    queryKey: productKeys.entry(businessId),
    queryFn: businessId ? () => productsService.getEntryProducts(businessId) : skipToken,
    staleTime: 60_000,
  });

export const productsListQueryOptions = (
  businessId: string | null,
  range?: CalendarDateRange,
  stockStatus?: ProductStockAlertType,
) =>
  queryOptions({
    queryKey: productKeys.list(businessId, range, stockStatus),
    queryFn: businessId ? () => productsService.getAll(businessId, range, stockStatus) : skipToken,
    staleTime: 60_000,
  });

export const productDetailQueryOptions = (businessId: string | null, productId: string) =>
  queryOptions({
    queryKey: productKeys.detail(businessId, productId),
    queryFn: businessId ? () => productsService.getDetail(businessId, productId) : skipToken,
  });

export function useEntryProducts() {
  const businessId = useBusinessStore((state) => state.activeBusinessId);
  return useQuery(entryProductsQueryOptions(businessId));
}

type ProductListOptions = {
  range?: CalendarDateRange;
  stockStatus?: ProductStockAlertType;
  enabled?: boolean;
};

export function useProducts({ range, stockStatus, enabled }: ProductListOptions = {}) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({ ...productsListQueryOptions(businessId, range, stockStatus), enabled });
}

export function useProductDetail(productId: string) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery(productDetailQueryOptions(businessId, productId));
}
