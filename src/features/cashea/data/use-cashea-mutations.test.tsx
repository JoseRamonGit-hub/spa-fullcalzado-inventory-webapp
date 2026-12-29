import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useBusinessStore } from "@/features/business";
import { casheaService } from "@/services/cashea-service";
import { returnsService } from "@/services/returns-service";
import type { CasheaDepositReceipt, RevertedCasheaDepositReceipt } from "@/types";
import {
  useAdjustCasheaOrder,
  useProcessLiveCasheaReturn,
  useRegisterCasheaDeposit,
  useRegisterCasheaDepositsAcrossBusinesses,
  useRevertCasheaDeposit,
  useVoidCasheaOrder,
} from "./use-cashea-mutations";

const baseDepositReceipt: CasheaDepositReceipt = {
  deposit_id: "dep-1",
  business_id: "business-1",
  deposit_date: "2026-12-08",
  received_ves: 2427.2,
  applied_rate: 40,
  original_net_usd: null,
  expected_net_usd: 60.68,
  implied_rate: 40,
  difference_usd: 0,
  reference: "REF-6068",
  report_business_id: null,
  report_adjustments: null,
  adjustment_note: null,
  created_by: "admin-1",
  created_at: "2026-12-08T15:00:00Z",
  order_ids: ["order-1", "order-2"],
};

const { order_ids: _omittedOrderIds, ...baseDepositReceiptWithoutOrders } = baseDepositReceipt;
void _omittedOrderIds;

const baseRevertReceipt: RevertedCasheaDepositReceipt = {
  ...baseDepositReceiptWithoutOrders,
  reverted_at: "2026-12-09T10:00:00Z",
  reverted_by: "admin-1",
  revert_note: "Monto equivocado",
  reopened_order_ids: ["order-1", "order-2"],
};

afterEach(() => {
  vi.restoreAllMocks();
});

function createMutationHarness(businessId = "business-1") {
  const previousBusinessId = useBusinessStore.getState().activeBusinessId;
  useBusinessStore.setState({ activeBusinessId: businessId });
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const cleanup = () => {
    queryClient.clear();
    useBusinessStore.setState({ activeBusinessId: previousBusinessId });
  };
  return { businessId, invalidate, wrapper, cleanup };
}

it("invalida las consultas del negocio activo después de registrar una devolución con Cashea vigente", async () => {
  const processReturnSpy = vi.spyOn(returnsService, "processReturn").mockResolvedValue(undefined);
  const { businessId, invalidate, wrapper, cleanup } = createMutationHarness();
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
    cleanup();
  }
});

it("invalida Cashea, Ventas, Productos/Historial y Movimientos al registrar y revertir un Depósito Cashea", async () => {
  const registerSpy = vi.spyOn(casheaService, "registerDeposit").mockResolvedValue(baseDepositReceipt);
  const revertSpy = vi.spyOn(casheaService, "revertDeposit").mockResolvedValue(baseRevertReceipt);
  const { businessId, invalidate, wrapper, cleanup } = createMutationHarness();
  const registerHook = renderHook(() => useRegisterCasheaDeposit(), { wrapper });
  const revertHook = renderHook(() => useRevertCasheaDeposit(), { wrapper });

  const depositPayload = {
    requestId: "req-dep-1",
    orderIds: ["order-1", "order-2"],
    receivedVes: 2427.2,
    depositDate: "2026-12-08",
    appliedRate: 40,
    reference: "REF-6068",
    expectedOriginalNetUsd: 60.68,
  };
  const revertPayload = {
    requestId: "req-rev-1",
    depositId: "dep-1",
    note: "Monto equivocado",
  };

  try {
    await act(async () => {
      await registerHook.result.current.mutateAsync(depositPayload);
    });

    expect(registerSpy).toHaveBeenCalledExactlyOnceWith(businessId, depositPayload);
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
      ["cashea", businessId],
      ["transactions", businessId],
      ["products", businessId],
      ["movements", businessId],
    ]);

    invalidate.mockClear();

    await act(async () => {
      await revertHook.result.current.mutateAsync(revertPayload);
    });

    expect(revertSpy).toHaveBeenCalledExactlyOnceWith(businessId, revertPayload);
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
      ["cashea", businessId],
      ["transactions", businessId],
      ["products", businessId],
      ["movements", businessId],
    ]);
  } finally {
    registerHook.unmount();
    revertHook.unmount();
    cleanup();
  }
});

it("invalida todos los negocios cobrados y el negocio origen del reporte al conciliar entre negocios", async () => {
  const registerMultiSpy = vi
    .spyOn(casheaService, "registerDepositsAcrossBusinesses")
    .mockResolvedValue([{ ...baseDepositReceipt, business_id: "business-2", report_business_id: "business-1" }]);
  const { invalidate, wrapper, cleanup } = createMutationHarness("business-1");
  const { result, unmount } = renderHook(useRegisterCasheaDepositsAcrossBusinesses, { wrapper });

  const payload = {
    requestId: "req-multi-1",
    reportBusinessId: "business-1",
    entries: [
      {
        businessId: "business-2",
        orderIds: ["order-2"],
        receivedVes: 2427.2,
        originalNetUsd: 60.68,
      },
    ],
    totalReceivedVes: 2427.2,
    depositDate: "2026-12-08",
    appliedRate: 40,
    reference: null,
  };

  try {
    await act(async () => {
      await result.current.mutateAsync(payload);
    });

    expect(registerMultiSpy).toHaveBeenCalledExactlyOnceWith(payload);
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual(
      expect.arrayContaining([
        ["cashea", "business-2"],
        ["transactions", "business-2"],
        ["products", "business-2"],
        ["movements", "business-2"],
        ["cashea", "business-1"],
      ]),
    );
  } finally {
    unmount();
    cleanup();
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
