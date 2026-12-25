import { useState } from "react";
import { toast } from "sonner";
import { useBusinesses } from "@/features/business/hooks/use-business-queries";
import { useBusinessStore } from "@/features/business/store/use-business-store";
import { useBusinessTransitionStore } from "@/features/business/store/use-business-transition-store";
import { useModalStore } from "@/components/modals/store/use-modal-store";

export function useBusinessSwitcher() {
  const [open, setOpen] = useState(false);
  const activeBusinessId = useBusinessStore((state) => state.activeBusinessId);
  const isTransitioning = useBusinessTransitionStore((state) => state.targetBusinessId !== null);
  const businessesQuery = useBusinesses();
  const businesses = businessesQuery.data ?? [];
  const activeBusiness = businesses.find((business) => business.id === activeBusinessId) ?? null;
  const canSwitch = businesses.length > 1;

  const selectBusiness = (businessId: string) => {
    if (businessId === activeBusinessId) {
      setOpen(false);
      return false;
    }

    if (isTransitioning) return false;

    const selectedBusiness = businesses.find((business) => business.id === businessId);
    if (!selectedBusiness) {
      toast.error("No tienes acceso al negocio seleccionado.");
      return false;
    }

    useModalStore.setState(useModalStore.getInitialState());

    const transitionStore = useBusinessTransitionStore.getState();
    transitionStore.startTransition(selectedBusiness.id, selectedBusiness.name);

    if (!useBusinessStore.getState().setActiveBusiness(selectedBusiness.id)) {
      transitionStore.finishTransition();
      toast.error("No tienes acceso al negocio seleccionado.");
      return false;
    }

    setOpen(false);
    return true;
  };

  return {
    activeBusiness,
    activeBusinessId,
    businesses,
    canSwitch,
    isPending: businessesQuery.isPending,
    isTransitioning,
    open,
    setOpen,
    selectBusiness,
  };
}
