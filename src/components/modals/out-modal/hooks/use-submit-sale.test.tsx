import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { useSubmitSale } from "./use-submit-sale";
import { useAuthStore } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import type { PendingSaleLine } from "../types";
import type { ReactNode } from "react";
import type { CasheaOrderInput, User } from "@/types";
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

  let mockCreateSale: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateSale = vi.spyOn(transactionsService, "createSale").mockResolvedValue(undefined);
    useAuthStore.setState({ user: { ...mockUser, permissions: ["operations.use"], businessIds: [BUSINESS_ID] } });
    useBusinessStore.setState({ activeBusinessId: BUSINESS_ID });
  });

  function renderSubmitSale(pendingSaleLines: PendingSaleLine[], casheaOrder: CasheaOrderInput | null = null) {
    return renderHook(
      () => useSubmitSale({ pendingSaleLines, currentExchangeRate, casheaOrder, clearPendingSaleLines, onSuccess }),
      { wrapper: createWrapper() },
    );
  }

  it("no hace nada si no hay renglones pendientes", async () => {
    const { result } = renderSubmitSale([]);

    await act(() => result.current.submitSale());

    expect(mockCreateSale).not.toHaveBeenCalled();
    expect(clearPendingSaleLines).not.toHaveBeenCalled();
  });

  it("no hace nada si no hay usuario autenticado", async () => {
    useAuthStore.setState({ user: null });
    const { result } = renderSubmitSale([makeSaleLine()]);

    await act(() => result.current.submitSale());

    expect(mockCreateSale).not.toHaveBeenCalled();
    expect(clearPendingSaleLines).not.toHaveBeenCalled();
  });

  it("envía una sola Venta con múltiples Renglones y limpia el estado al confirmar", async () => {
    mockCreateSale.mockResolvedValue(undefined);
    const { result } = renderSubmitSale([
      makeSaleLine({ tempId: "s1", productId: "prod-1", quantity: 2, priceUsd: 60, priceVes: 2400 }),
      makeSaleLine({ tempId: "s2", productId: "prod-2", quantity: 1, priceUsd: 35, priceVes: 1400 }),
    ]);

    await act(() => result.current.submitSale());

    expect(mockCreateSale).toHaveBeenCalledExactlyOnceWith(BUSINESS_ID, {
      p_items: [
        { product_id: "prod-1", quantity: 2, price_usd: 60, price_ves: 2400 },
        { product_id: "prod-2", quantity: 1, price_usd: 35, price_ves: 1400 },
      ],
      p_exchange_rate: 40,
    });
    expect(clearPendingSaleLines).toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalled();
  });

  it("envía la Orden Cashea junto con los Renglones en una Venta Cashea", async () => {
    mockCreateSale.mockResolvedValue(undefined);
    const casheaOrder: CasheaOrderInput = {
      order_number: "6400685",
      invoice_number: "551-000738",
      total_usd: 120,
      paid_today_usd: 60,
      financed_usd: 60,
    };
    const { result } = renderSubmitSale([makeSaleLine()], casheaOrder);

    await act(() => result.current.submitSale());

    expect(mockCreateSale).toHaveBeenCalledWith(BUSINESS_ID, {
      p_items: [{ product_id: "prod-1", quantity: 2, price_usd: 60, price_ves: 2400 }],
      p_exchange_rate: 40,
      p_cashea: casheaOrder,
    });
    expect(clearPendingSaleLines).toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalled();
  });

  it("muestra el mensaje de regla de negocio y conserva los renglones cuando la venta falla", async () => {
    const rejection = new ServiceError("Existencia insuficiente para el producto SHO-01", "P0001");
    mockCreateSale.mockRejectedValue(rejection);
    const { result } = renderSubmitSale([makeSaleLine()]);

    await act(() => result.current.submitSale().catch(() => {}));

    const toastOptions = vi.mocked(toast.promise).mock.calls[0][1];
    const errorOption = toastOptions?.error;
    const message = typeof errorOption === "function" ? errorOption(rejection) : errorOption;

    expect(message).toBe("Existencia insuficiente para el producto SHO-01");
    expect(clearPendingSaleLines).not.toHaveBeenCalled();
  });
});
