import { create } from "zustand";
import type { ReturnDeliveryOrigin } from "@/types";

type OperationalModalState = {
  isInModalOpen: boolean;
  isOutModalOpen: boolean;
  isReturnModalOpen: boolean;
  returnModalOrigin: ReturnDeliveryOrigin | null;
  setInModalOpen: (open: boolean) => void;
  setOutModalOpen: (open: boolean) => void;
  setReturnModalOpen: (open: boolean) => void;
  openReturnModalWithOrigin: (origin: ReturnDeliveryOrigin) => void;
};

export const useModalStore = create<OperationalModalState>()((set) => ({
  isInModalOpen: false,
  isOutModalOpen: false,
  isReturnModalOpen: false,
  returnModalOrigin: null,
  setInModalOpen: (open) =>
    set({
      isInModalOpen: open,
      ...(open && { isOutModalOpen: false, isReturnModalOpen: false, returnModalOrigin: null }),
    }),
  setOutModalOpen: (open) =>
    set({
      isOutModalOpen: open,
      ...(open && { isInModalOpen: false, isReturnModalOpen: false, returnModalOrigin: null }),
    }),
  setReturnModalOpen: (open) =>
    set({
      isReturnModalOpen: open,
      returnModalOrigin: null,
      ...(open && { isInModalOpen: false, isOutModalOpen: false }),
    }),
  openReturnModalWithOrigin: (origin) =>
    set({
      isReturnModalOpen: true,
      returnModalOrigin: origin,
      isInModalOpen: false,
      isOutModalOpen: false,
    }),
}));
