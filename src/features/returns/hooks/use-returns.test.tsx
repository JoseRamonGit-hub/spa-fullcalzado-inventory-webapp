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
import type { OrdinaryExchangeReceipt, StandaloneRefundReceipt } from "@/types";
import { returnKeys } from "./use-return-queries";
import { useConfirmExchange, useConfirmStandaloneRefund } from "./use-return-mutations";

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

describe("return mutations business isolation & cache invalidation", () => {
  it.each([
    {
      name: "useConfirmStandaloneRefund",
      run: () => {
        let resolve!: (value: StandaloneRefundReceipt) => void;
        const payload = {
          requestId: "req-1",
          returnedItems: [{ product_id: "product-1", quantity: 1, price_usd: 16.4 }],
          exchangeRate: 91.2345,
          notes: "Sin factura",
        };
        const spy = vi.spyOn(returnsService, "confirmStandaloneRefund").mockImplementationOnce(
          () =>
            new Promise((r) => {
              resolve = r;
            }),
        );
        const { result } = renderHook(() => useConfirmStandaloneRefund(), { wrapper });
        return {
          spy,
          payload,
          trigger: () => result.current.mutate(payload),
          finish: () =>
            resolve({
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
            }),
        };
      },
    },
    {
      name: "useConfirmExchange",
      run: () => {
        let resolve!: (value: OrdinaryExchangeReceipt) => void;
        const payload = {
          requestId: "req-exc-1",
          returnedItems: [{ product_id: "product-1", quantity: 1, price_usd: 20 }],
          exchangeItems: [{ product_id: "product-2", quantity: 1, price_usd: 30 }],
          exchangeRate: 90,
          notes: "Cambio de talla",
        };
        const spy = vi.spyOn(returnsService, "confirmExchange").mockImplementationOnce(
          () =>
            new Promise((r) => {
              resolve = r;
            }),
        );
        const { result } = renderHook(() => useConfirmExchange(), { wrapper });
        return {
          spy,
          payload,
          trigger: () => result.current.mutate(payload),
          finish: () =>
            resolve({
              return_id: "ret-exc-1",
              business_id: BUSINESS_A,
              user_id: "user-1",
              type: "exchange",
              credit_usd: 20,
              credit_ves: 1800,
              new_purchase_usd: 30,
              new_purchase_ves: 2700,
              difference_usd: 10,
              difference_ves: 900,
              exchange_rate: 90,
              date: "2026-12-26",
              time: "10:00:00",
              created_at: "2026-12-26T14:00:00Z",
              notes: "Cambio de talla",
              origin_sale_id: null,
              origin_cashea_order_id: null,
              replacement_sale_id: null,
              returned_items: [],
              exchange_items: [],
            }),
        };
      },
    },
  ])(
    "$name invalida Inventario, Historial, Movimientos, Ventas, Devoluciones, Cashea, Caja y Dashboard solo del negocio de origen",
    async ({ run }) => {
      const originKeys = seedBusinessQueries(BUSINESS_A);
      const otherBusinessKeys = seedBusinessQueries(BUSINESS_B);
      const savedCashClosesKey = cashCloseKeys.lists(BUSINESS_A);
      testQueryClient.setQueryData(savedCashClosesKey, []);

      const { spy, payload, trigger, finish } = run();

      act(() => {
        trigger();
      });

      await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));

      act(() => {
        useBusinessStore.setState({ activeBusinessId: BUSINESS_B });
      });

      act(() => {
        finish();
      });

      await waitFor(() => expect(testQueryClient.getQueryState(originKeys[0])?.isInvalidated).toBe(true));

      expect(spy).toHaveBeenCalledWith(BUSINESS_A, payload);
      for (const key of originKeys) {
        expect(testQueryClient.getQueryState(key)?.isInvalidated).toBe(true);
      }
      expect(testQueryClient.getQueryState(savedCashClosesKey)?.isInvalidated).toBe(false);
      for (const key of otherBusinessKeys) {
        expect(testQueryClient.getQueryState(key)?.isInvalidated).toBe(false);
      }
    },
  );
});
