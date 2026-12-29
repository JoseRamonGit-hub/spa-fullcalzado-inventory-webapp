import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup as cleanupDom, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuthStore } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import { Route as CasheaRoute } from "@/routes/_app/receivables/cashea";
import { cashClosesService } from "@/services/cash-closes-service";
import { casheaService } from "@/services/cashea-service";
import { exchangeRatesService } from "@/services/exchange-rates-service";
import { productsService } from "@/services/products-service";
import { returnsService } from "@/services/returns-service";
import { transactionsService } from "@/services/transactions-service";
import type { CasheaOrder } from "@/types";
import { resolveCasheaOrderCountFilters, resolveCasheaOrdersFilter } from "./data/cashea-filters";
import { casheaKeys } from "./data/use-cashea-queries";
import { CasheaPage } from "./page";

export const casheaTestOrder = {
  attached_at: null,
  coupon_usd: 0,
  initial_coupon_usd: 0,
  id: "10000000-0000-4000-8000-000000000001",
  order_number: "6400685",
  status: "pending",
  business_id: "business-1",
  sale_id: "sale-1",
  invoice_number: "1001",
  sale_date: "2026-11-12",
  created_at: "2026-11-12T14:00:00Z",
  created_by: "user-1",
  total_usd: 50,
  paid_today_usd: 20,
  financed_usd: 30,
  expected_net_usd: 25,
  advance_fee_pct: 4,
  advance_discount_usd: 1.2,
  service_fee_pct: 4,
  iva_pct: 16,
  islr_pct: 2,
  exchange_rate: 90,
  collected_at: null,
  deposit_id: null,
  void_exchange_rate: null,
  void_note: null,
  void_reason: null,
  voided_at: null,
  voided_by: null,
} satisfies CasheaOrder;

export const collectedCasheaTestOrder: CasheaOrder = {
  ...casheaTestOrder,
  status: "collected",
  collected_at: "2026-11-20T14:00:00Z",
  deposit_id: "deposit-1",
};

const voidedCasheaTestOrder: CasheaOrder = {
  ...casheaTestOrder,
  status: "voided",
  voided_at: "2026-11-24T14:00:00Z",
  voided_by: "user-1",
  void_reason: "registration_error",
  void_note: "Registro duplicado",
};

const emptyRangeCountFilters = resolveCasheaOrderCountFilters();

const rootRoute = createRootRoute();
const appRoute = createRoute({ getParentRoute: () => rootRoute, id: "_app" });
const casheaRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/receivables/cashea",
  validateSearch: CasheaRoute.options.validateSearch,
  component: CasheaPage,
});
const cashClosesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/cash-closes",
  component: () => <div>Página Cierres de caja</div>,
});
const routeTree = rootRoute.addChildren([appRoute.addChildren([casheaRoute, cashClosesRoute])]);

