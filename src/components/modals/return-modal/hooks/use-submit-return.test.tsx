import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { useSubmitReturn } from "./use-submit-return";
import { useAuthStore } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import type { PendingReturnItem, PendingExchangeItem } from "../types";
import type { ReactNode } from "react";
import type { OrdinaryExchangeReceipt, StandaloneRefundReceipt, User } from "@/types";
import { returnsService } from "@/services/returns-service";

const mockUser = {
  id: "user-123",
  email: "test@test.com",
  fullname: "Test",
  role: "admin",
  created_at: "",
} as User;
const BUSINESS_ID = "business-1";

function makeReturnItem(overrides: Partial<PendingReturnItem> = {}): PendingReturnItem {
  return {
    tempId: "ret-1",
    productId: "prod-1",
    code: "SHO-01",
    description: "Zapatos Nike",
    quantity: 1,
    priceUsd: 60,
    priceVes: 2400,
    totalUsd: 60,
    totalVes: 2400,
    ...overrides,
  };
}

function makeExchangeItem(overrides: Partial<PendingExchangeItem> = {}): PendingExchangeItem {
  return {
    tempId: "exc-1",
    productId: "prod-2",
    code: "SHO-02",
    description: "Zapatos Adidas",
    quantity: 1,
    priceUsd: 80,
    priceVes: 3200,
    totalUsd: 80,
    totalVes: 3200,
    availableStock: 5,
    ...overrides,
  };
}

function makeReceipt(): StandaloneRefundReceipt {
  return {
    return_id: "return-1",
    business_id: BUSINESS_ID,
    user_id: mockUser.id,
    type: "refund",
    credit_usd: 60,
    credit_ves: 2400,
    difference_usd: -60,
    difference_ves: -2400,
    exchange_rate: 40,
    date: "2026-12-26",
    time: "10:00:00",
    created_at: "2026-12-26T14:00:00Z",
    notes: null,
    origin_sale_id: null,
    origin_cashea_order_id: null,
    replacement_sale_id: null,
    returned_items: [
      {
        id: "ri-1",
        product_id: "prod-1",
        product_code: "SHO-01",
        product_description: "Zapatos Nike",
        quantity: 1,
        price_usd: 60,
        price_ves: 2400,
        total_usd: 60,
        total_ves: 2400,
      },
    ],
  };
}

