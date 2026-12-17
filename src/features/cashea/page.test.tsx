import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuthStore } from "@/features/auth/store/useAuthStore";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { Route as CasheaRoute } from "@/routes/_app/receivables/cashea";
import { cashClosesService } from "@/services/cashClosesService";
import { casheaService } from "@/services/casheaService";
import { exchangeRatesService } from "@/services/exchangeRatesService";
import { productsService } from "@/services/productsService";
import { returnsService } from "@/services/returnsService";
import { transactionsService } from "@/services/transactionsService";
import type { CasheaOrder } from "@/types";
import {
  formatCalendarDateString,
  formatCurrencyVES,
  formatDateForBackend,
  formatDateTime,
  shiftCalendarDate,
} from "@/utils/formatters";
import { resolveCasheaOrderCountFilters, resolveCasheaOrdersFilter } from "./cashea-filters";
import { casheaKeys } from "./hooks/useCasheaQueries";
import { CasheaPage } from "./page";

vi.unmock("@tanstack/react-router");
vi.mock("@/components/ui/calendar", () => ({ Calendar: () => null }));

const order = {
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

const collectedOrder: CasheaOrder = {
  ...order,
  status: "collected",
  collected_at: "2026-11-20T14:00:00Z",
  deposit_id: "deposit-1",
};

const voidedOrder: CasheaOrder = {
  ...order,
  status: "voided",
  voided_at: "2026-11-24T14:00:00Z",
  voided_by: "user-1",
  void_reason: "registration_error",
  void_note: "Registro duplicado",
};

let isMobile = false;

vi.mock("@/services/casheaService", () => ({
  casheaService: {
    getOrder: vi.fn(async () => ({ ...order, activity: { adjustments: [], depositReversals: [] } })),
    getOrders: vi.fn().mockResolvedValue([]),
    getOrdersForCashClose: vi.fn().mockResolvedValue([]),
    getOrderCounts: vi.fn().mockResolvedValue({ pending: 1, collected: 1, voided: 0, all: 2 }),
    getReceivableSummary: vi.fn().mockResolvedValue({
      orders_count: 1,
      total_usd: 50,
      paid_today_usd: 20,
      financed_usd: 30,
      initial_coupon_usd: 0,
      service_fee_usd: 2,
      iva_usd: 0.32,
      islr_usd: 0.04,
      advance_discount_usd: 1.2,
      expected_net_usd: 25,
      oldest_sale_date: "2026-11-12",
    }),
    getSaleTotalUsd: vi.fn().mockResolvedValue(50),
    voidOrder: vi.fn().mockResolvedValue(undefined),
    processReturn: vi.fn().mockResolvedValue({
      return_id: "return-1",
      replacement_sale_id: null,
      credit_usd: 50,
      credit_ves: 4500,
      voided_receivable_usd: 30,
      voided_receivable_ves: 2700,
      cash_delta_usd: -20,
      cash_delta_ves: -1800,
    }),
    getDeposit: vi.fn().mockResolvedValue({
      deposit_date: "2026-11-20",
      expected_net_usd: 25,
      received_ves: 2250,
      cashea_orders: [{ order_number: "6400685" }],
    }),
  },
}));

vi.mock("@/services/transactionsService", () => ({
  transactionsService: { getSaleLines: vi.fn().mockResolvedValue([]) },
}));

vi.mock("@/services/returnsService", () => ({
  returnsService: {
    getByOriginSale: vi.fn().mockResolvedValue([]),
    processReturn: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/services/exchangeRatesService", () => ({
  exchangeRatesService: { getCurrent: vi.fn().mockResolvedValue({ rate: 100 }) },
}));

vi.mock("@/services/productsService", () => ({
  productsService: { getAll: vi.fn().mockResolvedValue([]) },
}));

vi.mock("@/services/cashClosesService", () => ({
  cashClosesService: { getAll: vi.fn().mockResolvedValue([]) },
}));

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

const emptyRangeCountFilters = resolveCasheaOrderCountFilters();

let activeQueryClient: QueryClient | null = null;

beforeAll(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: isMobile && query === "(max-width: 767px)",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

afterEach(() => {
  vi.clearAllMocks();
  isMobile = false;
  activeQueryClient?.clear();
  activeQueryClient = null;
  act(() => {
    useAuthStore.getState().clearAuth();
    useBusinessStore.getState().clear();
  });
});

async function renderCasheaEntry(
  initialEntry: string,
  seedQueryClient?: (queryClient: QueryClient) => void,
  role: "admin" | "employee" = "admin",
) {
  useAuthStore.getState().setAuth({
    id: order.created_by,
    default_business_id: order.business_id,
    email: role === "admin" ? "admin@example.com" : "employee@example.com",
    fullname: role === "admin" ? "Admin" : "Empleado",
    role,
    is_active: true,
    permissions: role === "admin" ? ["operations.use", "cashea.manage"] : ["operations.use"],
    businessIds: [order.business_id],
    created_at: null,
    updated_at: null,
  });
  useBusinessStore.setState({ activeBusinessId: order.business_id });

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
      queryClient.setQueryData(casheaKeys.orderList(order.business_id, activeFilter), [
        { pending: order, collected: collectedOrder, voided: voidedOrder }[status],
      ]);
      queryClient.setQueryData(casheaKeys.orderCounts(order.business_id, emptyRangeCountFilters), {
        pending: 1,
        collected: 1,
        voided: 0,
        all: 2,
      });
      queryClient.setQueryData(
        casheaKeys.receivableSummary(order.business_id, { from: activeFilter.from, to: activeFilter.to }),
        {
          orders_count: 1,
          total_usd: 50,
          paid_today_usd: 20,
          financed_usd: 30,
          initial_coupon_usd: 0,
          service_fee_usd: 2,
          iva_usd: 0.32,
          islr_usd: 0.04,
          advance_discount_usd: 1.2,
          expected_net_usd: 25,
          oldest_sale_date: order.sale_date,
        },
      );
      queryClient.setQueryData(casheaKeys.saleTotal(order.business_id, order.sale_id), 50);
      queryClient.setQueryData(casheaKeys.deposit(order.business_id, "deposit-1"), {
        deposit_date: "2026-11-20",
        expected_net_usd: 25,
        received_ves: 2250,
        cashea_orders: [{ order_number: "6400685" }],
      });
    },
    role,
  );

  const row = screen.getByRole("row", { name: `Ver detalle de la orden Cashea ${order.order_number}` });
  return { row, router };
}

describe("acciones de las órdenes Cashea", () => {
  it.each([
    { action: "Cobrar orden Cashea", dialog: /Cobrar orden Cashea/, status: "pending" },
    { action: "Ajustar orden Cashea", dialog: /Ajustar orden Cashea/, status: "pending" },
    { action: "Anular orden Cashea", dialog: /Anular orden Cashea/, status: "pending" },
    { action: "Revertir depósito de la orden Cashea", dialog: /Revertir depósito Cashea/, status: "collected" },
  ] as const)("abre solo el modal al pulsar $action", async ({ action, dialog, status }) => {
    const { row, router } = await renderCashea(status);
    expect(screen.getByRole("columnheader", { name: "Acciones" })).toBeInTheDocument();

    fireEvent.click(within(row).getByRole("button", { name: `${action} ${order.order_number}` }));

    expect(screen.queryByRole("dialog", { hidden: true })).not.toBeInTheDocument();
    expect(router.state.location.search).toEqual({ status });
    expect(screen.getByRole("alertdialog", { name: dialog })).toBeInTheDocument();
  });

  it("permite cobrar una orden agrupada sin asociarle productos ni operaciones individuales", async () => {
    await renderCasheaEntry(
      "/receivables/cashea?status=pending",
      (client) => {
        client.setQueryData(casheaKeys.orderList(order.business_id, resolveCasheaOrdersFilter({ status: "pending" })), [
          { ...order, sale_id: null },
        ]);
      },
      "admin",
    );
    const row = screen.getByRole("row", { name: `Ver detalle de la orden Cashea ${order.order_number}` });
    expect(within(row).getByRole("button", { name: /Cobrar orden/ })).toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: /Ajustar|Anular|Devolución/ })).not.toBeInTheDocument();
  });

  it("abre el detalle al hacer clic en una celda de la fila", async () => {
    const { row, router } = await renderCashea();
    fireEvent.click(within(row).getByText(order.invoice_number));

    expect(await screen.findByRole("dialog", { name: /6400685/ })).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ status: "pending", orderId: order.id });
  });

  it("ofrece las acciones desde el detalle en móvil", async () => {
    isMobile = true;
    const { row } = await renderCashea();
    expect(screen.queryByRole("columnheader", { name: "Acciones" })).not.toBeInTheDocument();

    fireEvent.click(within(row).getByText(order.invoice_number));
    const detail = await screen.findByRole("dialog", { name: /6400685/ });
    fireEvent.click(within(detail).getByRole("button", { name: "Cobrar orden" }));

    expect(await screen.findByRole("alertdialog", { name: /Cobrar orden Cashea/ })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { hidden: true })).not.toBeInTheDocument();
  });

  it("muestra las órdenes en solo lectura para un empleado sin selección ni acciones administrativas", async () => {
    const { row } = await renderCashea("pending", "employee");

    expect(screen.queryByRole("columnheader", { name: "Acciones" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();

    fireEvent.click(within(row).getByText(order.invoice_number));
    const detail = await screen.findByRole("dialog", { name: /6400685/ });
    expect(within(detail).queryByRole("button", { name: "Cobrar orden" })).not.toBeInTheDocument();
    expect(within(detail).queryByRole("button", { name: "Ajustar" })).not.toBeInTheDocument();
    expect(within(detail).queryByRole("button", { name: "Devolución / Cambio" })).not.toBeInTheDocument();
    expect(within(detail).queryByRole("button", { name: "Anular" })).not.toBeInTheDocument();
  });
});

describe("actividad de la orden Cashea", () => {
  it("muestra y ordena la hora confirmada de una venta agrupada sin perder la fecha de importación", async () => {
    const grouped = {
      ...order,
      sale_id: null,
      order_number: "249344726",
      invoice_number: "0009",
      sale_date: "2026-11-18",
      created_at: "2026-11-18T20:23:00Z",
      attached_at: "2026-12-14T08:39:49Z",
    };
    const earlier = {
      ...order,
      id: "10000000-0000-4000-8000-000000000002",
      sale_date: grouped.sale_date,
      created_at: "2026-11-18T14:24:00Z",
    };
    vi.mocked(casheaService.getOrders).mockResolvedValueOnce([earlier, grouped]);
    vi.mocked(casheaService.getOrder).mockResolvedValueOnce({
      ...grouped,
      activity: { adjustments: [], depositReversals: [] },
    });
    await renderCasheaEntry("/receivables/cashea?status=pending&from=2026-11-16&to=2026-11-22");
    const row = await screen.findByRole("row", { name: /249344726/ });
    expect(screen.getAllByRole("row")[1]).toBe(row);
    expect(within(row).getByText(formatDateTime(grouped.created_at))).toHaveAttribute("dateTime", grouped.created_at);
    fireEvent.click(within(row).getByText("0009"));
    const detail = await screen.findByRole("dialog", { name: /249344726/ });
    expect(within(detail).getByText(formatDateTime(grouped.created_at))).toBeInTheDocument();
    expect(within(detail).getByText(formatDateTime(grouped.attached_at))).toBeInTheDocument();
    expect(within(detail).queryByText(/Se desconocen la hora/)).not.toBeInTheDocument();
  });

  it("reserva la fecha de importación para la actividad y ordena las ventas agrupadas por día de compra", async () => {
    const importedAt = "2026-12-14T08:39:49Z";
    const grouped = {
      ...order,
      invoice_number: "No documentada",
      sale_id: null,
      sale_date: "2026-11-17",
      created_at: importedAt,
      attached_at: importedAt,
    };
    const direct = {
      ...order,
      id: "10000000-0000-4000-8000-000000000002",
      order_number: "6400686",
      invoice_number: "Sin factura",
      sale_date: "2026-11-20",
      created_at: "2026-11-20T15:06:00Z",
    };
    vi.mocked(casheaService.getOrders).mockResolvedValueOnce([grouped, direct]);
    vi.mocked(casheaService.getOrder).mockResolvedValueOnce({
      ...grouped,
      activity: { adjustments: [], depositReversals: [] },
    });
    await renderCasheaEntry("/receivables/cashea?status=pending&from=2026-11-16&to=2026-11-22");
    const row = await screen.findByRole("row", { name: /6400685/ });
    const directRow = screen.getByRole("row", { name: /6400686/ });
    expect(screen.getAllByRole("row").slice(1)).toEqual([directRow, row]);
    expect(within(directRow).getByText("Sin factura")).toBeInTheDocument();
    expect(within(directRow).getByText(formatDateTime(direct.created_at))).toBeInTheDocument();
    expect(within(row).getByText(formatCalendarDateString(grouped.sale_date))).toHaveAttribute(
      "dateTime",
      grouped.sale_date,
    );
    expect(within(row).queryByText(formatDateTime(importedAt))).not.toBeInTheDocument();
    fireEvent.click(within(row).getByText("N.º desconocido"));
    const detail = await screen.findByRole("dialog", { name: /6400685/ });
    expect(within(detail).getByText("Número de factura desconocido")).toBeInTheDocument();
    expect(within(detail).getByText("Orden importada en la reconstrucción histórica")).toBeInTheDocument();
    expect(within(detail).getByText(formatDateTime(importedAt))).toBeInTheDocument();
    expect(within(detail).queryByText("Venta registrada")).not.toBeInTheDocument();
  });

  it("muestra la fecha de venta en la tabla y carga ajustes, asociación y reversiones en el detalle", async () => {
    const attachedAt = "2026-11-19T18:30:00Z";
    const attachedOrder: CasheaOrder = {
      ...order,
      sale_date: "2026-11-12",
      created_at: "2026-11-12T14:00:00Z",
      attached_at: attachedAt,
    };
    const adjustment = { id: "adj-1", created_at: "2026-11-20T10:00:00Z", note: "Corrección de factura" };
    vi.mocked(casheaService.getOrders).mockResolvedValueOnce([attachedOrder]);
    vi.mocked(casheaService.getOrder).mockResolvedValueOnce({
      ...attachedOrder,
      activity: {
        adjustments: [adjustment],
        depositReversals: [
          {
            deposit_id: "old-deposit",
            collected_at: "2026-11-21T14:00:00Z",
            deposit: { reverted_at: "2026-11-22T15:00:00Z", revert_note: "Monto equivocado" },
          },
        ],
      },
    });

    await renderCasheaEntry("/receivables/cashea?status=pending&from=2026-11-10&to=2026-11-19");

    const row = await screen.findByRole("row", {
      name: `Ver detalle de la orden Cashea ${attachedOrder.order_number}`,
    });
    expect(within(row).getByText(formatDateTime(attachedOrder.created_at))).toBeInTheDocument();
    expect(within(row).queryByText(formatDateTime(attachedAt))).not.toBeInTheDocument();

    fireEvent.click(within(row).getByText(attachedOrder.invoice_number));

    const detail = await screen.findByRole("dialog", { name: /6400685/ });
    await within(detail).findByText("Corrección de factura");
    expect(within(detail).getByText("Monto equivocado")).toBeInTheDocument();
    expect(within(detail).getByText("Orden asociada desde Ventas")).toBeInTheDocument();
    expect(within(detail).getByText("Venta registrada")).toBeInTheDocument();
  });
});

describe("orden de la tabla Cashea", () => {
  it("ordena por fecha de venta y usa la hora de los tickets individuales para desempatar", async () => {
    const oldest: CasheaOrder = {
      ...order,
      id: "10000000-0000-4000-8000-000000000010",
      order_number: "6400100",
      sale_date: "2026-11-10",
      created_at: "2026-11-10T14:00:00.157484+00:00",
    };
    const middleEarlierFraction: CasheaOrder = {
      ...order,
      id: "10000000-0000-4000-8000-000000000011",
      order_number: "6400101",
      sale_date: "2026-11-12",
      created_at: "2026-11-12T14:00:00.157484+00:00",
    };
    const middleLaterFraction: CasheaOrder = {
      ...order,
      id: "10000000-0000-4000-8000-000000000012",
      order_number: "6400102",
      sale_date: "2026-11-12",
      created_at: "2026-11-12T14:00:00.2+00:00",
    };
    const newestDifferentOffset: CasheaOrder = {
      ...order,
      id: "10000000-0000-4000-8000-000000000013",
      order_number: "6400103",
      sale_date: "2026-11-15",
      created_at: "2026-11-15T11:30:00-04:00",
    };
    vi.mocked(casheaService.getOrders).mockResolvedValueOnce([
      middleEarlierFraction,
      oldest,
      newestDifferentOffset,
      middleLaterFraction,
    ]);

    await renderCasheaEntry("/receivables/cashea?status=all&from=2026-11-10&to=2026-11-15");

    await screen.findByRole("row", { name: "Ver detalle de la orden Cashea 6400103" });
    const dateHeader = screen.getByRole("columnheader", { name: /Fecha y hora/ });
    expect(dateHeader).toHaveAttribute("aria-sort", "descending");

    const getOrderNumbers = () =>
      screen
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.getAttribute("aria-label"));

    expect(getOrderNumbers()).toEqual([
      "Ver detalle de la orden Cashea 6400103",
      "Ver detalle de la orden Cashea 6400102",
      "Ver detalle de la orden Cashea 6400101",
      "Ver detalle de la orden Cashea 6400100",
    ]);

    fireEvent.click(within(dateHeader).getByRole("button"));
    expect(dateHeader).toHaveAttribute("aria-sort", "ascending");
    expect(getOrderNumbers()).toEqual([
      "Ver detalle de la orden Cashea 6400100",
      "Ver detalle de la orden Cashea 6400101",
      "Ver detalle de la orden Cashea 6400102",
      "Ver detalle de la orden Cashea 6400103",
    ]);

    fireEvent.click(within(dateHeader).getByRole("button"));
    expect(dateHeader).toHaveAttribute("aria-sort", "none");

    fireEvent.click(within(dateHeader).getByRole("button"));
    expect(dateHeader).toHaveAttribute("aria-sort", "descending");
  });
});

