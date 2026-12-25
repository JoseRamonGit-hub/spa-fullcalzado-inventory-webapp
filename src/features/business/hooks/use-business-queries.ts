import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/features/auth";
import { useBusinessStore } from "@/features/business/store/use-business-store";
import { businessesService } from "@/services/businesses-service";

export const businessKeys = {
  all: ["businesses"] as const,
  accessible: (userId: string | null) => [...businessKeys.all, "accessible", userId] as const,
};

export const accessibleBusinessesQueryOptions = (userId: string | null) =>
  queryOptions({
    queryKey: businessKeys.accessible(userId),
    queryFn: userId ? ({ signal }) => businessesService.getAccessible(signal) : skipToken,
    staleTime: 5 * 60_000,
  });

export function useBusinesses() {
  const user = useAuthStore((state) => state.user);
  return useQuery({
    ...accessibleBusinessesQueryOptions(user?.id ?? null),
    select: (businesses) => businesses.filter((business) => user?.businessIds.includes(business.id)),
  });
}

export function useActiveBusiness() {
  const activeBusinessId = useBusinessStore((state) => state.activeBusinessId);
  const { data: businesses = [] } = useBusinesses();

  return businesses.find((business) => business.id === activeBusinessId) ?? null;
}
