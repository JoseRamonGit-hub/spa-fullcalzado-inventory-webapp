import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { useSubmitBatch } from "./use-submit-batch";
import { useAuthStore } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import type { BatchItem, NewBatchItem, ExistingBatchItem } from "../types";
import type { ReactNode } from "react";
import type { User } from "@/types";
import { inventoryMovementsService } from "@/services/inventory-movements-service";
import { productsService } from "@/services/products-service";

const mockUser = {
  id: "user-123",
  email: "test@test.com",
  fullname: "Test",
  role: "admin",
  created_at: "",
} as User;
const BUSINESS_ID = "business-1";

const newItem: NewBatchItem = {
  kind: "new",
  tempId: "temp-1",
  code: "SHO-01",
  description: "Zapatos Nike",
  priceUsd: 120,
  initialStock: 5,
};

const existingItem: ExistingBatchItem = {
  kind: "existing",
  tempId: "temp-2",
  productId: "prod-1",
  code: "SHO-02",
  description: "Zapatos Adidas",
  addedQuantity: 3,
  currentStock: 10,
  currentPriceUsd: 100,
};

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe("useSubmitBatch", () => {
  const clearPendingBatchItems = vi.fn();
  const onSuccess = vi.fn();

  let mockCreateManyProducts: ReturnType<typeof vi.spyOn>;
  let mockCreateManyMovements: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateManyProducts = vi.spyOn(productsService, "createMany").mockResolvedValue([]);
    mockCreateManyMovements = vi.spyOn(inventoryMovementsService, "createMany").mockResolvedValue([]);
    useAuthStore.setState({ user: { ...mockUser, permissions: ["operations.use"], businessIds: [BUSINESS_ID] } });
    useBusinessStore.setState({ activeBusinessId: BUSINESS_ID });
  });

  function renderSubmitBatch(pendingBatchItems: BatchItem[]) {
    return renderHook(() => useSubmitBatch({ pendingBatchItems, clearPendingBatchItems, onSuccess }), {
      wrapper: createWrapper(),
    });
  }

  it("no hace nada si no hay items pendientes", async () => {
    const { result } = renderSubmitBatch([]);

    await act(() => result.current.submitPendingBatchItems());

    expect(mockCreateManyProducts).not.toHaveBeenCalled();
    expect(mockCreateManyMovements).not.toHaveBeenCalled();
    expect(clearPendingBatchItems).not.toHaveBeenCalled();
  });

  it("separa productos nuevos y movimientos existentes respetando el precio editado o actual", async () => {
    const itemWithPrice: ExistingBatchItem = {
      ...existingItem,
      tempId: "temp-3",
      productId: "prod-2",
      priceUsd: 150,
      originalPriceUsd: 100,
    };
    mockCreateManyProducts.mockResolvedValue([]);
    mockCreateManyMovements.mockResolvedValue([]);
    const { result } = renderSubmitBatch([newItem, existingItem, itemWithPrice]);

    await act(() => result.current.submitPendingBatchItems());

    expect(mockCreateManyProducts).toHaveBeenCalledWith(BUSINESS_ID, [
      { code: "SHO-01", description: "Zapatos Nike", price_usd: 120, stock: 5 },
    ]);
    expect(mockCreateManyMovements).toHaveBeenCalledWith(BUSINESS_ID, [
      {
        product_id: "prod-1",
        quantity: 3,
        type: "entry",
        user_id: "user-123",
        stock_before: 10,
        price_usd: 100,
      },
      {
        product_id: "prod-2",
        quantity: 3,
        type: "entry",
        user_id: "user-123",
        stock_before: 10,
        price_usd: 150,
      },
    ]);
    expect(clearPendingBatchItems).toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalled();
  });
});
