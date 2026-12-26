import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useBusinessStore } from "@/features/business";
import { CasheaPage } from "@/features/cashea/page";
import { TransactionsPage } from "@/features/transactions/page";
import { Route as CasheaRoute } from "@/routes/_app/receivables/cashea";
import { Route as ReturnsRoute } from "@/routes/_app/returns";
import { Route as TransactionsRoute } from "@/routes/_app/transactions";
import { casheaService } from "@/services/cashea-service";
import { transactionsService } from "@/services/transactions-service";
import type { CasheaOrder, ReturnWithRelations, SaleRecord } from "@/types";
import { ReturnsPage } from "./page";

vi.unmock("@tanstack/react-router");
const { fetchReturns } = vi.hoisted(() => ({ fetchReturns: vi.fn<typeof fetch>() }));
vi.mock("@/lib/supabase", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return {
    supabase: createClient("http://supabase.test", "test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fetchReturns },
    }),
  };
});

const BUSINESS_ID = "business-1";
const ORDER_ID = "10000000-0000-4000-8000-000000000001";
const SALE_ID = "10000000-0000-4000-8000-000000000002";
const DATE = "2026-07-05";

const canceledOrder: CasheaOrder = {
  id: ORDER_ID,
  business_id: BUSINESS_ID,
  sale_id: "original-sale",
  sale_date: DATE,
  order_number: "6400685",
  invoice_number: "1001",
  status: "voided",
  exchange_rate: 90,
  total_usd: 50,
  paid_today_usd: 20,
  financed_usd: 25,
  coupon_usd: 5,
  initial_coupon_usd: 5,
  expected_net_usd: 25,
  advance_fee_pct: 4,
  advance_discount_usd: 1,
  service_fee_pct: 4,
  iva_pct: 16,
  islr_pct: 2,
  attached_at: null,
  created_at: `${DATE}T13:00:00Z`,
  created_by: "user-1",
  collected_at: null,
  deposit_id: null,
  voided_at: `${DATE}T14:00:00Z`,
  voided_by: "user-1",
  void_reason: "customer_return",
  void_note: "Cancelada en Cashea",
  void_exchange_rate: 100,
};

const replacementSaleRecord: SaleRecord = {
  id: `sale:${SALE_ID}`,
  business_id: BUSINESS_ID,
  sale_id: SALE_ID,
  source_kind: "sale",
  user_id: "user-1",
  seller_fullname: "María",
  date: DATE,
  time: "10:00:00",
  created_at: `${DATE}T14:00:00Z`,
  exchange_rate: 100,
  line_count: 1,
  quantity: 1,
  total_usd: 60,
  total_ves: 6000,
  products_total_usd: 60,
  products_total_ves: 6000,
  surcharge_usd: 0,
  surcharge_ves: 0,
  lines: [
    {
      id: "replacement-line",
      product_id: "product-2",
      quantity: 1,
      price_usd: 60,
      price_ves: 6000,
      total_usd: 60,
      total_ves: 6000,
      products: { code: "FC-02", description: "Zapato nuevo" },
    },
  ],
  cashea_order: null,
  linked_return: { id: "return-1", date: DATE, kind: "replacement" },
};

const record: Omit<ReturnWithRelations, "replacement_sale"> = {
  id: "return-1",
  business_id: BUSINESS_ID,
  user_id: "user-1",
  type: "refund",
  credit_usd: 50,
  credit_ves: 5000,
  difference_usd: -50,
  difference_ves: -5000,
  exchange_rate: 100,
  date: DATE,
  time: "10:00:00",
  created_at: `${DATE}T14:00:00Z`,
  notes: null,
  users: { fullname: "María" },
  origin_sale_id: "original-sale",
  origin_cashea_order_id: ORDER_ID,
  replacement_sale_id: SALE_ID,
  origin_cashea_order: canceledOrder,
  return_items: [
    {
      id: "return-item-1",
      business_id: BUSINESS_ID,
      return_id: "return-1",
      product_id: "product-1",
      quantity: 2,
      price_usd: 22.5,
      price_ves: 2250,
      products: { code: "FC-01", description: "Zapato devuelto" },
    },
  ],
  transactions: [],
};

let queryClient: QueryClient | undefined;

afterEach(() => {
  queryClient?.clear();
  act(() => useBusinessStore.getState().clear());
  vi.resetAllMocks();
});

