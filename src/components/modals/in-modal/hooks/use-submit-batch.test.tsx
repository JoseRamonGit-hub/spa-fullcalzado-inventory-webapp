import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { useSubmitBatch } from "./use-submit-batch";
import { useAuthStore } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import type { BatchItem, NewBatchItem, ExistingBatchItem } from "../batch-item";
import type { ReactNode } from "react";
import type { User } from "@/types";
import { productKeys } from "@/features/inventory";
import { dashboardKeys } from "@/features/dashboard";
import { movementKeys } from "@/features/movements";
import { productsService } from "@/services/products-service";

const mockUser = {
  id: "user-123",
  email: "test@test.com",
  fullname: "Test",
  role: "employee",
  is_active: true,
  created_at: null,
  updated_at: null,
  default_business_id: "business-1",
} satisfies User;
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

const receipt = { entry_id: "entry-1", user_id: mockUser.id, business_id: BUSINESS_ID, created_at: "", lines: [] };

function renderSubmitBatch(items: BatchItem[]) {
  const client = new QueryClient();
  const clearPendingBatchItems = vi.fn();
  const onSuccess = vi.fn();
  const hook = renderHook(
    (pendingBatchItems) => useSubmitBatch({ pendingBatchItems, clearPendingBatchItems, onSuccess }),
    {
      initialProps: items,
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  return { ...hook, client, clearPendingBatchItems, onSuccess };
}

describe("useSubmitBatch", () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: { ...mockUser, permissions: ["operations.use"], businessIds: [BUSINESS_ID, "other"] },
    });
    useBusinessStore.setState({ activeBusinessId: BUSINESS_ID });
  });

  it("reintenta la misma Entrada mixta y reserva una clave nueva para otra recepción idéntica", async () => {
    const confirm = vi
      .spyOn(productsService, "confirmEntry")
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(receipt);
    const { result, clearPendingBatchItems, rerender } = renderSubmitBatch([existingItem, newItem]);
    await act(async () => {
      await expect(result.current.submitPendingBatchItems()).rejects.toThrow("offline");
    });
    expect(clearPendingBatchItems).not.toHaveBeenCalled();
    await act(() => result.current.submitPendingBatchItems());
    expect(clearPendingBatchItems).toHaveBeenCalled();
    const [first, retry] = confirm.mock.calls;
    expect(first[0]).toEqual({
      businessId: BUSINESS_ID,
      requestId: expect.any(String),
      lines: [
        { product_id: "prod-1", quantity: 3 },
        { code: "SHO-01", description: "Zapatos Nike", price_usd: 120, quantity: 5 },
      ],
    });
    expect(retry).toEqual(first);
    rerender([existingItem, newItem]);
    await act(() => result.current.submitPendingBatchItems());
    expect(confirm.mock.calls[2][0].requestId).not.toBe(first[0].requestId);
  });

  it("una respuesta tardía solo invalida las consultas de origen y deja abierto el nuevo borrador", async () => {
    const confirm = vi.spyOn(productsService, "confirmEntry").mockResolvedValue(receipt);
    const { result, client, onSuccess, unmount } = renderSubmitBatch([existingItem]);
    const keys = (businessId: string) => [
      productKeys.entry(businessId),
      productKeys.list(businessId),
      productKeys.history(businessId, "prod-1", null),
      movementKeys.list(businessId),
      dashboardKeys.dailyMetrics(businessId),
    ];
    for (const key of [...keys(BUSINESS_ID), ...keys("other")]) client.setQueryData(key, []);
    await act(async () => {
      const pending = result.current.submitPendingBatchItems();
      unmount();
      useBusinessStore.setState({ activeBusinessId: "other" });
      await pending;
    });
    expect(confirm.mock.calls[0][0].businessId).toBe(BUSINESS_ID);
    for (const key of keys(BUSINESS_ID)) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    for (const key of keys("other")) expect(client.getQueryState(key)?.isInvalidated).toBe(false);
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
