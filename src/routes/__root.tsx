import { createRootRoute } from "@tanstack/react-router";
import { RootLayout } from "@/components/layout/root-layout";
import { ensureSessionLoaded } from "@/features/auth/refreshAccess";

export const Route = createRootRoute({
  beforeLoad: () => ensureSessionLoaded(),
  component: RootLayout,
});
