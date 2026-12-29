import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useBusinessStore } from "@/features/business";
import { casheaService } from "@/services/cashea-service";
import { returnsService } from "@/services/returns-service";
import { useAdjustCasheaOrder, useProcessLiveCasheaReturn, useVoidCasheaOrder } from "./use-cashea-mutations";

afterEach(() => {
  vi.restoreAllMocks();
});

it("invalida las consultas del negocio activo después de registrar una devolución con Cashea vigente", async () => {
  const processReturnSpy = vi.spyOn(returnsService, "processReturn").mockResolvedValue(undefined);
  const businessId = "business-1";
  const previousBusinessId = useBusinessStore.getState().activeBusinessId;
  useBusinessStore.setState({ activeBusinessId: businessId });
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result, unmount } = renderHook(useProcessLiveCasheaReturn, { wrapper });
  const payload = {
    p_type: "refund" as const,
    p_origin_sale_id: "sale-1",
    p_pending_cashea_order_id: "order-1",
    p_returned_items: [{ product_id: "product-1", quantity: 1, price_usd: 25, price_ves: 2500 }],
    p_exchange_rate: 100,
  };

  try {
    await act(async () => {
      await result.current.mutateAsync(payload);
    });

    expect(processReturnSpy).toHaveBeenCalledExactlyOnceWith(businessId, payload);
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual(
      expect.arrayContaining(
        ["cashea", "returns", "transactions", "products", "movements", "cash-closes", "dashboard"].map((root) => [
          root,
          businessId,
        ]),
      ),
    );
  } finally {
    unmount();
    queryClient.clear();
    useBusinessStore.setState({ activeBusinessId: previousBusinessId });
  }
});

it("invalida Cashea, Ventas, Devoluciones, Historial, Movimientos, Caja en vivo, días pendientes y Dashboard del Negocio de origen al ajustar o anular", async () => {
  const originBusinessId = "business-origin";
  const otherBusinessId = "business-other";
  const previousBusinessId = useBusinessStore.getState().activeBusinessId;
  useBusinessStore.setState({ activeBusinessId: otherBusinessId });

  const adjustSpy = vi.spyOn(casheaService, "adjustOrder").mockResolvedValue({} as never);
  const voidSpy = vi.spyOn(casheaService, "voidOrder").mockResolvedValue({} as never);

  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  const adjustHook = renderHook(() => useAdjustCasheaOrder(originBusinessId), { wrapper });

  const expectedKeys = (businessId: string) => [
    ["transactions", businessId],
    ["returns", businessId],
    ["products", businessId],
    ["movements", businessId],
    ["cash-closes", businessId, "summary"],
    ["cash-closes", businessId, "unclosed"],
    ["dashboard", businessId],
    ["cashea", businessId],
  ];

  try {
    await act(async () => {
      await adjustHook.result.current.mutateAsync({
        requestId: "req-adj",
        orderId: "ord-1",
        order: {
          order_number: "6400685",
          invoice_number: "1001",
          total_usd: 90,
          paid_today_usd: 36,
          financed_usd: 54,
        },
        note: "Ajuste en origen",
      });
    });

    expect(adjustSpy).toHaveBeenCalledExactlyOnceWith(originBusinessId, expect.objectContaining({ orderId: "ord-1" }));
    const adjustInvalidated = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
    expect(adjustInvalidated).toEqual(expect.arrayContaining(expectedKeys(originBusinessId)));
    expect(adjustInvalidated).not.toContainEqual(["cash-closes", originBusinessId, "list"]);
    expect(adjustInvalidated.some((key) => Array.isArray(key) && key.includes(otherBusinessId))).toBe(false);

    invalidate.mockClear();
    useBusinessStore.setState({ activeBusinessId: originBusinessId });
    const voidHook = renderHook(() => useVoidCasheaOrder(), { wrapper });
    try {
      await act(async () => {
        await voidHook.result.current.mutateAsync({
          requestId: "req-void",
          orderId: "ord-1",
          reason: "registration_error",
          note: "Error de registro",
        });
      });

      expect(voidSpy).toHaveBeenCalledExactlyOnceWith(originBusinessId, expect.objectContaining({ orderId: "ord-1" }));
      const voidInvalidated = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
      expect(voidInvalidated).toEqual(expect.arrayContaining(expectedKeys(originBusinessId)));
      expect(voidInvalidated).not.toContainEqual(["cash-closes", originBusinessId, "list"]);
    } finally {
      voidHook.unmount();
    }
  } finally {
    adjustHook.unmount();
    queryClient.clear();
    useBusinessStore.setState({ activeBusinessId: previousBusinessId });
  }
});
