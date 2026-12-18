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

      expect(mockUpdateCatalog).toHaveBeenCalledWith(BUSINESS_ID, editPayload);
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

    it("toggle product active invalidates product lists and movements", async () => {
      mockToggleActive.mockResolvedValueOnce(undefined);

      const { result } = renderHook(() => useToggleProductActive(), {
        wrapper: createWrapper(),
      });

      const invalidateSpy = vi.spyOn(testQueryClient, "invalidateQueries");

      act(() => {
        result.current.mutate({ id: "prod-1", active: false });
      });

      await waitFor(() => {
        expect(result.current.isSuccess).toBe(true);
      });

      expect(mockToggleActive).toHaveBeenCalledWith(BUSINESS_ID, "prod-1", false);
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: productKeys.lists(BUSINESS_ID) });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: movementKeys.business(BUSINESS_ID) });
    });
  });
});
