import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";
import { returnsService, type ReturnsFilter } from "@/services/returns-service";
import { useBusinessStore } from "@/features/business";
import type { ReturnDeliveryOrigin } from "@/types";

type ReturnQueryOptions = {
  enabled?: boolean;
};

export const returnKeys = {
  all: ["returns"] as const,
  business: (businessId: string | null) => [...returnKeys.all, businessId] as const,
  lists: (businessId: string | null) => [...returnKeys.business(businessId), "list"] as const,
  list: (businessId: string | null, filter: ReturnsFilter) => [...returnKeys.lists(businessId), filter] as const,
  deliveries: (businessId: string | null, origin: ReturnDeliveryOrigin | null) =>
    [...returnKeys.business(businessId), "deliveries", origin] as const,
};

export const returnsListQueryOptions = (businessId: string | null, filter: ReturnsFilter = {}) =>
  queryOptions({
    queryKey: returnKeys.list(businessId, filter),
    queryFn: businessId ? () => returnsService.getAll(businessId, filter) : skipToken,
  });

const returnableDeliveriesQueryOptions = (businessId: string | null, origin: ReturnDeliveryOrigin | null) =>
  queryOptions({
    queryKey: returnKeys.deliveries(businessId, origin),
    queryFn:
      businessId && origin
        ? ({ signal }) => returnsService.getReturnableDeliveries(businessId, origin, signal)
        : skipToken,
  });

export function useReturns(filter: ReturnsFilter = {}, options?: ReturnQueryOptions) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    ...returnsListQueryOptions(businessId, filter),
    enabled: options?.enabled,
  });
}

export function useReturnableDeliveries(origin: ReturnDeliveryOrigin | null, options?: ReturnQueryOptions) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    ...returnableDeliveriesQueryOptions(businessId, origin),
    enabled: (options?.enabled ?? true) && Boolean(origin),
  });
}
