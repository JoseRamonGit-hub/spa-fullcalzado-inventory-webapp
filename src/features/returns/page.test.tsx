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
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { TransactionsPage } from "@/features/transactions/page";
import { Route as CasheaRoute } from "@/routes/_app/receivables/cashea";
import { Route as ReturnsRoute } from "@/routes/_app/returns";
import { Route as TransactionsRoute } from "@/routes/_app/transactions";
import { returnsService } from "@/services/returnsService";
import { transactionsService } from "@/services/transactionsService";
import type { ReturnWithRelations, TransactionWithRelations } from "@/types";
import { ReturnsPage } from "./page";

vi.unmock("@tanstack/react-router");
vi.mock("@/components/ui/calendar", () => ({ Calendar: () => null }));
vi.mock("@/services/returnsService", () => ({ returnsService: { getAll: vi.fn() } }));
vi.mock("@/services/transactionsService", () => ({ transactionsService: { getAll: vi.fn(), getSummary: vi.fn() } }));

const BUSINESS_ID = "business-1";
const ORDER_ID = "10000000-0000-4000-8000-000000000001";
const SALE_ID = "10000000-0000-4000-8000-000000000002";
const DATE = "2026-07-05";

const replacementLine: TransactionWithRelations = {
  id: "replacement-line",
  business_id: BUSINESS_ID,
  user_id: "user-1",
  product_id: "product-2",
  return_id: null,
  sale_id: SALE_ID,
  quantity: 1,
  price_usd: 60,
  price_ves: 6000,
  total_usd: 60,
  total_ves: 6000,
  exchange_rate: 100,
  date: DATE,
  time: "10:00:00",
  created_at: `${DATE}T14:00:00Z`,
  products: { code: "FC-02", description: "Zapato nuevo" },
  users: { fullname: "María" },
  sales: { cashea_orders: [] },
};

const record: ReturnWithRelations = {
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
  origin_cashea_order: {
    id: ORDER_ID,
    order_number: "6400685",
    total_usd: 50,
    paid_today_usd: 20,
    financed_usd: 25,
    initial_coupon_usd: 5,
    void_exchange_rate: 100,
  },
  replacement_sale: { id: SALE_ID, date: DATE, total_usd: 60, total_ves: 6000, cashea_order: null },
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
  vi.mocked(returnsService.getAll).mockResolvedValue([record]);
  vi.mocked(transactionsService.getAll).mockResolvedValue([replacementLine]);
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

  const row = await screen.findByRole("row", { name: /Expandir detalles de Devolución/ });
  expect(within(row).getByText("Cliente paga")).toBeVisible();
  expect(within(row).getByText("$40.00")).toBeVisible();
  expect(within(row).getByText("4.000,00 Bs.")).toBeVisible();
  fireEvent.click(row);

  const detail = screen.getByRole("region", { name: "Movimientos y resumen de la devolución" });
  expect(within(detail).getByText("Crédito bruto de Productos")).toBeVisible();
  expect(within(detail).getAllByText("$45.00")).toHaveLength(2);
  expect(within(detail).getByText("Movimiento en caja")).toBeVisible();
  expect(within(detail).getByText("$40.00")).toBeVisible();
  expect(within(detail).getByText("Ajuste al total de la Orden Cashea")).toBeVisible();
  expect(within(detail).getByText("$5.00")).toBeVisible();
  expect(within(detail).getByText("Crédito registrado")).toBeVisible();
  expect(within(detail).getByText("$50.00")).toBeVisible();
  expect(screen.getByRole("link", { name: "Orden Cashea anulada #6400685" })).toHaveAttribute(
    "href",
    `/receivables/cashea?orderId=${ORDER_ID}&onlyOrder=true`,
  );

  await act(async () => fireEvent.click(screen.getByRole("link", { name: "Venta de reemplazo" })));
  expect(router.state.location.pathname).toBe("/transactions");
  expect(router.state.location.search).toEqual({ from: DATE, to: DATE, saleId: SALE_ID });
  expect(await screen.findByText("FC-02")).toBeVisible();
  expect(transactionsService.getAll).toHaveBeenCalledWith(BUSINESS_ID, { from: DATE, to: DATE, saleId: SALE_ID });
});