it("audita el impacto en caja, el ajuste y los enlaces cruzados de una devolución Cashea", async () => {
  useBusinessStore.setState({ userId: "user-1", activeBusinessId: BUSINESS_ID });
  fetchReturns.mockImplementation(async () =>
    Response.json([
      {
        ...record,
        origin_sale: { id: "original-sale", date: DATE, cashea_orders: [] },
        replacement_sale: {
          id: SALE_ID,
          date: DATE,
          transactions: [
            {
              id: "replacement-line",
              quantity: 1,
              total_usd: 60,
              total_ves: 6000,
              products: { code: "FC-02", description: "Zapato nuevo" },
            },
          ],
          cashea_orders: [
            {
              id: "replacement-order",
              order_number: "6400686",
              status: "pending",
              void_reason: null,
              paid_today_usd: 45,
              exchange_rate: 100,
              cashea_order_adjustments: [{ previous_paid_today_usd: 30 }],
            },
          ],
        },
      },
    ]),
  );
  vi.spyOn(casheaService, "getOrder").mockResolvedValue(canceledOrder);
  vi.spyOn(casheaService, "getOrderCounts").mockResolvedValue({ all: 1, voided: 1, pending: 0, collected: 0 });
  vi.spyOn(casheaService, "getReceivableSummary").mockResolvedValue({
    orders_count: 0,
    total_usd: 0,
    paid_today_usd: 0,
    financed_usd: 0,
    initial_coupon_usd: 0,
    expected_net_usd: 0,
    service_fee_usd: 0,
    advance_discount_usd: 0,
    iva_usd: 0,
    islr_usd: 0,
    oldest_sale_date: null,
  });
  vi.spyOn(transactionsService, "getAll").mockResolvedValue([replacementSaleRecord]);
  vi.spyOn(transactionsService, "getSummary").mockResolvedValue({ salesCount: 1, netUsd: 50, netVes: 5_000 });
  vi.spyOn(transactionsService, "getSaleLines").mockResolvedValue([]);
  const root = createRootRoute();
  const app = createRoute({ getParentRoute: () => root, id: "_app" });
  const returns = createRoute({
    getParentRoute: () => app,
    path: "/returns",
    validateSearch: ReturnsRoute.options.validateSearch,
    component: ReturnsPage,
  });
  const cashea = createRoute({
    getParentRoute: () => app,
    path: "/receivables/cashea",
    validateSearch: CasheaRoute.options.validateSearch,
    component: CasheaPage,
  });
  const transactions = createRoute({
    getParentRoute: () => app,
    path: "/transactions",
    validateSearch: TransactionsRoute.options.validateSearch,
    component: TransactionsPage,
  });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([returns, cashea, transactions])]),
    history: createMemoryHistory({ initialEntries: [`/returns?from=${DATE}&to=${DATE}`] }),
  });
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await router.load();
  const client = queryClient;
  await act(async () => {
    render(
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </QueryClientProvider>,
    );
  });

  const row = await screen.findByRole("row", { name: /Expandir detalles de Cambio/ });
  const [request] = fetchReturns.mock.calls[0];
  const params = new URL(String(request)).searchParams;
  expect(params.get("business_id")).toBe(`eq.${BUSINESS_ID}`);
  expect(params.get("replacement_sale.cashea_orders.attached_at")).toBe("is.null");
  expect(params.get("replacement_sale.cashea_orders.cashea_order_adjustments.order")).toBe("created_at.asc");
  expect(params.get("replacement_sale.cashea_orders.cashea_order_adjustments.limit")).toBe("1");
  expect(within(row).getByText("Cambio")).toBeVisible();
  expect(within(row).getByRole("link", { name: "Ver orden Cashea 6400685 (Anulada por devolución)" })).toBeVisible();
  expect(within(row).getByText("2")).toBeVisible();
  expect(within(row).getByText("1")).toBeVisible();
  expect(within(row).getByText("Cliente paga")).toBeVisible();
  expect(within(row).getByText("$10.00")).toBeVisible();
  expect(within(row).getByText("1.000,00 Bs.")).toBeVisible();
  fireEvent.click(row);

  const detail = screen.getByRole("region", { name: "Movimientos y resumen de la devolución" });
  expect(within(detail).getByText("FC-02")).toBeVisible();
  expect(within(detail).getByText("Valor de lo devuelto")).toBeVisible();
  expect(within(detail).getAllByText("$45.00")).toHaveLength(2);
  expect(within(detail).getByText("Monto financiado anulado")).toBeVisible();
  expect(within(detail).getByText("$25.00")).toBeVisible();
  expect(within(detail).getByText("Cupón de cuota inicial")).toBeVisible();
  expect(within(detail).getByText("Inicial nueva orden Cashea")).toBeVisible();
  expect(within(detail).getByText("$30.00")).toBeVisible();
  expect(within(detail).getByText("Resultado")).toBeVisible();
  expect(within(detail).getByText("$10.00")).toBeVisible();
  expect(within(detail).getByText("Ajuste al total de la orden")).toBeVisible();
  expect(within(detail).getByText("Crédito registrado")).toBeVisible();
  expect(within(detail).getByText("$50.00")).toBeVisible();
  expect(screen.getByRole("link", { name: "Nueva orden Cashea #6400686" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Venta original" })).toBeVisible();
  await act(async () => fireEvent.click(screen.getByRole("link", { name: "Orden Cashea anulada #6400685" })));
  const orderSheet = await screen.findByRole("dialog", { name: /6400685/ });
  expect(within(orderSheet).getByText("Anulada")).toBeVisible();
  expect(casheaService.getOrder).toHaveBeenCalledWith(BUSINESS_ID, ORDER_ID, expect.any(AbortSignal));

  act(() => router.history.back());
  fireEvent.click(await screen.findByRole("row", { name: /Expandir detalles de Cambio/ }));

  await act(async () => fireEvent.click(screen.getByRole("link", { name: "Venta de reemplazo" })));
  expect(router.state.location.pathname).toBe("/transactions");
  expect(router.state.location.search).toEqual({ from: DATE, to: DATE, saleId: SALE_ID });
  expect(await screen.findByText("FC-02")).toBeVisible();
  expect(transactionsService.getAll).toHaveBeenCalledWith(BUSINESS_ID, { from: DATE, to: DATE, saleId: SALE_ID });
});
