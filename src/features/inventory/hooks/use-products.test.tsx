import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { productKeys } from "./use-product-queries";
import { useAdjustProductStock, useToggleProductActive, useUpdateProductCatalog } from "./use-product-mutations";
import { productsService } from "@/services/products-service";
import type { AdjustProductStockPayload, UpdateProductCatalogPayload } from "@/types";
import type { ReactNode } from "react";
import { useBusinessStore } from "@/features/business";
import { movementKeys } from "@/features/movements";
import { dashboardKeys } from "@/features/dashboard";

const BUSINESS_ID = "business-1";

let testQueryClient: QueryClient;

function createWrapper() {
  testQueryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={testQueryClient}>{children}</QueryClientProvider>;
  };
}

describe("useProducts", () => {
  let mockUpdateCatalog: ReturnType<typeof vi.spyOn>;
  let mockAdjustStock: ReturnType<typeof vi.spyOn>;
  let mockToggleActive: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdateCatalog = vi.spyOn(productsService, "updateCatalog").mockResolvedValue(undefined);
    mockAdjustStock = vi.spyOn(productsService, "adjustStock").mockResolvedValue(undefined);
    mockToggleActive = vi.spyOn(productsService, "toggleActive").mockResolvedValue(undefined);
    useBusinessStore.setState({
      userId: "user-1",
      activeBusinessId: BUSINESS_ID,
      selectedBusinessByUser: {},
    });
  });

  describe("Mutations", () => {
    it("update product catalog invalidates lists, detail, and movements", async () => {
      mockUpdateCatalog.mockResolvedValueOnce(undefined);

      const { result } = renderHook(() => useUpdateProductCatalog(), {
        wrapper: createWrapper(),
      });

      const invalidateSpy = vi.spyOn(testQueryClient, "invalidateQueries");

      const editPayload: UpdateProductCatalogPayload = {
        p_business_id: BUSINESS_ID,
        p_product_id: "prod-1",
        p_code: "SHO-01",
        p_description: "Zapatos Nike",
        p_price_usd: 150,
      };

      act(() => {
        result.current.mutate(editPayload);
      });

      await waitFor(() => {
        expect(result.current.isSuccess).toBe(true);
      });

      expect(mockUpdateCatalog.mock.lastCall?.[0]).toEqual(editPayload);
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: productKeys.lists(BUSINESS_ID) });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: productKeys.detail(BUSINESS_ID, "prod-1") });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: movementKeys.business(BUSINESS_ID) });
    });

    it("adjusts stock with an expected value and refreshes the audited product state", async () => {
      mockAdjustStock.mockResolvedValueOnce(undefined);

      const { result } = renderHook(() => useAdjustProductStock(), {
        wrapper: createWrapper(),
      });
      const invalidateSpy = vi.spyOn(testQueryClient, "invalidateQueries");
      const adjustment: AdjustProductStockPayload = {
        p_product_id: "prod-1",
        p_expected_stock: 10,
        p_new_stock: 8,
        p_reason: "Corrección por conteo físico",
      };

      act(() => result.current.mutate(adjustment));

      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      expect(mockAdjustStock).toHaveBeenCalledWith(BUSINESS_ID, adjustment);
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: productKeys.lists(BUSINESS_ID) });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: productKeys.detail(BUSINESS_ID, "prod-1") });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: movementKeys.business(BUSINESS_ID) });
    });

    it("reactivates and refreshes only the originating store when switching during confirmation", async () => {
      const { result } = renderHook(() => useToggleProductActive(), {
        wrapper: createWrapper(),
      });
      const keys = (business: string) => [
        productKeys.list(business),
        productKeys.entry(business),
        productKeys.history(business, "prod-1", { showAll: true }),
        movementKeys.business(business),
        dashboardKeys.productStockAlerts(business, "low_stock"),
      ];
      for (const key of [...keys(BUSINESS_ID), ...keys("business-2")]) testQueryClient.setQueryData(key, []);

      act(() => {
        result.current.mutate({ p_business_id: BUSINESS_ID, p_product_id: "prod-1", p_active: true });
        useBusinessStore.setState({ activeBusinessId: "business-2" });
      });

      await waitFor(() => {
        expect(result.current.isSuccess).toBe(true);
      });

      expect(mockToggleActive.mock.lastCall?.[0]).toEqual({
        p_business_id: BUSINESS_ID,
        p_product_id: "prod-1",
        p_active: true,
      });
      for (const key of keys(BUSINESS_ID)) expect(testQueryClient.getQueryState(key)?.isInvalidated).toBe(true);
      for (const key of keys("business-2")) expect(testQueryClient.getQueryState(key)?.isInvalidated).toBe(false);
    });
  });
});
