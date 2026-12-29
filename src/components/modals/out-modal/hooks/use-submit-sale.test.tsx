import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { useSubmitSale } from "./use-submit-sale";
import { useAuthStore } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import type { PendingSaleLine } from "../types";
import type { ReactNode } from "react";
import type { CasheaOrderInput, ConfirmedCasheaSaleReceipt, ConfirmedSaleReceipt, User } from "@/types";
import { toast } from "sonner";
import { ServiceError } from "@/lib/errors";
import { transactionsService } from "@/services/transactions-service";

const BUSINESS_ID = "business-1";
const mockUser: User = {
  id: "user-123",
  email: "test@test.com",
  fullname: "Test",
  role: "admin",
  is_active: true,
  default_business_id: BUSINESS_ID,
  created_at: "",
  updated_at: null,
};

function makeSaleLine(overrides: Partial<PendingSaleLine> = {}): PendingSaleLine {
  return {
    tempId: "sale-1",
    productId: "prod-1",
    code: "SHO-01",
    description: "Zapatos Nike",
    quantity: 2,
    priceUsd: 60,
    priceVes: 2400,
    totalUsd: 120,
    totalVes: 4800,
    availableStock: 10,
    ...overrides,
  };
}

function makeReceipt(): ConfirmedSaleReceipt {
  return {
    sale_id: "sale-confirmed-1",
    business_id: BUSINESS_ID,
    user_id: mockUser.id,
    date: "2026-12-26",
    time: "10:00:00",
    created_at: "2026-12-26T14:00:00Z",
    exchange_rate: 40,
    products_total_usd: 120,
    products_total_ves: 4800,
    surcharge_usd: 0,
    surcharge_ves: 0,
    total_usd: 120,
    total_ves: 4800,
    lines: [
      {
        id: "tx-1",
        line_number: 1,
        product_id: "prod-1",
        product_code: "SHO-01",
        product_description: "Zapatos Nike",
        quantity: 2,
        price_usd: 60,
        price_ves: 2400,
        total_usd: 120,
        total_ves: 4800,
      },
    ],
  };
}

