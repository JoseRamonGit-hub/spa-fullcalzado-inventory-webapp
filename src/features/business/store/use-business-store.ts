import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { User } from "@/types";

type BusinessState = {
  businessIds: readonly string[];
  userId: string | null;
  activeBusinessId: string | null;
  selectedBusinessByUser: Record<string, string>;
  syncBusinessContext: (user: User, businessIds: readonly string[]) => void;
  setActiveBusiness: (businessId: string) => boolean;
  clear: () => void;
};

function resolvePreferredBusiness(user: User, businessIds: readonly string[], persistedBusinessId: string | undefined) {
  const accessibleIds = new Set(businessIds);

  if (persistedBusinessId && accessibleIds.has(persistedBusinessId)) {
    return persistedBusinessId;
  }

  if (user.default_business_id && accessibleIds.has(user.default_business_id)) {
    return user.default_business_id;
  }

  return businessIds[0] ?? null;
}

export const useBusinessStore = create<BusinessState>()(
  persist(
    (set, get) => ({
      businessIds: [],
      userId: null,
      activeBusinessId: null,
      selectedBusinessByUser: {},

      syncBusinessContext: (user, businessIds) => {
        const current = get();
        const selectedBusinessByUser = current.selectedBusinessByUser;
        const activeBusinessId = resolvePreferredBusiness(user, businessIds, selectedBusinessByUser[user.id]);
        const hasPersistedSelection = Object.prototype.hasOwnProperty.call(selectedBusinessByUser, user.id);
        const selectionChanged =
          activeBusinessId !== null ? selectedBusinessByUser[user.id] !== activeBusinessId : hasPersistedSelection;

        if (
          current.userId === user.id &&
          current.activeBusinessId === activeBusinessId &&
          current.businessIds === businessIds &&
          !selectionChanged
        ) {
          return;
        }

        const nextSelectedBusinessByUser = !selectionChanged
          ? selectedBusinessByUser
          : activeBusinessId !== null
            ? { ...selectedBusinessByUser, [user.id]: activeBusinessId }
            : Object.fromEntries(Object.entries(selectedBusinessByUser).filter(([id]) => id !== user.id));

        set({
          businessIds,
          userId: user.id,
          activeBusinessId,
          selectedBusinessByUser: nextSelectedBusinessByUser,
        });
      },

      setActiveBusiness: (businessId) => {
        const { userId, businessIds, selectedBusinessByUser } = get();
        if (!userId || !businessIds.includes(businessId)) {
          return false;
        }

        set({
          activeBusinessId: businessId,
          selectedBusinessByUser: { ...selectedBusinessByUser, [userId]: businessId },
        });
        return true;
      },

      clear: () => set({ businessIds: [], userId: null, activeBusinessId: null }),
    }),
    {
      name: "business-selection",
      version: 1,
      storage: createJSONStorage(() => window.localStorage),
      partialize: ({ selectedBusinessByUser }) => ({ selectedBusinessByUser }),
    },
  ),
);
