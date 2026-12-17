import { useMutation } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { clearSession } from "@/features/auth/refresh-access";
import { authService } from "@/services/auth-service";

export function useLogout() {
  const router = useRouter();

  return useMutation({
    networkMode: "always",
    mutationFn: authService.logout,
    onMutate: () => {
      clearSession();
      void router.navigate({ to: "/login", replace: true });
    },
  });
}
