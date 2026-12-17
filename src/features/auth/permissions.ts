import type { Permission, SessionUser } from "@/types";
import { useAuthStore } from "./store/use-auth-store";

export function can(user: SessionUser | null, permission: Permission): boolean {
  return user?.is_active === true && user.permissions.includes(permission);
}

export function useCan(permission: Permission) {
  return useAuthStore((state) => can(state.user, permission));
}
