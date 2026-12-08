import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { User } from "@/types";

type AuthState = {
  user: User | null;
  sessionEpoch: number;
  setAuth: (user: User) => void;
  clearAuth: () => void;
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      sessionEpoch: 0,

      setAuth: (user) =>
        set((state) => ({
          user,
          sessionEpoch: state.user?.id === user.id ? state.sessionEpoch : state.sessionEpoch + 1,
        })),

      clearAuth: () =>
        set((state) => ({
          user: null,
          sessionEpoch: state.sessionEpoch + 1,
        })),
    }),
    {
      name: "auth-storage",
      partialize: ({ user }) => ({ user }),
    },
  ),
);