function makeExchangeReceipt(): OrdinaryExchangeReceipt {
  return {
    ...makeReceipt(),
    return_id: "exchange-1",
    type: "exchange",
    new_purchase_usd: 80,
    new_purchase_ves: 3200,
    difference_usd: 20,
    difference_ves: 800,
    notes: "Producto defectuoso",
    exchange_items: [
      {
        id: "tx-1",
        line_number: 1,
        product_id: "prod-2",
        product_code: "SHO-02",
        product_description: "Zapatos Adidas",
        quantity: 1,
        price_usd: 80,
        price_ves: 3200,
        total_usd: 80,
        total_ves: 3200,
      },
    ],
  };
}

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe("useSubmitReturn", () => {
  const clearAll = vi.fn();
  const onSuccess = vi.fn();
  const currentExchangeRate = 40;
  const notes = "Producto defectuoso";

  let mockConfirmRefund: ReturnType<typeof vi.spyOn>;
  let mockConfirmExchange: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockConfirmRefund = vi.spyOn(returnsService, "confirmStandaloneRefund").mockResolvedValue(makeReceipt());
    mockConfirmExchange = vi.spyOn(returnsService, "confirmExchange").mockResolvedValue(makeExchangeReceipt());
    useAuthStore.setState({
      user: { ...mockUser, permissions: ["operations.use", "returns.refund"], businessIds: [BUSINESS_ID] },
    });
    useBusinessStore.setState({ activeBusinessId: BUSINESS_ID });
  });

  function renderSubmitReturn(
    returnItems: PendingReturnItem[],
    exchangeItems: PendingExchangeItem[] = [],
    returnType: "exchange" | "refund" = "refund",
    overrideNotes = notes,
  ) {
    return renderHook(
      (props: { returnItems: PendingReturnItem[]; exchangeItems: PendingExchangeItem[]; notes: string }) =>
        useSubmitReturn({
          returnItems: props.returnItems,
          exchangeItems: props.exchangeItems,
          returnType,
          currentExchangeRate,
          notes: props.notes,
          clearAll,
          onSuccess,
        }),
      {
        initialProps: { returnItems, exchangeItems, notes: overrideNotes },
        wrapper: createWrapper(),
      },
    );
  }

  it("no hace nada sin usuario autenticado o sin items de devolución", async () => {
    const { result: emptyResult } = renderSubmitReturn([]);
    await act(() => emptyResult.current.submitReturn());

    useAuthStore.setState({ user: null });
    const { result: noUserResult } = renderSubmitReturn([makeReturnItem()]);
    await act(() => noUserResult.current.submitReturn());

    expect(mockConfirmRefund).not.toHaveBeenCalled();
    expect(mockConfirmExchange).not.toHaveBeenCalled();
    expect(clearAll).not.toHaveBeenCalled();
  });

  it("confirma una devolución independiente por confirmStandaloneRefund omitiendo notes vacías", async () => {
    const { result } = renderSubmitReturn([makeReturnItem()], [], "refund", "   ");

    await act(() => result.current.submitReturn());

    expect(mockConfirmExchange).not.toHaveBeenCalled();
    expect(mockConfirmRefund).toHaveBeenCalledWith(BUSINESS_ID, {
      requestId: expect.any(String),
      returnedItems: [{ product_id: "prod-1", quantity: 1, price_usd: 60 }],
      exchangeRate: 40,
      notes: undefined,
    });
    expect(clearAll).toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalled();
  });

  it("reutiliza el mismo requestId al reintentar el mismo borrador y genera uno nuevo si cambia", async () => {
    mockConfirmRefund
      .mockRejectedValueOnce(new Error("network error"))
      .mockRejectedValueOnce(new Error("network error"))
      .mockResolvedValueOnce(makeReceipt());

    const initialItems = [makeReturnItem()];
    const { result, rerender } = renderSubmitReturn(initialItems, [], "refund", "Sin factura");

    await expect(act(() => result.current.submitReturn())).rejects.toThrow("network error");
    await expect(act(() => result.current.submitReturn())).rejects.toThrow("network error");

    const updatedItems = [makeReturnItem({ quantity: 2, totalUsd: 120, totalVes: 4800 })];
    rerender({ returnItems: updatedItems, exchangeItems: [], notes: "Sin factura" });

    await act(() => result.current.submitReturn());

    const [[, firstPayload], [, retryPayload], [, modifiedPayload]] = mockConfirmRefund.mock.calls;
    expect(retryPayload.requestId).toBe(firstPayload.requestId);
    expect(modifiedPayload.requestId).not.toBe(firstPayload.requestId);
  });

  it("confirma un cambio ordinario por confirmExchange reutilizando requestId al reintentar el mismo borrador", async () => {
    mockConfirmExchange
      .mockRejectedValueOnce(new Error("network error"))
      .mockResolvedValueOnce(makeExchangeReceipt())
      .mockResolvedValueOnce(makeExchangeReceipt());

    const returnItem = makeReturnItem();
    const exchangeItem = makeExchangeItem();
    const { result, rerender } = renderSubmitReturn([returnItem], [exchangeItem], "exchange");

    await expect(act(() => result.current.submitReturn())).rejects.toThrow("network error");
    await act(() => result.current.submitReturn());

    rerender({
      returnItems: [returnItem],
      exchangeItems: [makeExchangeItem({ quantity: 2, totalUsd: 160, totalVes: 6400 })],
      notes,
    });
    await act(() => result.current.submitReturn());

    expect(mockConfirmRefund).not.toHaveBeenCalled();
    const [[firstBusiness, firstPayload], [retryBusiness, retryPayload], [, modifiedPayload]] =
      mockConfirmExchange.mock.calls;
    expect(firstBusiness).toBe(BUSINESS_ID);
    expect(retryBusiness).toBe(BUSINESS_ID);
    expect(firstPayload).toEqual({
      requestId: expect.any(String),
      returnedItems: [{ product_id: "prod-1", quantity: 1, price_usd: 60 }],
      exchangeItems: [{ product_id: "prod-2", quantity: 1, price_usd: 80 }],
      exchangeRate: 40,
      notes: "Producto defectuoso",
    });
    expect(retryPayload.requestId).toBe(firstPayload.requestId);
    expect(modifiedPayload.requestId).not.toBe(firstPayload.requestId);
  });
});
