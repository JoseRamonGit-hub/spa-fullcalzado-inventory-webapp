import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useBusinessStore } from "@/features/business";
import { dashboardKeys } from "@/features/dashboard";
import { movementKeys } from "@/features/movements";
import { returnKeys } from "@/features/returns";
import { transactionKeys } from "@/features/transactions";
import { productsService } from "@/services/products-service";
import type { Product } from "@/types";
import { productKeys } from "../hooks/use-product-queries";
import { ToggleStatusModal } from "./toggle-status-modal";

vi.mock("sonner", () => vi.importActual("sonner"));

const BUSINESS_ID = "business-1";

const inactiveProduct: Product = {
  id: "prod-1",
  business_id: BUSINESS_ID,
  active: false,
  code: "FC-101",
  description: "Bota clásica de cuero",
  stock: 2,
  price_usd: 25,
  created_at: null,
  updated_at: null,
};

describe("ToggleStatusModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useBusinessStore.setState({
      userId: "user-1",
      activeBusinessId: BUSINESS_ID,
      selectedBusinessByUser: {},
    });
  });

  it("reactivates an inactive product and refreshes only the originating store when switching during confirmation", async () => {
    const toggleActive = vi.spyOn(productsService, "toggleActive").mockResolvedValueOnce(undefined);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const close = vi.fn();

    const storeKeys = (businessId: string) => [
      productKeys.list(businessId),
      productKeys.entry(businessId),
      productKeys.history(businessId, inactiveProduct.id, { showAll: true }),
      movementKeys.business(businessId),
      dashboardKeys.productStockAlerts(businessId, "low_stock"),
      transactionKeys.business(businessId),
      returnKeys.business(businessId),
    ];
    for (const key of [...storeKeys(BUSINESS_ID), ...storeKeys("business-2")]) {
      queryClient.setQueryData(key, []);
    }

    render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <ToggleStatusModal open onOpenChange={close} product={inactiveProduct} />
        </TooltipProvider>
      </QueryClientProvider>,
    );

    const dialog = screen.getByRole("alertdialog", { name: "Confirmar reactivación" });
    expect(dialog).toHaveTextContent("FC-101");
    expect(dialog).toHaveTextContent("Bota clásica de cuero");

    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Reactivar producto" }));
      useBusinessStore.setState({ activeBusinessId: "business-2" });
    });

    await waitFor(() => expect(close).toHaveBeenCalledWith(false));
    expect(await screen.findByText("Producto reactivado")).toBeInTheDocument();
    expect(toggleActive).toHaveBeenCalledTimes(1);
    expect(toggleActive.mock.lastCall?.[0]).toEqual({
      p_business_id: BUSINESS_ID,
      p_product_id: inactiveProduct.id,
      p_active: true,
    });

    for (const key of storeKeys(BUSINESS_ID)) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
    for (const key of storeKeys("business-2")) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
    }
  });
});
