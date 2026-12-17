import { create } from "zustand";
import type { SessionUser } from "@/types";

const LEGACY_AUTH_STORAGE_KEY = "auth-storage";

function purgeLegacyAuthStorage() {
  try {
    window.localStorage.removeItem(LEGACY_AUTH_STORAGE_KEY);
  } catch {
    return;
  }
}

purgeLegacyAuthStorage();

type AuthState = {
  user: SessionUser | null;
  sessionEpoch: number;
  setAuth: (user: SessionUser) => void;
  clearAuth: () => void;
};

function sameValues(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((value) => b.includes(value));
}

function sameAccess(previous: SessionUser | null, next: SessionUser) {
  return (
    previous?.id === next.id &&
    previous.role === next.role &&
    sameValues(previous.permissions, next.permissions) &&
    sameValues(previous.businessIds, next.businessIds)
  );
}

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  sessionEpoch: 0,
  setAuth: (user) =>
    set((state) => ({
      user,
      sessionEpoch: sameAccess(state.user, user) ? state.sessionEpoch : state.sessionEpoch + 1,
    })),
  clearAuth: () => set((state) => ({ user: null, sessionEpoch: state.sessionEpoch + 1 })),
}));
