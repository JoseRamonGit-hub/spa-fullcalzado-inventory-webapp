import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { productKeys } from "./use-product-queries";
import { useAdjustProductStock, useUpdateProductCatalog } from "./use-product-mutations";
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

  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdateCatalog = vi.spyOn(productsService, "updateCatalog").mockResolvedValue(undefined);
    mockAdjustStock = vi.spyOn(productsService, "adjustStock").mockResolvedValue({
      business_id: BUSINESS_ID,
      product_id: "prod-1",
      movement_id: "movement-1",
      user_id: "user-1",
      created_at: "2026-12-24T12:00:00Z",
      stock_before: 10,
      stock_after: 8,
      quantity: -2,
      reason: "Corrección por conteo físico",
    });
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

    it("refreshes stock, history, movements and alerts only for the business that confirmed", async () => {
      const { result } = renderHook(() => useAdjustProductStock(), {
        wrapper: createWrapper(),
      });
      const affectedKeys = (id: string) => [
        productKeys.list(id),
        productKeys.detail(id, "prod-1"),
        productKeys.history(id, "prod-1", { showAll: true }),
        movementKeys.list(id),
        dashboardKeys.productStockAlerts(id, "low_stock"),
        dashboardKeys.productStockAlerts(id, "stagnant"),
      ];
      for (const key of [...affectedKeys(BUSINESS_ID), ...affectedKeys("business-2")]) {
        testQueryClient.setQueryData(key, []);
      }
      const adjustment: AdjustProductStockPayload = {
        p_business_id: BUSINESS_ID,
        p_request_id: "request-1",
        p_product_id: "prod-1",
        p_expected_stock: 10,
        p_new_stock: 8,
        p_reason: "Corrección por conteo físico",
      };

      act(() => {
        result.current.mutate(adjustment);
        useBusinessStore.setState({ activeBusinessId: "business-2" });
      });

      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      expect(mockAdjustStock.mock.lastCall?.[0]).toEqual(adjustment);
      for (const key of affectedKeys(BUSINESS_ID)) expect(testQueryClient.getQueryState(key)?.isInvalidated).toBe(true);
      for (const key of affectedKeys("business-2"))
        expect(testQueryClient.getQueryState(key)?.isInvalidated).toBe(false);
    });
  });
});