describe("barra superior de saldo pendiente Cashea", () => {
  it("consulta el resumen con el rango elegido aunque la pestaña sea Cobradas", async () => {
    vi.mocked(casheaService.getOrders).mockResolvedValueOnce([
      { ...collectedOrder, id: "10000000-0000-4000-8000-000000000021", total_usd: 80.25 },
      { ...collectedOrder, id: "10000000-0000-4000-8000-000000000022", order_number: "6400690", total_usd: 45.75 },
    ]);
    vi.mocked(casheaService.getReceivableSummary).mockResolvedValueOnce({
      orders_count: 3,
      total_usd: 224.5,
      paid_today_usd: 100,
      financed_usd: 120.5,
      initial_coupon_usd: 4,
      service_fee_usd: 8.98,
      iva_usd: 1.44,
      islr_usd: 0.18,
      advance_discount_usd: 4.82,
      expected_net_usd: 109.44,
      oldest_sale_date: "2026-11-11",
    });

    await renderCasheaEntry("/receivables/cashea?status=collected&from=2026-11-10&to=2026-11-15");

    const summary = await screen.findByRole("region", { name: "Resumen de órdenes pendientes Cashea" });
    expect(casheaService.getReceivableSummary).toHaveBeenCalledWith(
      order.business_id,
      { from: "2026-11-10", to: "2026-11-15" },
      expect.any(AbortSignal),
    );
    expect(within(summary).getByText("Ventas totales")).toBeInTheDocument();
    expect(within(summary).getByText("Monto financiado pendiente")).toBeInTheDocument();
    expect(within(summary).getByText("Neto esperado")).toBeInTheDocument();
    expect(within(summary).getByText("Órdenes pendientes")).toBeInTheDocument();
    expect(within(summary).getByText("$126.00")).toBeInTheDocument();
    expect(within(summary).getByText("$120.50")).toBeInTheDocument();
    expect(within(summary).getByText("$109.44")).toBeInTheDocument();
    expect(within(summary).getByText("3")).toBeInTheDocument();

    fireEvent.focus(within(summary).getByRole("button", { name: "Desglose del monto financiado pendiente" }));
    const financedTooltip = await screen.findByRole("tooltip");
    expect(financedTooltip).toHaveTextContent("Órdenes pendientes");
    expect(financedTooltip).toHaveTextContent("$224.50");
    expect(financedTooltip).toHaveTextContent("(-) Inicial");
    expect(financedTooltip).toHaveTextContent("-$100.00");
    expect(financedTooltip).toHaveTextContent("(-) Cupón de cuota inicial");
    expect(financedTooltip).toHaveTextContent("-$4.00");
    expect(financedTooltip).toHaveTextContent("Monto financiado");
    expect(financedTooltip).toHaveTextContent("$120.50");

    fireEvent.blur(within(summary).getByRole("button", { name: "Desglose del monto financiado pendiente" }));
    fireEvent.focus(within(summary).getByRole("button", { name: "Desglose del neto esperado" }));
    const netTooltip = await screen.findByRole("tooltip");
    expect(netTooltip).toHaveTextContent("Monto financiado");
    expect(netTooltip).toHaveTextContent("$120.50");
    expect(netTooltip).toHaveTextContent("(-) Servicios tecnológicos");
    expect(netTooltip).toHaveTextContent("-$10.24");
    expect(netTooltip).toHaveTextContent("Servicios prestados");
    expect(netTooltip).toHaveTextContent("$8.98");
    expect(netTooltip).toHaveTextContent("(+) IVA");
    expect(netTooltip).toHaveTextContent("$1.44");
    expect(netTooltip).toHaveTextContent("(-) ISLR retenido");
    expect(netTooltip).toHaveTextContent("-$0.18");
    expect(netTooltip).toHaveTextContent("(-) Descuento sobre el monto financiado");
    expect(netTooltip).toHaveTextContent("-$4.82");
    expect(netTooltip).toHaveTextContent("(+) Cupón de cuota inicial");
    expect(netTooltip).toHaveTextContent("+$4.00");
    expect(netTooltip).toHaveTextContent("Neto esperado");
    expect(netTooltip).toHaveTextContent("$109.44");
  });

  it("consulta el resumen del periodo por defecto (últimos 30 días) en Cobradas sin rango explícito", async () => {
    const defaultCollectedFilter = resolveCasheaOrdersFilter({ status: "collected" });
    vi.mocked(casheaService.getReceivableSummary).mockResolvedValueOnce({
      orders_count: 0,
      total_usd: 0,
      paid_today_usd: 0,
      financed_usd: 0,
      initial_coupon_usd: 0,
      service_fee_usd: 0,
      iva_usd: 0,
      islr_usd: 0,
      advance_discount_usd: 0,
      expected_net_usd: 0,
      oldest_sale_date: null,
    });

    await renderCasheaEntry("/receivables/cashea?status=collected");

    const summary = await screen.findByRole("region", { name: "Resumen de órdenes pendientes Cashea" });
    expect(casheaService.getReceivableSummary).toHaveBeenCalledWith(
      order.business_id,
      { from: defaultCollectedFilter.from, to: undefined },
      expect.any(AbortSignal),
    );
    expect(within(summary).getAllByText("$0.00")).toHaveLength(3);
    expect(within(summary).getByText("0")).toBeInTheDocument();
    expect(
      within(summary).queryByRole("button", { name: "Desglose del monto financiado pendiente" }),
    ).not.toBeInTheDocument();
    expect(within(summary).queryByRole("button", { name: "Desglose del neto esperado" })).not.toBeInTheDocument();
  });

  it("consulta sin filtro de fechas en Pendientes cuando el periodo mostrado es Cualquier fecha y actualiza Ventas totales al filtrar", async () => {
    const secondPending: CasheaOrder = {
      ...order,
      id: "10000000-0000-4000-8000-000000000023",
      order_number: "6400999",
      invoice_number: "1002",
      total_usd: 75.5,
    };
    vi.mocked(casheaService.getOrders).mockResolvedValueOnce([order, secondPending]);
    vi.mocked(casheaService.getReceivableSummary).mockResolvedValueOnce({
      orders_count: 2,
      total_usd: 125.5,
      paid_today_usd: 65.5,
      financed_usd: 60,
      initial_coupon_usd: 0,
      service_fee_usd: 5.02,
      iva_usd: 0.8,
      islr_usd: 0.1,
      advance_discount_usd: 2.4,
      expected_net_usd: 52,
      oldest_sale_date: "2026-11-12",
    });

    await renderCasheaEntry("/receivables/cashea");

    const summary = await screen.findByRole("region", { name: "Resumen de órdenes pendientes Cashea" });
    expect(casheaService.getReceivableSummary).toHaveBeenCalledWith(
      order.business_id,
      { from: undefined, to: undefined },
      expect.any(AbortSignal),
    );
    expect(within(summary).getByText("$125.50")).toBeInTheDocument();
    expect(within(summary).getByText("$60.00")).toBeInTheDocument();
    expect(within(summary).getByText("$52.00")).toBeInTheDocument();
    expect(within(summary).getByText("2")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("textbox", { name: "Buscar por número de orden o de factura" }), {
      target: { value: "6400999" },
    });
    expect(await within(summary).findByText("$75.50")).toBeInTheDocument();
  });

  it("calcula el resumen desde las órdenes del cierre de caja en modo cashClose sin llamar a la RPC", async () => {
    const olderPending: CasheaOrder = {
      ...order,
      id: "10000000-0000-4000-8000-000000000002",
      order_number: "6400686",
      sale_date: "2026-11-10",
      total_usd: 70,
      financed_usd: 45,
      expected_net_usd: 40,
    };
    const emptySale = { transactions: [] };
    const collectedInLedger = {
      ...collectedOrder,
      id: "10000000-0000-4000-8000-000000000003",
      order_number: "6400687",
      total_usd: 60,
      sale: emptySale,
    };
    vi.mocked(casheaService.getOrdersForCashClose).mockResolvedValueOnce([
      { ...order, sale: emptySale },
      { ...olderPending, sale: emptySale },
      collectedInLedger,
    ]);

    await renderCasheaEntry("/receivables/cashea?status=all&from=2026-11-12&to=2026-11-12&cashClose=day");

    const summary = await screen.findByRole("region", { name: "Resumen de órdenes pendientes Cashea" });
    expect(casheaService.getReceivableSummary).not.toHaveBeenCalled();
    expect(within(summary).getByText("$180.00")).toBeInTheDocument();
    expect(within(summary).getByText("$75.00")).toBeInTheDocument();
    expect(within(summary).getByText("$66.53")).toBeInTheDocument();
    expect(within(summary).getByText("2")).toBeInTheDocument();
  });
});

