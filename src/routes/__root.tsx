import { createRootRoute } from "@tanstack/react-router";
import { RootLayout } from "@/components/layout/root-layout";
import { authService } from "@/services/authService";
import { useAuthStore } from "@/features/auth/store/useAuthStore";

let bootstrap: Promise<void> | undefined;

async function loadSession() {
  const { sessionEpoch } = useAuthStore.getState();
  const user = await authService.getAuthenticatedProfile().catch(() => null);
  const current = useAuthStore.getState();
  if (current.sessionEpoch !== sessionEpoch) return;
  if (user) current.setAuth(user);
  else current.clearAuth();
}

export const Route = createRootRoute({
  beforeLoad: () => (bootstrap ??= loadSession()),
  component: RootLayout,
});
