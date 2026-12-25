import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { transactionKeys, useSalesSummary } from "./use-transaction-queries";
import { useAuthStore, refreshAccess } from "@/features/auth";
import { authService } from "@/services/auth-service";
import { queryClient } from "@/lib/query-client";
import type { SalesSummaryMetrics, SessionUser } from "@/types";
import { useCreateSale } from "./use-transaction-mutations";
import { transactionsService } from "@/services/transactions-service";
import { useBusinessStore } from "@/features/business";
import { movementKeys } from "@/features/movements";
import { cashCloseKeys } from "@/features/cash-closes";

const BUSINESS_ID = "business-1";

let testQueryClient: QueryClient;

beforeEach(() => {
  testQueryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  vi.clearAllMocks();
  useBusinessStore.setState({
    userId: "user-1",
    activeBusinessId: BUSINESS_ID,
    selectedBusinessByUser: {},
  });
});

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={testQueryClient}>{children}</QueryClientProvider>
);

describe("useTransactions Hook", () => {
  it("una respuesta tardía de A no sustituye los totales de B ni repuebla la caché tras la revocación", async () => {
    const actor: SessionUser = {
      id: "user-1",
      fullname: "Ana",
      email: "ana@example.com",
      is_active: true,
      role: "employee",
      businessIds: [BUSINESS_ID, "business-2"],
      permissions: ["operations.use"],
      default_business_id: BUSINESS_ID,
      created_at: null,
      updated_at: null,
    };
    testQueryClient = queryClient;
    useAuthStore.getState().setAuth(actor);
    useBusinessStore.getState().syncBusinessContext(actor, actor.businessIds);
    let resolveA!: (value: SalesSummaryMetrics) => void;
    const pendingA = new Promise<SalesSummaryMetrics>((resolve) => (resolveA = resolve));
    const summaryB = { salesCount: 1, netUsd: 10, netVes: 350 };
    vi.spyOn(transactionsService, "getSummary").mockImplementation(async (id) =>
      id === BUSINESS_ID ? pendingA : summaryB,
    );
    vi.spyOn(authService, "getProfile").mockResolvedValueOnce({ ...actor, businessIds: ["business-2"] });
    const { result, unmount } = renderHook(() => useSalesSummary(), { wrapper });
    try {
      const keyA = transactionKeys.summary(BUSINESS_ID);
      expect(queryClient.getQueryState(keyA)?.fetchStatus).toBe("fetching");
      act(() => {
        useBusinessStore.getState().setActiveBusiness("business-2");
      });
      await waitFor(() => expect(result.current.data).toEqual(summaryB));
      await act(async () => {
        await refreshAccess();
      });
      await act(async () => {
        resolveA({ salesCount: 8, netUsd: 80, netVes: 2800 });
        await pendingA;
      });
      expect(result.current.data).toEqual(summaryB);
      expect(queryClient.getQueryState(keyA)).toBeUndefined();
    } finally {
      unmount();
      queryClient.clear();
      useAuthStore.getState().clearAuth();
      useBusinessStore.getState().clear();
    }
  });

  describe("Mutations", () => {
    it("mantiene la Venta confirmada en A aunque se cambie a B antes de enviarla y la respuesta llegue tarde", async () => {
      let complete!: () => void;
      const pending = new Promise<void>((resolve) => (complete = resolve));
      const createSale = vi.spyOn(transactionsService, "createSale").mockReturnValueOnce(pending);
      const { result } = renderHook(() => useCreateSale(), { wrapper });
      const keyA = transactionKeys.business(BUSINESS_ID);
      const keyB = transactionKeys.business("business-2");
      testQueryClient.setQueryData(keyA, ["A"]);
      testQueryClient.setQueryData(keyB, ["B"]);
      const payload = {
        p_items: [{ product_id: "prod-1", quantity: 1, price_usd: 10, price_ves: 350 }],
        p_exchange_rate: 35,
      };
      let sale!: Promise<void>;
      act(() => {
        sale = result.current.mutateAsync(payload);
        useBusinessStore.setState({ activeBusinessId: "business-2" });
      });
      await waitFor(() => expect(createSale).toHaveBeenCalledWith(BUSINESS_ID, payload));
      await act(async () => {
        complete();
        await sale;
      });
      expect(testQueryClient.getQueryState(keyA)?.isInvalidated).toBe(true);
      expect(testQueryClient.getQueryState(keyB)?.isInvalidated).toBe(false);
      expect(result.current.isSuccess).toBe(false);
    });

    it("useCreateSale invalida los datos del Negocio de la Venta", async () => {
      const createSaleSpy = vi.spyOn(transactionsService, "createSale").mockResolvedValueOnce(undefined);
      const invalidateSpy = vi.spyOn(testQueryClient, "invalidateQueries");

      const { result } = renderHook(() => useCreateSale(), { wrapper });

      const payload = {
        p_items: [{ product_id: "prod-1", quantity: 2, price_usd: 10, price_ves: 350 }],
        p_exchange_rate: 35,
      };
      result.current.mutate(payload);

      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      expect(createSaleSpy).toHaveBeenCalledWith(BUSINESS_ID, payload);
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: transactionKeys.business(BUSINESS_ID) });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["products", BUSINESS_ID] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: movementKeys.business(BUSINESS_ID) });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: cashCloseKeys.summaries(BUSINESS_ID) });
    });
  });
});
