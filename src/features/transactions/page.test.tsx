import { useAuthStore } from "@/features/auth";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useBusinessStore } from "@/features/business";
import { Route as TransactionsRoute } from "@/routes/_app/transactions";
import { transactionsService } from "@/services/transactions-service";
import type { SalesSummaryMetrics, TransactionWithRelations } from "@/types";
import { formatDateForBackend } from "@/utils/formatters";
import { TransactionsPage } from "./page";

vi.unmock("@tanstack/react-router");
vi.mock("@/components/ui/calendar", () => ({ Calendar: () => null }));

vi.mock("@/services/transactions-service", () => ({
  transactionsService: {
    getAll: vi.fn(),
    getSummary: vi.fn(),
    getSaleLines: vi.fn().mockResolvedValue([]),
  },
}));

const BUSINESS_ID = "business-1";

function makeTransaction(overrides: Partial<TransactionWithRelations> = {}): TransactionWithRelations {
  return {
    id: "line-1",
    business_id: BUSINESS_ID,
    sale_id: "sale-1",
    return_id: null,
    product_id: "product-1",
    quantity: 1,
    price_usd: 50,
    price_ves: 4_500,
    total_usd: 50,
    total_ves: 4_500,
    exchange_rate: 90,
    user_id: "user-1",
    date: formatDateForBackend(new Date()),
    time: "10:00:00",
    created_at: "2026-12-06T14:00:00Z",
    products: { code: "FC-01", description: "Zapato clásico" },
    users: { fullname: "Cajero" },
    sales: { cashea_orders: [] },
    ...overrides,
  };
}

let activeQueryClient: QueryClient | null = null;

afterEach(() => {
  activeQueryClient?.clear();
  activeQueryClient = null;
  act(() => useBusinessStore.getState().clear());
  act(() => useAuthStore.getState().clearAuth());
  vi.clearAllMocks();
});

async function renderTransactionsPage(initialPath = "/transactions") {
  useAuthStore.getState().setAuth({
    id: "user-1",
    email: "cajero@example.com",
    fullname: "Cajero",
    role: "employee",
    is_active: true,
    created_at: null,
    updated_at: null,
    default_business_id: BUSINESS_ID,
    permissions: ["operations.use"],
    businessIds: [BUSINESS_ID],
  });
  useBusinessStore.setState({
    userId: "user-1",
    activeBusinessId: BUSINESS_ID,
    selectedBusinessByUser: {},
  });

  const root = createRootRoute();
  const app = createRoute({ getParentRoute: () => root, id: "_app" });
  const transactions = createRoute({
    getParentRoute: () => app,
    path: "/transactions",
    validateSearch: TransactionsRoute.options.validateSearch,
    component: TransactionsPage,
  });
  const history = createMemoryHistory({ initialEntries: [initialPath] });
  const router = createRouter({ routeTree: root.addChildren([app.addChildren([transactions])]), history });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  activeQueryClient = queryClient;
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

  return { router, history };
}

