import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { can } from "../../permissions";
import { authService } from "@/services/auth-service";
import { useAuthStore } from "@/features/auth/store/use-auth-store";
import { useBusinessStore, accessibleBusinessesQueryOptions } from "@/features/business";
import { getSafeRedirect, saveLastLoginEmail } from "../utils/login-utils";

export function useLogin(redirectTo?: string) {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: () => useAuthStore.getState().sessionEpoch,
    mutationFn: async ({ email, password }: { email: string; password: string }) => {
      const result = await authService.login(email, password);
      if (!result.success) throw new Error(result.error);
      return result.user;
    },
    onSuccess: async (user, { email }, sessionEpoch) => {
      if (useAuthStore.getState().sessionEpoch !== sessionEpoch) return;
      queryClient.clear();
      saveLastLoginEmail(email);
      useBusinessStore.getState().clear();
      useAuthStore.getState().setAuth(user);
      if (can(user, "operations.use")) void queryClient.prefetchQuery(accessibleBusinessesQueryOptions(user.id));

      const safeRedirect = getSafeRedirect(redirectTo);
      if (safeRedirect) {
        await router.navigate({ href: safeRedirect });
      } else {
        await router.navigate({ to: "/dashboard" });
      }
    },
  });
}
