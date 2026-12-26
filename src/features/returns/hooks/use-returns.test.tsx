import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cashCloseKeys } from "@/features/cash-closes";
import { casheaKeys } from "@/features/cashea";
import { dashboardKeys } from "@/features/dashboard";
import { productKeys } from "@/features/inventory";
import { movementKeys } from "@/features/movements";
import { transactionKeys } from "@/features/transactions";
import { useBusinessStore } from "@/features/business";
import { returnsService } from "@/services/returns-service";
import type { StandaloneRefundReceipt } from "@/types";
import { returnKeys } from "./use-return-queries";
import { useConfirmStandaloneRefund, useCreateReturn } from "./use-return-mutations";

const BUSINESS_A = "business-1";
const BUSINESS_B = "business-2";

let testQueryClient: QueryClient;

beforeEach(() => {
  testQueryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  vi.clearAllMocks();
  useBusinessStore.setState({
    userId: "user-1",
    activeBusinessId: BUSINESS_A,
    selectedBusinessByUser: {},
  });
});

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={testQueryClient}>{children}</QueryClientProvider>
);

function seedBusinessQueries(businessId: string) {
  const keys = [
    productKeys.list(businessId),
    productKeys.history(businessId, "product-1", null),
    movementKeys.business(businessId),
    transactionKeys.business(businessId),
    returnKeys.business(businessId),
    casheaKeys.business(businessId),
    cashCloseKeys.summary(businessId),
    cashCloseKeys.unclosed(businessId),
    dashboardKeys.business(businessId),
  ];
  for (const key of keys) testQueryClient.setQueryData(key, []);
  return keys;
}

describe("useCreateReturn", () => {
  it("invalida el resumen y días pendientes del Cierre de Caja después de un Cambio", async () => {
    const processReturnSpy = vi.spyOn(returnsService, "processReturn").mockResolvedValueOnce(undefined);
    const invalidateSpy = vi.spyOn(testQueryClient, "invalidateQueries");
    const { result } = renderHook(() => useCreateReturn(), { wrapper });
    const payload = {
      p_type: "exchange" as const,
      p_returned_items: [{ product_id: "product-1", quantity: 1, price_usd: 20, price_ves: 1800 }],
      p_new_items: [{ product_id: "product-2", quantity: 1, price_usd: 30, price_ves: 2700 }],
      p_exchange_rate: 90,
    };

    result.current.mutate(payload);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(processReturnSpy).toHaveBeenCalledWith(BUSINESS_A, payload);
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: cashCloseKeys.summaries(BUSINESS_A) });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: cashCloseKeys.unclosed(BUSINESS_A) });
  });
});

describe("useConfirmStandaloneRefund", () => {
  it("invalida Inventario, Historial, Movimientos, Ventas, Devoluciones, Cashea, Caja y Dashboard solo del negocio de origen", async () => {
    const originKeys = seedBusinessQueries(BUSINESS_A);
    const otherBusinessKeys = seedBusinessQueries(BUSINESS_B);
    const savedCashClosesKey = cashCloseKeys.lists(BUSINESS_A);
    testQueryClient.setQueryData(savedCashClosesKey, []);

    let resolveRefund!: (value: StandaloneRefundReceipt) => void;
    const confirmSpy = vi.spyOn(returnsService, "confirmStandaloneRefund").mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRefund = resolve;
        }),
    );

    const { result } = renderHook(() => useConfirmStandaloneRefund(), { wrapper });
    const payload = {
      requestId: "req-1",
      returnedItems: [{ product_id: "product-1", quantity: 1, price_usd: 16.4 }],
      exchangeRate: 91.2345,
      notes: "Sin factura",
    };

    act(() => {
      result.current.mutate(payload);
    });

    await waitFor(() => expect(confirmSpy).toHaveBeenCalledTimes(1));

    // Simular cambio de negocio mientras la confirmación sigue en vuelo.
    act(() => {
      useBusinessStore.setState({ activeBusinessId: BUSINESS_B });
    });

    act(() => {
      resolveRefund({
        return_id: "ret-1",
        business_id: BUSINESS_A,
        user_id: "user-1",
        type: "refund",
        credit_usd: 16.4,
        credit_ves: 1496.25,
        difference_usd: -16.4,
        difference_ves: -1496.25,
        exchange_rate: 91.2345,
        date: "2026-12-26",
        time: "10:00:00",
        created_at: "2026-12-26T14:00:00Z",
        notes: "Sin factura",
        origin_sale_id: null,
        origin_cashea_order_id: null,
        replacement_sale_id: null,
        returned_items: [],
      });
    });

    await waitFor(() => expect(testQueryClient.getQueryState(originKeys[0])?.isInvalidated).toBe(true));

    expect(confirmSpy).toHaveBeenCalledWith(BUSINESS_A, payload);
    for (const key of originKeys) {
      expect(testQueryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
    expect(testQueryClient.getQueryState(savedCashClosesKey)?.isInvalidated).toBe(false);
    for (const key of otherBusinessKeys) {
      expect(testQueryClient.getQueryState(key)?.isInvalidated).toBe(false);
    }
  });
});