function makeCasheaReceipt(): ConfirmedCasheaSaleReceipt {
  return {
    ...makeReceipt(),
    cashea_order: {
      id: "order-1",
      order_number: "6400685",
      invoice_number: "551-000738",
      status: "pending",
      total_usd: 120,
      paid_today_usd: 60,
      paid_today_ves: 2400,
      financed_usd: 60,
      coupon_usd: 0,
      initial_coupon_usd: 0,
      receivable_usd: 60,
      receivable_ves: 2400,
      expected_net_usd: 52.8,
      exchange_rate: 40,
      is_squared: true,
    },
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

describe("useSubmitSale", () => {
  const clearPendingSaleLines = vi.fn();
  const onSuccess = vi.fn();
  const currentExchangeRate = 40;

  let mockConfirmSale: ReturnType<typeof vi.spyOn>;
  let mockConfirmCasheaSale: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockConfirmSale = vi.spyOn(transactionsService, "confirmSale").mockResolvedValue(makeReceipt());
    mockConfirmCasheaSale = vi.spyOn(transactionsService, "confirmCasheaSale").mockResolvedValue(makeCasheaReceipt());
    useAuthStore.setState({ user: { ...mockUser, permissions: ["operations.use"], businessIds: [BUSINESS_ID] } });
    useBusinessStore.setState({ activeBusinessId: BUSINESS_ID });
  });

  function renderSubmitSale(
    pendingSaleLines: PendingSaleLine[],
    casheaOrder: CasheaOrderInput | null = null,
    surchargeUsd = 0,
  ) {
    return renderHook(
      ({ lines, surcharge, order }: { lines: PendingSaleLine[]; surcharge: number; order: CasheaOrderInput | null }) =>
        useSubmitSale({
          pendingSaleLines: lines,
          currentExchangeRate,
          surchargeUsd: surcharge,
          casheaOrder: order,
          clearPendingSaleLines,
          onSuccess,
        }),
      {
        wrapper: createWrapper(),
        initialProps: { lines: pendingSaleLines, surcharge: surchargeUsd, order: casheaOrder },
      },
    );
  }

  it("no hace nada si no hay renglones pendientes", async () => {
    const { result } = renderSubmitSale([]);

    await act(() => result.current.submitSale());

    expect(mockConfirmSale).not.toHaveBeenCalled();
    expect(mockConfirmCasheaSale).not.toHaveBeenCalled();
    expect(clearPendingSaleLines).not.toHaveBeenCalled();
  });

  it("no hace nada si no hay usuario autenticado o falta permiso operativo", async () => {
    useAuthStore.setState({ user: null });
    const { result } = renderSubmitSale([makeSaleLine()]);

    await act(() => result.current.submitSale());

    expect(mockConfirmSale).not.toHaveBeenCalled();

    act(() => {
      useAuthStore.setState({ user: { ...mockUser, permissions: [], businessIds: [BUSINESS_ID] } });
    });
    await act(() => result.current.submitSale());

    expect(mockConfirmSale).not.toHaveBeenCalled();
    expect(clearPendingSaleLines).not.toHaveBeenCalled();
  });

  it("confirma una Venta ordinaria multi-renglón con recargo mediante api.confirm_sale y limpia el borrador", async () => {
    const { result } = renderSubmitSale(
      [
        makeSaleLine({ tempId: "s1", productId: "prod-1", quantity: 1, priceUsd: 50, totalUsd: 50 }),
        makeSaleLine({ tempId: "s2", productId: "prod-2", quantity: 1, priceUsd: 39, totalUsd: 39 }),
      ],
      null,
      1,
    );

    await act(() => result.current.submitSale());

    expect(mockConfirmSale).toHaveBeenCalledTimes(1);
    const [calledBusinessId, payload] = mockConfirmSale.mock.calls[0];
    expect(calledBusinessId).toBe(BUSINESS_ID);
    expect(payload).toMatchObject({
      lines: [
        { product_id: "prod-1", quantity: 1, price_usd: 50 },
        { product_id: "prod-2", quantity: 1, price_usd: 39 },
      ],
      exchangeRate: 40,
      surchargeUsd: 1,
    });
    expect(payload.requestId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(mockConfirmCasheaSale).not.toHaveBeenCalled();
    expect(clearPendingSaleLines).toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalled();
  });

  it("reutiliza el mismo requestId al reintentar tras error sin modificar el borrador y genera uno nuevo si cambia", async () => {
    const networkFailure = new Error("Failed to fetch");
    mockConfirmSale.mockRejectedValueOnce(networkFailure).mockResolvedValueOnce(makeReceipt());

    const initialLines = [makeSaleLine()];
    const { result, rerender } = renderSubmitSale(initialLines, null, 1);

    await act(() => result.current.submitSale().catch(() => {}));
    expect(clearPendingSaleLines).not.toHaveBeenCalled();

    const firstRequestId = mockConfirmSale.mock.calls[0][1].requestId;

    await act(() => result.current.submitSale());
    const retryRequestId = mockConfirmSale.mock.calls[1][1].requestId;
    expect(retryRequestId).toBe(firstRequestId);
    expect(clearPendingSaleLines).toHaveBeenCalledTimes(1);

    mockConfirmSale.mockResolvedValueOnce(makeReceipt());
    rerender({ lines: initialLines, surcharge: 2, order: null });
    await act(() => result.current.submitSale());
    const nextRequestId = mockConfirmSale.mock.calls[2][1].requestId;
    expect(nextRequestId).not.toBe(firstRequestId);

    // Distinct intentional sale with identical lines after closing/resetting must generate a new requestId
    mockConfirmSale.mockRejectedValueOnce(networkFailure).mockResolvedValueOnce(makeReceipt());
    await act(() => result.current.submitSale().catch(() => {}));
    const failedRequestId = mockConfirmSale.mock.calls[3][1].requestId;
    act(() => result.current.resetPendingSaleRequest());
    await act(() => result.current.submitSale());
    const freshSaleRequestId = mockConfirmSale.mock.calls[4][1].requestId;
    expect(freshSaleRequestId).not.toBe(failedRequestId);
  });

  it("confirma una Venta Cashea mediante api.confirm_cashea_sale reutilizando requestId al reintentar y generando uno nuevo si cambia la orden", async () => {
    const networkFailure = new Error("Failed to fetch");
    mockConfirmCasheaSale.mockRejectedValueOnce(networkFailure).mockResolvedValueOnce(makeCasheaReceipt());

    const casheaOrder: CasheaOrderInput = {
      order_number: "6400685",
      invoice_number: "551-000738",
      total_usd: 121,
      paid_today_usd: 61,
      financed_usd: 60,
    };
    const initialLines = [makeSaleLine()];
    const { result, rerender } = renderSubmitSale(initialLines, casheaOrder, 1);

    await act(() => result.current.submitSale().catch(() => {}));
    expect(clearPendingSaleLines).not.toHaveBeenCalled();

    const [firstBusinessId, firstPayload] = mockConfirmCasheaSale.mock.calls[0];
    expect(firstBusinessId).toBe(BUSINESS_ID);
    expect(firstPayload).toMatchObject({
      lines: [{ product_id: "prod-1", quantity: 2, price_usd: 60 }],
      exchangeRate: 40,
      surchargeUsd: 1,
      cashea: casheaOrder,
    });
    expect(firstPayload.requestId).toMatch(/^[0-9a-f-]{36}$/i);

    await act(() => result.current.submitSale());
    expect(mockConfirmCasheaSale.mock.calls[1][1].requestId).toBe(firstPayload.requestId);
    expect(mockConfirmSale).not.toHaveBeenCalled();
    expect(clearPendingSaleLines).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledTimes(1);

    mockConfirmCasheaSale.mockResolvedValueOnce(makeCasheaReceipt());
    rerender({
      lines: initialLines,
      surcharge: 1,
      order: { ...casheaOrder, order_number: "6400686" },
    });
    await act(() => result.current.submitSale());
    expect(mockConfirmCasheaSale.mock.calls[2][1].requestId).not.toBe(firstPayload.requestId);
  });

  it("muestra el mensaje de regla de negocio y conserva los renglones cuando la venta falla", async () => {
    const rejection = new ServiceError("Existencia insuficiente para el producto SHO-01", "P0001");
    mockConfirmSale.mockRejectedValue(rejection);
    const { result } = renderSubmitSale([makeSaleLine()]);

    await act(() => result.current.submitSale().catch(() => {}));

    const toastOptions = vi.mocked(toast.promise).mock.calls[0][1];
    const errorOption = toastOptions?.error;
    const message = typeof errorOption === "function" ? errorOption(rejection) : errorOption;

    expect(message).toBe("Existencia insuficiente para el producto SHO-01");
    expect(clearPendingSaleLines).not.toHaveBeenCalled();
  });
});
