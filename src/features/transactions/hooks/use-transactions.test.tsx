import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { transactionKeys, useSalesSummary } from "./use-transaction-queries";
import { useAuthStore, refreshAccess } from "@/features/auth";
import { authService } from "@/services/auth-service";
import { queryClient } from "@/lib/query-client";
import type { SalesSummaryMetrics, SessionUser } from "@/types";
import { useConfirmCasheaSale, useConfirmSale } from "./use-transaction-mutations";
import { transactionsService } from "@/services/transactions-service";
import { useBusinessStore } from "@/features/business";
import { movementKeys } from "@/features/movements";
import { cashCloseKeys } from "@/features/cash-closes";
import { returnKeys } from "@/features/returns";
import { productKeys } from "@/features/inventory";
import { dashboardKeys } from "@/features/dashboard";
import { casheaKeys } from "@/features/cashea";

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
    it("useConfirmCasheaSale mantiene el Negocio confirmado e invalida Inventario, Historial, Movimientos, Ventas, Devoluciones, Cashea, Caja y Dashboard solo del Negocio original", async () => {
      let complete!: (value: Awaited<ReturnType<typeof transactionsService.confirmCasheaSale>>) => void;
      const pending = new Promise<Awaited<ReturnType<typeof transactionsService.confirmCasheaSale>>>(
        (resolve) => (complete = resolve),
      );
      const confirmCasheaSaleSpy = vi.spyOn(transactionsService, "confirmCasheaSale").mockReturnValueOnce(pending);

      const originalKeys = [
        productKeys.lists(BUSINESS_ID),
        productKeys.history(BUSINESS_ID, "prod-1", null),
        movementKeys.business(BUSINESS_ID),
        transactionKeys.business(BUSINESS_ID),
        returnKeys.business(BUSINESS_ID),
        casheaKeys.business(BUSINESS_ID),
        cashCloseKeys.summaries(BUSINESS_ID),
        cashCloseKeys.unclosed(BUSINESS_ID),
        dashboardKeys.business(BUSINESS_ID),
      ];
      const otherBusiness = "business-2";
      const otherKeys = [
        productKeys.lists(otherBusiness),
        productKeys.history(otherBusiness, "prod-1", null),
        movementKeys.business(otherBusiness),
        transactionKeys.business(otherBusiness),
        returnKeys.business(otherBusiness),
        casheaKeys.business(otherBusiness),
        cashCloseKeys.summaries(otherBusiness),
        cashCloseKeys.unclosed(otherBusiness),
        dashboardKeys.business(otherBusiness),
      ];
      for (const key of [...originalKeys, ...otherKeys]) {
        testQueryClient.setQueryData(key, ["cached"]);
      }

      const { result } = renderHook(() => useConfirmCasheaSale(), { wrapper });
      const payload = {
        requestId: "req-cashea-152",
        lines: [{ product_id: "prod-1", quantity: 3, price_usd: 16.4 }],
        exchangeRate: 91.2345,
        surchargeUsd: 0,
        cashea: {
          order_number: "6400999",
          invoice_number: "551-000999",
          total_usd: 49.2,
          paid_today_usd: 19.68,
          financed_usd: 29.52,
        },
      };

      let promise!: Promise<unknown>;
      act(() => {
        promise = result.current.mutateAsync(payload);
        useBusinessStore.setState({ activeBusinessId: otherBusiness });
      });

      await waitFor(() => expect(confirmCasheaSaleSpy).toHaveBeenCalledWith(BUSINESS_ID, payload));

      await act(async () => {
        complete({
          sale_id: "sale-cashea-152",
          business_id: BUSINESS_ID,
          user_id: "user-1",
          date: "2026-12-27",
          time: "11:00:00",
          created_at: "2026-12-27T15:00:00Z",
          exchange_rate: 91.2345,
          products_total_usd: 49.2,
          products_total_ves: 4488.74,
          surcharge_usd: 0,
          surcharge_ves: 0,
          total_usd: 49.2,
          total_ves: 4488.74,
          lines: [
            {
              id: "tx-1",
              line_number: 1,
              product_id: "prod-1",
              product_code: "PREC-1640",
              product_description: "Calzado precisión",
              quantity: 3,
              price_usd: 16.4,
              price_ves: 1496.25,
              total_usd: 49.2,
              total_ves: 4488.74,
            },
          ],
          cashea_order: {
            id: "ord-152",
            order_number: "6400999",
            invoice_number: "551-000999",
            status: "pending",
            total_usd: 49.2,
            paid_today_usd: 19.68,
            paid_today_ves: 1795.49,
            financed_usd: 29.52,
            coupon_usd: 0,
            initial_coupon_usd: 0,
            receivable_usd: 29.52,
            receivable_ves: 2693.25,
            expected_net_usd: 26.07,
            exchange_rate: 91.2345,
            is_squared: true,
          },
        });
        await promise;
      });

      for (const key of originalKeys) {
        expect(testQueryClient.getQueryState(key)?.isInvalidated).toBe(true);
      }
      for (const key of otherKeys) {
        expect(testQueryClient.getQueryState(key)?.isInvalidated).toBe(false);
      }
      expect(result.current.isSuccess).toBe(false);
    });

    it("useConfirmSale invalida Inventario, Historial, Movimientos, Ventas, Devoluciones, Cashea, Caja y Dashboard solo del Negocio original aunque cambie el Negocio activo", async () => {
      let complete!: (value: Awaited<ReturnType<typeof transactionsService.confirmSale>>) => void;
      const pending = new Promise<Awaited<ReturnType<typeof transactionsService.confirmSale>>>(
        (resolve) => (complete = resolve),
      );
      const confirmSaleSpy = vi.spyOn(transactionsService, "confirmSale").mockReturnValueOnce(pending);

      const originalKeys = [
        productKeys.lists(BUSINESS_ID),
        productKeys.history(BUSINESS_ID, "prod-1", null),
        movementKeys.business(BUSINESS_ID),
        transactionKeys.business(BUSINESS_ID),
        returnKeys.business(BUSINESS_ID),
        casheaKeys.business(BUSINESS_ID),
        cashCloseKeys.summaries(BUSINESS_ID),
        cashCloseKeys.unclosed(BUSINESS_ID),
        dashboardKeys.business(BUSINESS_ID),
      ];
      const otherBusiness = "business-2";
      const otherKeys = [
        productKeys.lists(otherBusiness),
        productKeys.history(otherBusiness, "prod-1", null),
        movementKeys.business(otherBusiness),
        transactionKeys.business(otherBusiness),
        returnKeys.business(otherBusiness),
        casheaKeys.business(otherBusiness),
        cashCloseKeys.summaries(otherBusiness),
        cashCloseKeys.unclosed(otherBusiness),
        dashboardKeys.business(otherBusiness),
      ];
      for (const key of [...originalKeys, ...otherKeys]) {
        testQueryClient.setQueryData(key, ["cached"]);
      }

      const { result } = renderHook(() => useConfirmSale(), { wrapper });
      const payload = {
        requestId: "req-confirm-1",
        lines: [{ product_id: "prod-1", quantity: 1, price_usd: 89 }],
        exchangeRate: 91.2345,
        surchargeUsd: 1,
      };

      let promise!: Promise<unknown>;
      act(() => {
        promise = result.current.mutateAsync(payload);
        useBusinessStore.setState({ activeBusinessId: otherBusiness });
      });

      await waitFor(() => expect(confirmSaleSpy).toHaveBeenCalledWith(BUSINESS_ID, payload));

      await act(async () => {
        complete({
          sale_id: "sale-90",
          business_id: BUSINESS_ID,
          user_id: "user-1",
          date: "2026-12-26",
          time: "10:00:00",
          created_at: "2026-12-26T14:00:00Z",
          exchange_rate: 91.2345,
          products_total_usd: 89,
          products_total_ves: 8119.87,
          surcharge_usd: 1,
          surcharge_ves: 91.24,
          total_usd: 90,
          total_ves: 8211.11,
          lines: [
            {
              id: "tx-1",
              line_number: 1,
              product_id: "prod-1",
              product_code: "FC-89",
              product_description: "Producto 89",
              quantity: 1,
              price_usd: 89,
              price_ves: 8119.87,
              total_usd: 89,
              total_ves: 8119.87,
            },
          ],
        });
        await promise;
      });

      for (const key of originalKeys) {
        expect(testQueryClient.getQueryState(key)?.isInvalidated).toBe(true);
      }
      for (const key of otherKeys) {
        expect(testQueryClient.getQueryState(key)?.isInvalidated).toBe(false);
      }
    });
  });
});