describe("pie de selección de la tabla Cashea", () => {
  it("no muestra el pie mientras no haya selección y lo muestra solo al seleccionar órdenes", async () => {
    const secondPending: CasheaOrder = {
      ...order,
      id: "10000000-0000-4000-8000-000000000024",
      order_number: "6400700",
      invoice_number: "1002",
      expected_net_usd: 15.5,
    };
    vi.mocked(casheaService.getOrders).mockResolvedValueOnce([order, secondPending]);

    await renderCasheaEntry("/receivables/cashea?status=pending");
    await screen.findByRole("row", { name: `Ver detalle de la orden Cashea ${order.order_number}` });

    expect(document.querySelector('[data-slot="data-table-footer"]')).toBeNull();
    expect(screen.queryByLabelText("Totales de la lista")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Órdenes seleccionadas")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", { name: `Seleccionar la orden Cashea ${order.order_number}` }));

    const footer = screen.getByLabelText("Órdenes seleccionadas");
    expect(footer).toHaveAttribute("data-slot", "data-table-footer");
    expect(footer).toHaveAttribute("data-variant", "selection");
    expect(footer).toHaveTextContent("1 orden seleccionada");
    expect(footer).toHaveTextContent("Neto esperado $26.52");

    fireEvent.click(
      screen.getByRole("checkbox", { name: `Seleccionar la orden Cashea ${secondPending.order_number}` }),
    );

    expect(footer).toHaveTextContent("2 órdenes seleccionadas");
    expect(footer).toHaveTextContent("Neto esperado $53.04");

    fireEvent.click(within(footer).getByRole("button", { name: "Registrar depósito" }));
    expect(await screen.findByRole("alertdialog", { name: /Registrar depósito Cashea/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(within(footer).getAllByRole("button", { name: "Quitar selección" })[0]);

    expect(screen.queryByLabelText("Órdenes seleccionadas")).not.toBeInTheDocument();
    expect(document.querySelector('[data-slot="data-table-footer"]')).toBeNull();
  });

  it("no muestra el pie de tabla para un empleado", async () => {
    await renderCashea("pending", "employee");

    expect(document.querySelector('[data-slot="data-table-footer"]')).toBeNull();
    expect(screen.queryByLabelText("Órdenes seleccionadas")).not.toBeInTheDocument();
  });
});

describe("avisos preventivos en diálogos de Orden Cashea", () => {
  it("muestra Monto financiado, Cupón de cuota inicial y el aviso de Inicial y cierre al anular por Devolución del cliente", async () => {
    const orderWithInitialCoupon: CasheaOrder = {
      ...order,
      total_usd: 100,
      paid_today_usd: 36,
      financed_usd: 60,
      coupon_usd: 4,
      initial_coupon_usd: 4,
    };
    vi.mocked(casheaService.getOrders).mockResolvedValueOnce([orderWithInitialCoupon]);

    await renderCasheaEntry("/receivables/cashea?status=pending");

    const row = await screen.findByRole("row", {
      name: `Ver detalle de la orden Cashea ${orderWithInitialCoupon.order_number}`,
    });
    fireEvent.click(
      within(row).getByRole("button", { name: `Anular orden Cashea ${orderWithInitialCoupon.order_number}` }),
    );

    const dialog = await screen.findByRole("alertdialog", { name: /Anular orden Cashea/ });
    const summary = within(dialog).getByLabelText("Datos de la orden");
    expect(within(summary).getByText("Monto financiado")).toBeInTheDocument();
    expect(within(summary).getByText("$60.00")).toBeInTheDocument();
    expect(within(summary).getByText("Cupón de cuota inicial")).toBeInTheDocument();
    expect(within(summary).getByText("$4.00")).toBeInTheDocument();
    expect(within(summary).queryByText("Por cobrar Cashea")).not.toBeInTheDocument();

    expect(within(dialog).queryByText(/Cierre de caja de hoy/i)).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("radio", { name: /Error de registro/i }));
    expect(within(dialog).queryByText(/Cierre de caja de hoy/i)).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("radio", { name: /Devolución del cliente/i }));
    const notice = within(dialog).getByRole("status");
    expect(notice).toHaveTextContent("$36.00");
    expect(notice).toHaveTextContent(/Inicial/i);
    expect(notice).toHaveTextContent(/Cierre de caja de hoy/i);
  });

  it("al anular por devolución abre el asistente y conserva el rescate con nota obligatoria", async () => {
    const { row } = await renderCashea("pending");
    const openVoid = () =>
      fireEvent.click(within(row).getByRole("button", { name: `Anular orden Cashea ${order.order_number}` }));
    openVoid();

    const dialog = await screen.findByRole("alertdialog", { name: /Anular orden Cashea/ });
    fireEvent.click(within(dialog).getByRole("radio", { name: /Devolución del cliente/i }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Abrir asistente de Devolución / Cambio" }));
    const wizard = await screen.findByRole("dialog", { name: /Devolución \/ Cambio · Orden #6400685/ });
    expect(within(wizard).getByRole("radio", { name: "La orden se canceló en Cashea" })).toBeChecked();
    expect(casheaService.voidOrder).not.toHaveBeenCalled();

    fireEvent.click(within(wizard).getByRole("button", { name: "Cancelar" }));
    openVoid();
    const rescue = await screen.findByRole("alertdialog", { name: /Anular orden Cashea/ });
    fireEvent.click(within(rescue).getByRole("radio", { name: /Devolución del cliente/i }));
    fireEvent.click(
      within(rescue).getByRole("button", {
        name: "Ya registré la devolución o cambio aparte: solo anular orden",
      }),
    );
    const confirm = within(rescue).getByRole("button", { name: "Solo anular orden" });
    const note = within(rescue).getByRole("textbox", { name: "Nota" });
    fireEvent.change(note, { target: { value: "   " } });
    expect(confirm).toBeDisabled();
    fireEvent.change(note, { target: { value: " Cambio registrado por el empleado. " } });
    fireEvent.click(confirm);

    await vi.waitFor(() =>
      expect(casheaService.voidOrder).toHaveBeenCalledExactlyOnceWith(order.business_id, {
        orderId: order.id,
        reason: "customer_return",
        note: "Cambio registrado por el empleado.",
      }),
    );
    expect(casheaService.processReturn).not.toHaveBeenCalled();
    expect(returnsService.processReturn).not.toHaveBeenCalled();
  });

  it("omite Cupón de cuota inicial cuando es cero y muestra Monto financiado sin duplicarlo al anular", async () => {
    const { row } = await renderCashea("pending");

    fireEvent.click(within(row).getByRole("button", { name: `Anular orden Cashea ${order.order_number}` }));

    const dialog = await screen.findByRole("alertdialog", { name: /Anular orden Cashea/ });
    const summary = within(dialog).getByLabelText("Datos de la orden");
    expect(within(summary).queryByText("Cupón de cuota inicial")).not.toBeInTheDocument();
    expect(within(summary).queryByText("Por cobrar Cashea")).not.toBeInTheDocument();
    expect(within(summary).getByText("Monto financiado")).toBeInTheDocument();
    expect(within(summary).getAllByText("$30.00")).toHaveLength(1);
  });

  it("mantiene habilitada la edición al ajustar una orden de fecha pasada y advierte que su Cierre de caja no se recalculará", async () => {
    const today = formatDateForBackend(new Date());
    const pastDate = shiftCalendarDate(today, -3);
    const pastOrder: CasheaOrder = {
      ...order,
      sale_date: pastDate,
      created_at: `${pastDate}T14:00:00Z`,
    };
    vi.mocked(casheaService.getOrders).mockResolvedValueOnce([pastOrder]);

    await renderCasheaEntry("/receivables/cashea?status=pending");

    const row = await screen.findByRole("row", { name: `Ver detalle de la orden Cashea ${pastOrder.order_number}` });
    fireEvent.click(within(row).getByRole("button", { name: `Ajustar orden Cashea ${pastOrder.order_number}` }));

    const dialog = await screen.findByRole("alertdialog", { name: /Ajustar orden Cashea/ });
    expect(within(dialog).getByRole("textbox", { name: /N° de orden/i })).toBeEnabled();
    expect(within(dialog).getByRole("textbox", { name: /Nota/i })).toBeEnabled();
    expect(within(dialog).getByText(/Cierre de caja guardado de esa fecha no se recalculará/i)).toBeInTheDocument();
  });

  it("no muestra la advertencia de cierre histórico al ajustar una orden de hoy", async () => {
    const today = formatDateForBackend(new Date());
    const todayOrder: CasheaOrder = {
      ...order,
      sale_date: today,
      created_at: `${today}T14:00:00Z`,
    };
    vi.mocked(casheaService.getOrders).mockResolvedValueOnce([todayOrder]);

    await renderCasheaEntry("/receivables/cashea?status=pending");

    const row = await screen.findByRole("row", { name: `Ver detalle de la orden Cashea ${todayOrder.order_number}` });
    fireEvent.click(within(row).getByRole("button", { name: `Ajustar orden Cashea ${todayOrder.order_number}` }));

    const dialog = await screen.findByRole("alertdialog", { name: /Ajustar orden Cashea/ });
    expect(within(dialog).queryByText(/no se recalculará/i)).not.toBeInTheDocument();
  });
});

describe("asistente Devolución / Cambio desde Orden Cashea Pendiente", () => {
  it("exige confirmar el estado en Cashea antes de editar y avisa al reabrir tras una Devolución parcial", async () => {
    vi.mocked(transactionsService.getSaleLines).mockResolvedValueOnce([
      {
        id: "tx-partial",
        product_id: "prod-original",
        quantity: 2,
        price_usd: 25,
        products: { code: "ORI-01", description: "Producto original" },
      },
      {
        id: "tx-partial-other-price",
        product_id: "prod-original",
        quantity: 1,
        price_usd: 30,
        products: { code: "ORI-01", description: "Producto original" },
      },
    ]);
    vi.mocked(exchangeRatesService.getCurrent).mockResolvedValueOnce({ rate: 100 } as never);
    vi.mocked(returnsService.getByOriginSale)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "ret-partial", type: "refund", date: "2026-11-13", credit_usd: 33 }]);
    vi.mocked(productsService.getAll).mockResolvedValueOnce([
      {
        id: "prod-added",
        business_id: order.business_id,
        code: "ADD-01",
        description: "Producto agregado",
        price_usd: 8,
        stock: 0,
        active: false,
        created_at: null,
        updated_at: null,
        stagnantSince: null,
        stagnantDays: null,
      },
    ]);
    vi.mocked(cashClosesService.getAll).mockResolvedValueOnce([{ id: "cc-today" } as never]);
    const { row } = await renderCashea("pending", "admin");
    vi.mocked(casheaService.getOrders).mockResolvedValueOnce([order]);

    const launch = { name: `Devolución / Cambio de la orden Cashea ${order.order_number}` };
    fireEvent.click(within(row).getByRole("button", launch));
    const dialog = within(await screen.findByRole("dialog", { name: /Devolución \/ Cambio · Orden/ }));
    expect(dialog.getByRole("radio", { name: "La orden se canceló en Cashea" })).not.toBeChecked();
    expect(dialog.getByRole("button", { name: "Continuar" })).toBeDisabled();
    expect(dialog.queryByText("ORI-01")).not.toBeInTheDocument();

    fireEvent.click(dialog.getByRole("radio", { name: "La orden sigue vigente en Cashea" }));
    fireEvent.click(dialog.getByRole("button", { name: "Continuar" }));
    const input = within(dialog.getByRole("region", { name: "Productos a devolver" }));
    const historicalRow = within(await input.findByRole("row", { name: /Precio histórico.*\$25\.00/ }));
    const otherHistoricalRow = within(input.getByRole("row", { name: /Precio histórico.*\$30\.00/ }));
    expect(dialog.getByRole("button", { name: "Revisar confirmación" })).toBeDisabled();
    fireEvent.click(historicalRow.getByRole("button", { name: "Disminuir cantidad de ORI-01" }));
    fireEvent.click(otherHistoricalRow.getByRole("button", { name: "Quitar ORI-01" }));
    const search = input.getByPlaceholderText("Buscar por código o descripción…");
    fireEvent.focus(search);
    fireEvent.change(search, { target: { value: "ADD-01" } });
    fireEvent.click(await input.findByText("Producto agregado"));
    fireEvent.click(input.getByRole("button", { name: "Agregar" }));
    expect(await input.findByText("Precio catálogo")).toBeInTheDocument();
    fireEvent.change(dialog.getByLabelText("Nota (opcional)"), { target: { value: "Devuelve dos productos" } });
    fireEvent.click(dialog.getByRole("button", { name: "Revisar confirmación" }));

    const cash = dialog.getByLabelText("Movimiento real en caja");
    expect(cash).toHaveTextContent("Tienda devuelve");
    expect(cash).toHaveTextContent("$33.00");
    expect(cash).toHaveTextContent(formatCurrencyVES(3300));
    expect(dialog.queryByText("(-) Monto financiado anulado")).not.toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Confirmar devolución" }));

    expect(await screen.findByRole("status", { name: "Recordatorio de Cierre de caja" })).toBeInTheDocument();
    expect(returnsService.processReturn).toHaveBeenCalledWith(order.business_id, {
      p_origin_sale_id: order.sale_id,
      p_pending_cashea_order_id: order.id,
      p_type: "refund",
      p_returned_items: [
        { product_id: "prod-original", quantity: 1, price_usd: 25, price_ves: 2500 },
        { product_id: "prod-added", quantity: 1, price_usd: 8, price_ves: 800 },
      ],
      p_new_items: null,
      p_exchange_rate: 100,
      p_notes: "Devuelve dos productos",
    });
    expect(casheaService.processReturn).not.toHaveBeenCalled();

    fireEvent.click(await screen.findByRole("button", launch));
    const reopened = within(await screen.findByRole("dialog", { name: /Devolución \/ Cambio · Orden/ }));
    expect(await reopened.findByText(/1 devolución o cambio previo/i)).toBeInTheDocument();
    expect(reopened.getByRole("button", { name: "Continuar" })).toBeDisabled();
  });

  it.each([
    {
      scenario: "igual valor",
      quantity: 1,
      inputPrice: 25,
      outputPrice: 25,
      rate: 100,
      inputVes: 2500,
      outputVes: 2500,
      action: "Sin movimiento en caja",
      usd: "$0.00",
      ves: 0,
    },
    {
      scenario: "mayor valor",
      quantity: 1,
      inputPrice: 25,
      outputPrice: 35,
      rate: 100,
      inputVes: 2500,
      outputVes: 3500,
      action: "Cliente paga",
      usd: "$10.00",
      ves: 1000,
    },
    {
      scenario: "menor valor",
      quantity: 1,
      inputPrice: 25,
      outputPrice: 15,
      rate: 100,
      inputVes: 2500,
      outputVes: 1500,
      action: "Tienda devuelve",
      usd: "$10.00",
      ves: 1000,
    },
    {
      scenario: "igual valor en USD con diferencia de redondeo en bolívares",
      quantity: 2,
      inputPrice: 25.01,
      outputPrice: 50.02,
      rate: 1.2345,
      inputVes: 30.87,
      outputVes: 61.75,
      action: "Cliente paga",
      usd: "$0.00",
      ves: 0.01,
    },
    {
      scenario: "menor valor con redondeo de medio céntimo",
      quantity: 1,
      inputPrice: 5.05,
      outputPrice: 5,
      rate: 100.1,
      inputVes: 505.51,
      outputVes: 500.5,
      action: "Tienda devuelve",
      usd: "$0.05",
      ves: 5.01,
    },
  ])(
    "registra un Cambio de $scenario con Orden Cashea vigente",
    async ({ quantity, inputPrice, outputPrice, rate, inputVes, outputVes, action, usd, ves }) => {
      vi.mocked(transactionsService.getSaleLines).mockResolvedValueOnce([
        {
          id: "tx-live",
          product_id: "prod-original",
          quantity,
          price_usd: inputPrice,
          products: { code: "ORI-01", description: "Producto original" },
        },
      ]);
      vi.mocked(productsService.getAll).mockResolvedValueOnce([
        {
          id: "prod-replacement",
          business_id: order.business_id,
          code: "CAM-01",
          description: "Producto de cambio",
          price_usd: outputPrice,
          stock: 3,
          active: true,
          created_at: null,
          updated_at: null,
          stagnantSince: null,
          stagnantDays: null,
        },
      ]);
      vi.mocked(exchangeRatesService.getCurrent).mockResolvedValueOnce({ rate } as never);

      const { row } = await renderCashea("pending", "admin");
      fireEvent.click(
        within(row).getByRole("button", { name: `Devolución / Cambio de la orden Cashea ${order.order_number}` }),
      );
      const dialogElement = await screen.findByRole("dialog", { name: /Devolución \/ Cambio · Orden/ });
      const dialog = within(dialogElement);
      fireEvent.click(dialog.getByRole("radio", { name: "La orden sigue vigente en Cashea" }));
      fireEvent.click(dialog.getByRole("button", { name: "Continuar" }));
      expect(await dialog.findByText("Precio histórico")).toBeInTheDocument();
      expect(dialog.queryByText(/Ajuste al total de la Orden Cashea/)).not.toBeInTheDocument();

      const output = within(dialog.getByRole("region", { name: "Nueva compra" }));
      const search = output.getByPlaceholderText("Buscar por código o descripción…");
      fireEvent.focus(search);
      fireEvent.change(search, { target: { value: "CAM-01" } });
      fireEvent.click(await output.findByText("Producto de cambio"));
      fireEvent.click(output.getByRole("button", { name: "Agregar" }));
      expect(await output.findByText("Precio catálogo")).toBeInTheDocument();
      fireEvent.click(dialog.getByRole("button", { name: "Revisar confirmación" }));

      const cash = dialog.getByLabelText("Movimiento real en caja");
      expect(cash).toHaveTextContent(action);
      expect(cash).toHaveTextContent(usd);
      expect(cash).toHaveTextContent(formatCurrencyVES(ves));
      expect(dialog.getByText("Nueva compra")).toBeInTheDocument();
      expect(dialog.getByText("Producto de cambio")).toBeInTheDocument();
      fireEvent.click(dialog.getByRole("button", { name: "Confirmar cambio" }));

      await vi.waitFor(() => expect(dialogElement).not.toBeInTheDocument());
      expect(returnsService.processReturn).toHaveBeenCalledExactlyOnceWith(order.business_id, {
        p_origin_sale_id: order.sale_id,
        p_pending_cashea_order_id: order.id,
        p_type: "exchange",
        p_returned_items: [{ product_id: "prod-original", quantity, price_usd: inputPrice, price_ves: inputVes }],
        p_new_items: [{ product_id: "prod-replacement", quantity: 1, price_usd: outputPrice, price_ves: outputVes }],
        p_exchange_rate: rate,
        p_notes: undefined,
      });
      expect(casheaService.processReturn).not.toHaveBeenCalled();
    },
  );

  it("abre el asistente desde la acción de fila y desde el detalle en órdenes Pendientes, y lo oculta en órdenes Cobradas", async () => {
    const { row, router } = await renderCashea("pending", "admin");

    fireEvent.click(
      within(row).getByRole("button", { name: `Devolución / Cambio de la orden Cashea ${order.order_number}` }),
    );
    expect(await screen.findByRole("dialog", { name: /Devolución \/ Cambio · Orden #6400685/ })).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ status: "pending" });

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: /Devolución \/ Cambio · Orden #6400685/ })).not.toBeInTheDocument();

    fireEvent.click(within(row).getByText(order.invoice_number));
    const detail = await screen.findByRole("dialog", { name: /6400685/ });
    fireEvent.click(within(detail).getByRole("button", { name: "Devolución / Cambio" }));
    expect(await screen.findByRole("dialog", { name: /Devolución \/ Cambio · Orden #6400685/ })).toBeInTheDocument();
  });

  it("oculta la acción Devolución / Cambio para órdenes en estado Cobrada en fila y detalle", async () => {
    vi.mocked(casheaService.getOrder).mockResolvedValueOnce({
      ...collectedOrder,
      activity: { adjustments: [], depositReversals: [] },
    });
    const { row } = await renderCashea("collected", "admin");

    expect(
      within(row).queryByRole("button", {
        name: `Devolución / Cambio de la orden Cashea ${collectedOrder.order_number}`,
      }),
    ).not.toBeInTheDocument();

    fireEvent.click(within(row).getByText(collectedOrder.invoice_number));
    const detail = await screen.findByRole("dialog", { name: /6400685/ });
    expect(within(detail).getByRole("button", { name: "Revertir depósito" })).toBeInTheDocument();
    expect(within(detail).queryByRole("button", { name: "Devolución / Cambio" })).not.toBeInTheDocument();
  });

  it("pre-carga precios históricos, permite editar productos sin edición libre de precios y advierte devoluciones previas y alteraciones", async () => {
    vi.mocked(transactionsService.getSaleLines).mockResolvedValue([
      {
        id: "tx-1",
        product_id: "prod-orig",
        quantity: 1,
        price_usd: 50,
        products: { code: "ZAP-01", description: "Deportivo Blanco 40" },
      },
    ]);
    vi.mocked(returnsService.getByOriginSale).mockResolvedValue([
      { id: "ret-prev", type: "exchange", date: "2026-11-13", credit_usd: 25 },
    ]);
    vi.mocked(productsService.getAll).mockResolvedValue([
      {
        id: "prod-orig",
        business_id: order.business_id,
        code: "ZAP-01",
        description: "Deportivo Blanco 40",
        price_usd: 75,
        stock: 4,
        active: true,
        created_at: null,
        updated_at: null,
        stagnantSince: null,
        stagnantDays: null,
      },
      {
        id: "prod-new",
        business_id: order.business_id,
        code: "ZAP-99",
        description: "Casual Café 41",
        price_usd: 40,
        stock: 2,
        active: false,
        created_at: null,
        updated_at: null,
        stagnantSince: null,
        stagnantDays: null,
      },
    ]);

    const { row } = await renderCashea("pending", "admin");
    fireEvent.click(
      within(row).getByRole("button", { name: `Devolución / Cambio de la orden Cashea ${order.order_number}` }),
    );

    const dialog = await screen.findByRole("dialog", { name: /Devolución \/ Cambio · Orden #6400685/ });
    fireEvent.click(within(dialog).getByRole("radio", { name: "La orden se canceló en Cashea" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Continuar" }));
    expect(await within(dialog).findByText("ZAP-01")).toBeInTheDocument();
    expect(within(dialog).getByText("Precio histórico")).toBeInTheDocument();
    expect(within(dialog).getAllByText("$50.00").length).toBeGreaterThanOrEqual(1);
    expect(within(dialog).queryByText("$75.00")).not.toBeInTheDocument();
    expect(within(dialog).getByText(/1 devolución o cambio previo/i)).toBeInTheDocument();

    expect(within(dialog).getAllByRole("spinbutton")).toHaveLength(1);

    const searchInput = within(dialog).getByPlaceholderText("Buscar por código o descripción…");
    fireEvent.focus(searchInput);
    fireEvent.change(searchInput, { target: { value: "ZAP-99" } });
    fireEvent.click(await within(dialog).findByText("Casual Café 41"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Agregar" }));

    expect(await within(dialog).findByText("Precio catálogo")).toBeInTheDocument();
    expect(within(dialog).getAllByText("$40.00")).toHaveLength(2);
    expect(
      within(dialog).getByText(/Modificaste la lista de Productos respecto a la Venta original/i),
    ).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Quitar ZAP-01" }));
    const nextSearchInput = within(dialog).getByPlaceholderText("Buscar por código o descripción…");
    fireEvent.focus(nextSearchInput);
    fireEvent.change(nextSearchInput, { target: { value: "ZAP-01" } });
    fireEvent.click(await within(dialog).findByText("Deportivo Blanco 40"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Agregar" }));

    expect(await within(dialog).findByText("Precio histórico")).toBeInTheDocument();
    expect(within(dialog).getAllByText("$50.00").length).toBeGreaterThanOrEqual(1);
    expect(within(dialog).queryByText("$75.00")).not.toBeInTheDocument();
  });

  it.each([
    ["replace_cash", "Cambio o devolución parcial pagando diferencia de contado", "Cliente paga", "$5.00", 500],
    ["replace_cashea", "Cambio o devolución parcial con una nueva Orden Cashea", "Tienda devuelve", "$10.00", 1000],
  ])("confirma el reemplazo %s con el movimiento real en caja", async (mode, label, action, usd, ves) => {
    vi.mocked(transactionsService.getSaleLines).mockResolvedValueOnce([
      {
        id: "tx-1",
        product_id: "kept",
        quantity: 1,
        price_usd: 25,
        products: { code: "RET-01", description: "Par retenido" },
      },
      {
        id: "tx-2",
        product_id: "returned",
        quantity: 1,
        price_usd: 25,
        products: { code: "DEV-01", description: "Par devuelto" },
      },
    ]);
    vi.mocked(exchangeRatesService.getCurrent).mockResolvedValue({ rate: 100 } as never);
    vi.mocked(cashClosesService.getAll).mockResolvedValue([]);

    const { row } = await renderCashea("pending");
    fireEvent.click(
      within(row).getByRole("button", { name: `Devolución / Cambio de la orden Cashea ${order.order_number}` }),
    );
    const dialog = await screen.findByRole("dialog", { name: /Devolución \/ Cambio · Orden #6400685/ });
    fireEvent.click(within(dialog).getByRole("radio", { name: "La orden se canceló en Cashea" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Continuar" }));
    expect(within(dialog).getByRole("radio", { name: "Devolución total" })).toBeChecked();
    fireEvent.click(within(dialog).getByRole("radio", { name: label }));
    fireEvent.click(await within(dialog).findByRole("button", { name: "Conservar RET-01" }));
    fireEvent.change(within(dialog).getByLabelText("Nota obligatoria"), {
      target: { value: "El cliente conserva un par" },
    });

    const review = within(dialog).getByRole("button", { name: "Revisar confirmación" });
    if (mode === "replace_cashea") {
      expect(review).toBeDisabled();
      const readText = vi.fn().mockResolvedValue("Orden 9900123 Factura F-22 Total $25 Cobrar hoy $10 Financiado $15");
      const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText } });
      try {
        await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Pegar resumen" })));
      } finally {
        if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
        else Reflect.deleteProperty(navigator, "clipboard");
      }
      expect(within(dialog).getByLabelText("Inicial")).toHaveValue("10.00");
    }

    expect(review).toBeEnabled();
    fireEvent.click(review);
    const cashSection = within(dialog).getByLabelText("Movimiento real en caja");
    expect(cashSection).toHaveTextContent(action);
    expect(cashSection).toHaveTextContent(usd);
    expect(cashSection).toHaveTextContent(formatCurrencyVES(ves));
    expect(
      within(dialog).getByText(mode === "replace_cash" ? "Nueva compra" : "Inicial de la nueva orden"),
    ).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar cambio" }));
    const newCashea =
      mode === "replace_cashea"
        ? {
            order_number: "9900123",
            invoice_number: "F-22",
            total_usd: 25,
            paid_today_usd: 10,
            financed_usd: 15,
          }
        : undefined;
    await vi.waitFor(() =>
      expect(casheaService.processReturn).toHaveBeenCalledExactlyOnceWith(order.business_id, {
        orderId: order.id,
        mode,
        exchangeRate: 100,
        note: "El cliente conserva un par",
        useOrderTotalCredit: false,
        returnedItems: [
          { product_id: "kept", quantity: 1 },
          { product_id: "returned", quantity: 1 },
        ],
        newItems: [{ product_id: "kept", quantity: 1, price_usd: 25, price_ves: 2500 }],
        ...(newCashea ? { newCashea } : {}),
      }),
    );
    expect(returnsService.processReturn).not.toHaveBeenCalled();
  });

  it("muestra ajuste visible cuando difiere el total de la Orden Cashea y la Venta y envía useOrderTotalCredit=true", async () => {
    const mismatchOrder: CasheaOrder = {
      ...order,
      total_usd: 89,
      paid_today_usd: 35.6,
      financed_usd: 53.4,
      initial_coupon_usd: 0,
    };
    vi.mocked(casheaService.getOrders).mockResolvedValueOnce([mismatchOrder]);
    vi.mocked(transactionsService.getSaleLines).mockResolvedValue([
      {
        id: "tx-3u",
        product_id: "prod-3u",
        quantity: 3,
        price_usd: 30,
        products: { code: "U3-01", description: "Zapato Tres Unidades" },
      },
    ]);
    vi.mocked(exchangeRatesService.getCurrent).mockResolvedValue({ rate: 100 } as never);
    vi.mocked(cashClosesService.getAll).mockResolvedValue([]);

    const { queryClient } = await renderCasheaEntry("/receivables/cashea?status=pending");
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const row = await screen.findByRole("row", {
      name: `Ver detalle de la orden Cashea ${mismatchOrder.order_number}`,
    });
    fireEvent.click(
      within(row).getByRole("button", { name: `Devolución / Cambio de la orden Cashea ${mismatchOrder.order_number}` }),
    );

    const dialog = await screen.findByRole("dialog", { name: /Devolución \/ Cambio · Orden #6400685/ });
    fireEvent.click(within(dialog).getByRole("radio", { name: "La orden se canceló en Cashea" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Continuar" }));
    expect(await within(dialog).findByText(/difiere del total de los Productos de la Venta/i)).toBeInTheDocument();
    expect(within(dialog).getByText("-$1.00")).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText("Nota obligatoria"), {
      target: { value: "Cliente devolvió las 3 unidades" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar confirmación" }));

    const cashSection = within(dialog).getByLabelText("Movimiento real en caja");
    expect(cashSection).toHaveTextContent("Tienda devuelve");
    expect(cashSection).toHaveTextContent("$35.60");
    expect(cashSection).toHaveTextContent(formatCurrencyVES(3560));
    expect(within(dialog).getByText("Valor de lo devuelto")).toBeInTheDocument();
    expect(within(dialog).getByText("Ajuste al total de la orden")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar devolución" }));

    await vi.waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /Devolución \/ Cambio · Orden #6400685/ })).not.toBeInTheDocument();
    });

    expect(casheaService.processReturn).toHaveBeenCalledWith(order.business_id, {
      orderId: mismatchOrder.id,
      mode: "full_refund",
      returnedItems: [{ product_id: "prod-3u", quantity: 3 }],
      exchangeRate: 100,
      note: "Cliente devolvió las 3 unidades",
      useOrderTotalCredit: true,
    });

    const invalidatedRoots = invalidateSpy.mock.calls.map((call) => call[0]?.queryKey?.[0]);
    expect(invalidatedRoots).toEqual(
      expect.arrayContaining([
        "cashea",
        "returns",
        "transactions",
        "products",
        "movements",
        "cash-closes",
        "dashboard",
      ]),
    );

    expect(screen.queryByRole("status", { name: "Recordatorio de Cierre de caja" })).not.toBeInTheDocument();
  });

  it("destaca la Inicial contemplando Cupón de cuota inicial y muestra recordatorio con enlace directo a Cierres de caja si hoy tiene cierre guardado", async () => {
    const couponOrder: CasheaOrder = {
      ...order,
      total_usd: 100,
      paid_today_usd: 36,
      financed_usd: 60,
      coupon_usd: 10,
      initial_coupon_usd: 4,
    };
    vi.mocked(casheaService.getOrders).mockResolvedValueOnce([couponOrder]);
    vi.mocked(transactionsService.getSaleLines).mockResolvedValue([
      {
        id: "tx-c1",
        product_id: "prod-c1",
        quantity: 1,
        price_usd: 100,
        products: { code: "CUP-01", description: "Zapato con Cupón" },
      },
    ]);
    vi.mocked(exchangeRatesService.getCurrent).mockResolvedValue({ rate: 50 } as never);
    vi.mocked(cashClosesService.getAll).mockResolvedValue([{ id: "cc-today" } as never]);

    const { router } = await renderCasheaEntry("/receivables/cashea?status=pending");

    const row = await screen.findByRole("row", { name: `Ver detalle de la orden Cashea ${couponOrder.order_number}` });
    fireEvent.click(
      within(row).getByRole("button", { name: `Devolución / Cambio de la orden Cashea ${couponOrder.order_number}` }),
    );

    const dialog = await screen.findByRole("dialog", { name: /Devolución \/ Cambio · Orden #6400685/ });
    fireEvent.click(within(dialog).getByRole("radio", { name: "La orden se canceló en Cashea" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Continuar" }));
    expect(await within(dialog).findByText("CUP-01")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Nota obligatoria"), {
      target: { value: "Devolución total con cupón" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revisar confirmación" }));

    const cashSection = within(dialog).getByLabelText("Movimiento real en caja");
    expect(cashSection).toHaveTextContent("Tienda devuelve");
    expect(cashSection).toHaveTextContent("$36.00");
    expect(cashSection).toHaveTextContent(formatCurrencyVES(1800));
    expect(cashSection).toHaveTextContent("(-) Cupón de cuota inicial anulado");
    expect(cashSection).toHaveTextContent("-$4.00");
    expect(within(dialog).getByText(/Hoy ya tiene un Cierre de caja guardado/i)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar devolución" }));

    const reminder = await screen.findByRole("status", { name: "Recordatorio de Cierre de caja" });
    const link = within(reminder).getByRole("link", { name: "Ir a Cierres de caja" });
    expect(link).toHaveAttribute("href", "/cash-closes");

    fireEvent.click(link);
    expect(await screen.findByText("Página Cierres de caja")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/cash-closes");
  });

  it("muestra Productos a devolver en solo lectura por defecto y oculta Conservar en órdenes de una unidad, habilitando edición bajo demanda", async () => {
    vi.mocked(transactionsService.getSaleLines).mockResolvedValueOnce([
      {
        id: "tx-single",
        product_id: "prod-single",
        quantity: 1,
        price_usd: 50,
        products: { code: "UNI-01", description: "Zapato Único 41" },
      },
    ]);
    vi.mocked(returnsService.getByOriginSale).mockResolvedValueOnce([]);
    vi.mocked(exchangeRatesService.getCurrent).mockResolvedValueOnce({ rate: 100 } as never);

    const { row } = await renderCashea("pending");
    fireEvent.click(
      within(row).getByRole("button", { name: `Devolución / Cambio de la orden Cashea ${order.order_number}` }),
    );

    const dialog = await screen.findByRole("dialog", { name: /Devolución \/ Cambio · Orden #6400685/ });
    fireEvent.click(within(dialog).getByRole("radio", { name: "La orden se canceló en Cashea" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Continuar" }));

    const returnedRegion = within(await within(dialog).findByRole("region", { name: "Productos a devolver" }));
    expect(await returnedRegion.findByText("UNI-01")).toBeInTheDocument();
    expect(returnedRegion.queryByRole("button", { name: /Aumentar cantidad/i })).not.toBeInTheDocument();
    expect(returnedRegion.queryByRole("button", { name: /Disminuir cantidad/i })).not.toBeInTheDocument();
    expect(returnedRegion.queryByRole("button", { name: /Quitar/i })).not.toBeInTheDocument();
    expect(returnedRegion.queryByPlaceholderText("Buscar por código o descripción…")).not.toBeInTheDocument();

    fireEvent.click(
      within(dialog).getByRole("radio", { name: "Cambio o devolución parcial pagando diferencia de contado" }),
    );
    expect(returnedRegion.queryByRole("button", { name: /Conservar/i })).not.toBeInTheDocument();
    const newSaleRegion = within(within(dialog).getByRole("region", { name: "Nueva compra" }));
    expect(newSaleRegion.getByPlaceholderText("Buscar por código o descripción…")).toBeInTheDocument();

    fireEvent.click(returnedRegion.getByRole("button", { name: "Editar productos a devolver" }));
    expect(returnedRegion.getByRole("button", { name: "Aumentar cantidad de UNI-01" })).toBeInTheDocument();
    expect(returnedRegion.getByRole("button", { name: "Quitar UNI-01" })).toBeInTheDocument();
    expect(returnedRegion.getByPlaceholderText("Buscar por código o descripción…")).toBeInTheDocument();
  });
});
