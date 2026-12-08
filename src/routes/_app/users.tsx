import { useAuthStore } from "@/features/auth/store/useAuthStore";
import { managedUsersQueryOptions } from "@/features/users/hooks/useUserQueries";
import { UsersPage } from "@/features/users/page";
import { queryClient } from "@/lib/queryClient";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/users")({
  beforeLoad: () => {
    if (useAuthStore.getState().user?.role !== "admin") {
      throw redirect({ to: "/inventory" });
    }
  },
  loader: () => {
    void queryClient.prefetchQuery(managedUsersQueryOptions());
  },
  component: UsersPage,
});
