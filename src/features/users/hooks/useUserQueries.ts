import { queryOptions, useQuery } from "@tanstack/react-query";
import { usersService } from "@/services/usersService";

export const userKeys = {
  all: ["users"] as const,
  managed: () => [...userKeys.all, "managed"] as const,
};

export const managedUsersQueryOptions = () =>
  queryOptions({
    queryKey: userKeys.managed(),
    queryFn: usersService.getManagedUsers,
    staleTime: 60_000,
  });

export function useManagedUsers() {
  return useQuery(managedUsersQueryOptions());
}
