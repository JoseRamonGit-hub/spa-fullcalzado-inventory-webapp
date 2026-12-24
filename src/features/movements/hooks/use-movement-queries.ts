import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";
import { inventoryMovementsService } from "@/services/inventory-movements-service";
import { useBusinessStore } from "@/features/business";
import type { CalendarDateRange } from "@/types";

export const movementKeys = {
  all: ["movements"] as const,
  business: (businessId: string | null) => [...movementKeys.all, businessId] as const,
  entry: (businessId: string, movementId: string) =>
    [...movementKeys.business(businessId), "entry", movementId] as const,
  lists: (businessId: string | null) => [...movementKeys.business(businessId), "list"] as const,
  list: (businessId: string | null, range?: CalendarDateRange) =>
    [...movementKeys.lists(businessId), { from: range?.from, to: range?.to }] as const,
};

export function useInventoryEntry(businessId: string, movementId: string) {
  return useQuery({
    queryKey: movementKeys.entry(businessId, movementId),
    queryFn: () => inventoryMovementsService.getEntry(businessId, movementId),
    gcTime: 0,
  });
}

export const movementsListQueryOptions = (businessId: string | null, range?: CalendarDateRange) =>
  queryOptions({
    queryKey: movementKeys.list(businessId, range),
    queryFn: businessId ? () => inventoryMovementsService.getAll(businessId, range) : skipToken,
  });

export function useMovements(range?: CalendarDateRange) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery(movementsListQueryOptions(businessId, range));
}