describe("TransactionsPage", () => {
  it("muestra la cabecera estándar con filtro 'Día de hoy', KPI dinámicos y sin barras ni encabezados redundantes", async () => {
    const todaySummary: SalesSummaryMetrics = { salesCount: 39, netUsd: 864.6, netVes: 810_130.2 };
    vi.mocked(transactionsService.getAll).mockResolvedValue([makeTransaction()]);
    vi.mocked(transactionsService.getSummary).mockResolvedValue(todaySummary);

    await renderTransactionsPage();

    const header = screen.getByRole("banner");
    expect(within(header).getByRole("heading", { name: "Ventas" })).toBeInTheDocument();
    expect(within(header).getByRole("button", { name: /Día de hoy/ })).toBeInTheDocument();

    expect(screen.queryByText("Ventas de hoy")).not.toBeInTheDocument();
    expect(screen.queryByText("Historial de ventas")).not.toBeInTheDocument();

    const summary = await screen.findByRole("region", { name: "Resumen de ventas" });
    expect(within(summary).getByText("39")).toBeInTheDocument();
    expect(within(summary).getByText("$864.60")).toBeInTheDocument();
    expect(within(summary).getByText("810.130,20 Bs.")).toBeInTheDocument();
    expect(transactionsService.getAll).toHaveBeenCalledWith(BUSINESS_ID, { from: undefined, to: undefined });
    expect(transactionsService.getSummary).toHaveBeenCalledWith(BUSINESS_ID, { from: undefined, to: undefined });
  });

  it("actualiza los KPI y la tabla al cambiar el rango de fechas y vuelve a 'Día de hoy' al limpiar", async () => {
    const rangeSummary: SalesSummaryMetrics = { salesCount: 5, netUsd: 210, netVes: 18_900 };
    const todaySummary: SalesSummaryMetrics = { salesCount: 1, netUsd: 50, netVes: 4_500 };

    vi.mocked(transactionsService.getAll).mockResolvedValue([]);
    vi.mocked(transactionsService.getSummary).mockImplementation(async (_businessId, range) =>
      range?.from ? rangeSummary : todaySummary,
    );

    const { router } = await renderTransactionsPage("/transactions?from=2026-11-01&to=2026-11-05");

    const summary = await screen.findByRole("region", { name: "Resumen de ventas" });
    expect(within(summary).getByText("5")).toBeInTheDocument();
    expect(within(summary).getByText("$210.00")).toBeInTheDocument();
    expect(within(summary).getByText("18.900,00 Bs.")).toBeInTheDocument();
    expect(screen.getByText("No hay ventas registradas en el rango seleccionado.")).toBeInTheDocument();
    expect(transactionsService.getSummary).toHaveBeenCalledWith(BUSINESS_ID, {
      from: "2026-11-01",
      to: "2026-11-05",
    });

    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtro de fecha" }));

    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(await screen.findByText("$50.00")).toBeInTheDocument();
    const updatedSummary = screen.getByRole("region", { name: "Resumen de ventas" });
    expect(within(updatedSummary).getByText("1")).toBeInTheDocument();
    expect(within(updatedSummary).getByText("$50.00")).toBeInTheDocument();
    expect(within(updatedSummary).getByText("4.500,00 Bs.")).toBeInTheDocument();
    expect(screen.getByText("No hay ventas registradas hoy.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Día de hoy/ })).toBeInTheDocument();
  });

  it("muestra '—' en las métricas cuando falla la carga del resumen", async () => {
    vi.mocked(transactionsService.getAll).mockResolvedValue([]);
    vi.mocked(transactionsService.getSummary).mockRejectedValue(new Error("Fallo temporal"));

    await renderTransactionsPage();

    const summary = await screen.findByRole("region", { name: "Resumen de ventas" });
    expect(within(summary).getAllByText("—")).toHaveLength(3);
  });

  it("oculta «Asociar orden Cashea» cuando la orden previa se anuló por devolución del cliente y la mantiene tras error de registro", async () => {
    vi.mocked(transactionsService.getAll).mockResolvedValue([
      makeTransaction({
        id: "line-return",
        sale_id: "sale-return",
        products: { code: "FC-DEV", description: "Venta con devolución Cashea" },
        sales: {
          cashea_orders: [{ id: "ord-1", order_number: "6400701", status: "voided", void_reason: "customer_return" }],
        },
      }),
      makeTransaction({
        id: "line-error",
        sale_id: "sale-error",
        products: { code: "FC-ERR", description: "Venta con error de registro" },
        sales: {
          cashea_orders: [
            { id: "ord-2", order_number: "6400702", status: "voided", void_reason: "registration_error" },
          ],
        },
      }),
    ]);
    vi.mocked(transactionsService.getSummary).mockResolvedValue({ salesCount: 2, netUsd: 100, netVes: 9_000 });

    await renderTransactionsPage();

    const returnRow = (await screen.findByText("FC-DEV")).closest("tr");
    const errorRow = screen.getByText("FC-ERR").closest("tr");
    expect(returnRow).not.toBeNull();
    expect(errorRow).not.toBeNull();
    expect(within(returnRow!).queryByRole("button", { name: "Asociar orden Cashea" })).not.toBeInTheDocument();
    expect(within(errorRow!).getByRole("button", { name: "Asociar orden Cashea" })).toBeInTheDocument();
  });

  it("ofrece desglose de Total producido cuando existen montos financiados Cashea o devoluciones", async () => {
    vi.mocked(transactionsService.getAll).mockResolvedValue([makeTransaction()]);
    vi.mocked(transactionsService.getSummary).mockResolvedValue({
      salesCount: 1,
      totalUsd: 100,
      totalVes: 9_000,
      returnsCreditUsd: 0,
      returnsCreditVes: 0,
      casheaReceivableUsd: 60,
      casheaReceivableVes: 5_400,
      casheaVoidedReturnUsd: 0,
      casheaVoidedReturnVes: 0,
      netUsd: 40,
      netVes: 3_600,
    });

    await renderTransactionsPage();

    const summary = await screen.findByRole("region", { name: "Resumen de ventas" });
    expect(within(summary).getByRole("button", { name: "Desglose del total producido en USD" })).toBeInTheDocument();
    expect(within(summary).getByRole("button", { name: "Desglose del total producido en Bs." })).toBeInTheDocument();
  });
});