export function createCasheaPageTestHarness() {
  let isMobile = false;
  let activeQueryClient: QueryClient | null = null;

  function setMobileViewport(nextValue: boolean) {
    isMobile = nextValue;
  }

  function stubServices() {
    vi.spyOn(casheaService, "getOrder").mockImplementation(async () => ({
      ...casheaTestOrder,
      activity: { adjustments: [], depositReversals: [] },
    }));
    vi.spyOn(casheaService, "getOrders").mockResolvedValue([]);
    vi.spyOn(casheaService, "getOrdersForCashClose").mockResolvedValue([]);
    vi.spyOn(casheaService, "getOrderCounts").mockResolvedValue({ pending: 1, collected: 1, voided: 0, all: 2 });
    vi.spyOn(casheaService, "getReceivableSummary").mockResolvedValue({
      orders_count: 1,
      total_usd: 50,
      paid_today_usd: 20,
      financed_usd: 30,
      initial_coupon_usd: 0,
      receivable_usd: 30,
      service_fee_usd: 2,
      iva_usd: 0.32,
      islr_usd: 0.04,
      advance_discount_usd: 1.2,
      expected_net_usd: 25,
      oldest_sale_date: "2026-11-12",
    });
    vi.spyOn(casheaService, "getSaleTotalUsd").mockResolvedValue(50);
    vi.spyOn(casheaService, "adjustOrder").mockImplementation(async (businessId, { orderId, order, note }) => ({
      ...casheaTestOrder,
      ...order,
      id: orderId,
      business_id: businessId,
      sale_id: casheaTestOrder.sale_id,
      coupon_usd: order.coupon_usd ?? 0,
      initial_coupon_usd: order.initial_coupon_usd ?? 0,
      receivable_usd: order.financed_usd + (order.initial_coupon_usd ?? 0),
      sale_total_usd: 50,
      discrepancy_usd: Number((order.total_usd - 50).toFixed(2)),
      has_pending_discrepancy: order.total_usd !== 50,
      adjustment: {
        id: "adj-test-1",
        created_at: "2026-11-13T10:00:00Z",
        created_by: casheaTestOrder.created_by,
        operator: { fullname: "Admin" },
        note,
        previous_order_number: casheaTestOrder.order_number,
        new_order_number: order.order_number,
        previous_invoice_number: casheaTestOrder.invoice_number,
        new_invoice_number: order.invoice_number,
        previous_total_usd: casheaTestOrder.total_usd,
        new_total_usd: order.total_usd,
        previous_paid_today_usd: casheaTestOrder.paid_today_usd,
        new_paid_today_usd: order.paid_today_usd,
        previous_financed_usd: casheaTestOrder.financed_usd,
        new_financed_usd: order.financed_usd,
        previous_coupon_usd: casheaTestOrder.coupon_usd,
        new_coupon_usd: order.coupon_usd ?? 0,
        previous_initial_coupon_usd: casheaTestOrder.initial_coupon_usd,
        new_initial_coupon_usd: order.initial_coupon_usd ?? 0,
      },
    }));
    vi.spyOn(casheaService, "voidOrder").mockImplementation(async (businessId, { orderId, reason, note }) => ({
      id: orderId,
      business_id: businessId,
      sale_id: casheaTestOrder.sale_id,
      sale_date: casheaTestOrder.sale_date,
      order_number: casheaTestOrder.order_number,
      invoice_number: casheaTestOrder.invoice_number,
      total_usd: casheaTestOrder.total_usd,
      paid_today_usd: casheaTestOrder.paid_today_usd,
      financed_usd: casheaTestOrder.financed_usd,
      coupon_usd: casheaTestOrder.coupon_usd,
      initial_coupon_usd: casheaTestOrder.initial_coupon_usd,
      receivable_usd: casheaTestOrder.financed_usd + casheaTestOrder.initial_coupon_usd,
      status: "voided",
      voided_at: "2026-11-24T14:00:00Z",
      voided_by: casheaTestOrder.created_by,
      void_reason: reason,
      void_note: note,
      void_exchange_rate: reason === "customer_return" ? 100 : null,
      can_reattach: reason === "registration_error",
    }));
    vi.spyOn(casheaService, "processReturn").mockResolvedValue({
      return_id: "return-1",
      replacement_sale_id: null,
      credit_usd: 50,
      credit_ves: 4500,
      voided_receivable_usd: 30,
      voided_receivable_ves: 2700,
      cash_delta_usd: -20,
      cash_delta_ves: -1800,
    });
    vi.spyOn(casheaService, "getDeposit").mockResolvedValue({
      deposit_date: "2026-11-20",
      expected_net_usd: 25,
      received_ves: 2250,
      cashea_orders: [{ order_number: "6400685" }],
    } as never);
    vi.spyOn(transactionsService, "getSaleLines").mockResolvedValue([]);
    vi.spyOn(returnsService, "getByOriginSale").mockResolvedValue([]);
    vi.spyOn(returnsService, "processReturn").mockResolvedValue(undefined);
    vi.spyOn(exchangeRatesService, "getCurrent").mockResolvedValue({ rate: 100 } as never);
    vi.spyOn(productsService, "getAll").mockResolvedValue([]);
    vi.spyOn(cashClosesService, "getAll").mockResolvedValue([]);
  }

  function stubMatchMedia() {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        matches: isMobile && query === "(max-width: 767px)",
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }),
    });
  }

  function cleanup() {
    cleanupDom();
    vi.clearAllMocks();
    isMobile = false;
    act(() => {
      activeQueryClient?.clear();
      activeQueryClient = null;
      useAuthStore.getState().clearAuth();
      useBusinessStore.getState().clear();
    });
  }

  async function renderCasheaEntry(
    initialEntry: string,
    seedQueryClient?: (queryClient: QueryClient) => void,
    role: "admin" | "employee" = "admin",
  ) {
    stubMatchMedia();
    useAuthStore.getState().setAuth({
      id: casheaTestOrder.created_by,
      default_business_id: casheaTestOrder.business_id,
      email: role === "admin" ? "admin@example.com" : "employee@example.com",
      fullname: role === "admin" ? "Admin" : "Empleado",
      role,
      is_active: true,
      permissions: role === "admin" ? ["operations.use", "cashea.manage"] : ["operations.use"],
      businessIds: [casheaTestOrder.business_id],
      created_at: null,
      updated_at: null,
    });
    useBusinessStore.setState({ activeBusinessId: casheaTestOrder.business_id });

    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: [initialEntry] }),
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    activeQueryClient = queryClient;
    seedQueryClient?.(queryClient);
    await router.load();

    await act(async () => {
      render(
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <RouterProvider router={router} />
          </TooltipProvider>
        </QueryClientProvider>,
      );
    });

    return { router, queryClient };
  }

  async function renderCashea(status: CasheaOrder["status"] = "pending", role: "admin" | "employee" = "admin") {
    const activeFilter = resolveCasheaOrdersFilter({ status });
    const { router } = await renderCasheaEntry(
      `/receivables/cashea?status=${status}`,
      (queryClient) => {
        queryClient.setQueryData(casheaKeys.orderList(casheaTestOrder.business_id, activeFilter), [
          { pending: casheaTestOrder, collected: collectedCasheaTestOrder, voided: voidedCasheaTestOrder }[status],
        ]);
        queryClient.setQueryData(casheaKeys.orderCounts(casheaTestOrder.business_id, emptyRangeCountFilters), {
          pending: 1,
          collected: 1,
          voided: 0,
          all: 2,
        });
        queryClient.setQueryData(
          casheaKeys.receivableSummary(casheaTestOrder.business_id, { from: activeFilter.from, to: activeFilter.to }),
          {
            orders_count: 1,
            total_usd: 50,
            paid_today_usd: 20,
            financed_usd: 30,
            initial_coupon_usd: 0,
            receivable_usd: 30,
            service_fee_usd: 2,
            iva_usd: 0.32,
            islr_usd: 0.04,
            advance_discount_usd: 1.2,
            expected_net_usd: 25,
            oldest_sale_date: casheaTestOrder.sale_date,
          },
        );
        queryClient.setQueryData(casheaKeys.saleTotal(casheaTestOrder.business_id, casheaTestOrder.sale_id), 50);
        queryClient.setQueryData(casheaKeys.deposit(casheaTestOrder.business_id, "deposit-1"), {
          deposit_date: "2026-11-20",
          expected_net_usd: 25,
          received_ves: 2250,
          cashea_orders: [{ order_number: "6400685" }],
        });
      },
      role,
    );

    const row = screen.getByRole("row", { name: `Ver detalle de la orden Cashea ${casheaTestOrder.order_number}` });
    return { row, router };
  }

  return { setMobileViewport, stubServices, stubMatchMedia, cleanup, renderCasheaEntry, renderCashea };
}
