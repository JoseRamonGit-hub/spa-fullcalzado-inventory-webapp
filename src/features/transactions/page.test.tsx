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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useBusinessStore } from "@/features/business";
import { Route as TransactionsRoute } from "@/routes/_app/transactions";
import { transactionsService } from "@/services/transactions-service";
import type { SaleRecord, SalesSummaryMetrics } from "@/types";
import { formatDateForBackend } from "@/utils/formatters";
import { TransactionsPage } from "./page";

const BUSINESS_ID = "business-1";

function makeSale(overrides: Partial<SaleRecord> = {}): SaleRecord {
  return {
    id: "sale:sale-1",
    business_id: BUSINESS_ID,
    sale_id: "sale-1",
    source_kind: "sale",
    user_id: "user-1",
    seller_fullname: "Cajero",
    date: formatDateForBackend(new Date()),
    time: "10:00:00",
    created_at: "2026-12-06T14:00:00Z",
    exchange_rate: 90,
    line_count: 1,
    quantity: 1,
    total_usd: 50,
    total_ves: 4_500,
    lines: [
      {
        id: "line-1",
        product_id: "product-1",
        quantity: 1,
        price_usd: 50,
        price_ves: 4_500,
        total_usd: 50,
        total_ves: 4_500,
        products: { code: "FC-01", description: "Zapato clásico" },
      },
    ],
    cashea_order: null,
    linked_return: null,
    ...overrides,
  };
}

let activeQueryClient: QueryClient | null = null;

beforeEach(() => {
  vi.spyOn(transactionsService, "getAll").mockResolvedValue([]);
  vi.spyOn(transactionsService, "getSummary").mockResolvedValue({ salesCount: 0, netUsd: 0, netVes: 0 });
  vi.spyOn(transactionsService, "getSaleLines").mockResolvedValue([]);
});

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

  it("oculta «Asociar orden Cashea» cuando la orden previa se anuló por devolución del cliente y la mantiene tras error de registro", async () => {
    vi.mocked(transactionsService.getAll).mockResolvedValue([
      makeSale({
        id: "sale:sale-return",
        sale_id: "sale-return",
        cashea_order: { id: "ord-1", order_number: "6400701", status: "voided", void_reason: "customer_return" },
        lines: [
          {
            id: "line-return",
            product_id: "product-1",
            quantity: 1,
            price_usd: 50,
            price_ves: 4_500,
            total_usd: 50,
            total_ves: 4_500,
            products: { code: "FC-DEV", description: "Venta con devolución Cashea" },
          },
        ],
      }),
      makeSale({
        id: "sale:sale-error",
        sale_id: "sale-error",
        cashea_order: null,
        lines: [
          {
            id: "line-error",
            product_id: "product-2",
            quantity: 1,
            price_usd: 50,
            price_ves: 4_500,
            total_usd: 50,
            total_ves: 4_500,
            products: { code: "FC-ERR", description: "Venta con error de registro" },
          },
        ],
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

  it("auto-expande el detalle histórico al filtrar por saleId y distingue datos actuales de referencia", async () => {
    const saleId = "10000000-0000-4000-8000-000000000042";
    vi.mocked(transactionsService.getAll).mockResolvedValue([
      makeSale({
        id: `sale:${saleId}`,
        sale_id: saleId,
        line_count: 2,
        quantity: 3,
        total_usd: 65,
        total_ves: 5_850,
        lines: [
          {
            id: "line-hist",
            product_id: "prod-1",
            quantity: 2,
            price_usd: 20,
            price_ves: 1_800,
            total_usd: 40,
            total_ves: 3_600,
            products: { code: "HIST-01", description: "Descripción histórica" },
          },
          {
            id: "line-ref",
            product_id: "prod-2",
            quantity: 1,
            price_usd: 25,
            price_ves: 2_250,
            total_usd: 25,
            total_ves: 2_250,
            products: { code: "REF-02", description: "Descripción vigente", currentReference: true },
          },
        ],
      }),
    ]);

    await renderTransactionsPage(`/transactions?from=2026-12-06&to=2026-12-06&saleId=${saleId}`);

    expect(await screen.findByText("HIST-01")).toBeInTheDocument();
    expect(screen.getByText("Descripción histórica")).toBeInTheDocument();
    expect(screen.getByText("$20.00 c/u")).toBeInTheDocument();
    expect(screen.getByText("REF-02")).toBeInTheDocument();
    expect(screen.getByText("Catálogo actual · Descripción vigente")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Resumen de ventas" })).not.toBeInTheDocument();
    expect(transactionsService.getAll).toHaveBeenCalledWith(BUSINESS_ID, {
      from: "2026-12-06",
      to: "2026-12-06",
      saleId,
    });
  });

  it("ofrece desglose de Total producido cuando existen montos financiados Cashea o devoluciones", async () => {
    vi.mocked(transactionsService.getAll).mockResolvedValue([makeSale()]);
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

  it("pagina más de una página con empates de fecha entre ventas multi-renglón y entregas heredadas, y abre el diálogo Cashea con el total de la venta", async () => {
    const tiedDate = formatDateForBackend(new Date());
    const tiedTimestamp = `${tiedDate}T14:00:00Z`;
    const multiSale = makeSale({
      id: "sale:sale-multi",
      sale_id: "sale-multi",
      date: tiedDate,
      created_at: tiedTimestamp,
      line_count: 2,
      quantity: 3,
      total_usd: 95,
      total_ves: 8_550,
      lines: [
        {
          id: "m-1",
          product_id: "prod-1",
          quantity: 2,
          price_usd: 25,
          price_ves: 2_250,
          total_usd: 50,
          total_ves: 4_500,
          products: { code: "MULTI-A", description: "Modelo A histórico" },
        },
        {
          id: "m-2",
          product_id: "prod-2",
          quantity: 1,
          price_usd: 45,
          price_ves: 4_050,
          total_usd: 45,
          total_ves: 4_050,
          products: { code: "MULTI-B", description: "Modelo B histórico" },
        },
      ],
    });
    const legacySales = Array.from({ length: 51 }, (_, index) =>
      makeSale({
        id: `legacy:tx-${index + 1}`,
        sale_id: null,
        source_kind: "legacy",
        date: tiedDate,
        created_at: tiedTimestamp,
        total_usd: 20,
        total_ves: 1_800,
        lines: [
          {
            id: `tx-${index + 1}`,
            product_id: "prod-legacy",
            quantity: 1,
            price_usd: 20,
            price_ves: 1_800,
            total_usd: 20,
            total_ves: 1_800,
            products: {
              code: `LEG-${String(index + 1).padStart(2, "0")}`,
              description: `Legado ${index + 1}`,
              currentReference: true,
            },
          },
        ],
      }),
    );

    vi.mocked(transactionsService.getAll).mockResolvedValue([multiSale, ...legacySales]);
    vi.mocked(transactionsService.getSummary).mockResolvedValue({
      salesCount: 52,
      netUsd: 1_115,
      netVes: 100_350,
    });

    await renderTransactionsPage();

    const summary = await screen.findByRole("region", { name: "Resumen de ventas" });
    expect(within(summary).getByText("52")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(51);

    const multiRow = screen.getByText("Varios").closest("tr");
    expect(multiRow).not.toBeNull();
    fireEvent.click(within(multiRow!).getByRole("button", { name: "Asociar orden Cashea" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Asociar venta a orden Cashea" });
    expect(within(dialog).getByText("$95.00")).toBeInTheDocument();
    expect(within(dialog).getByText("MULTI-A")).toBeInTheDocument();
    expect(within(dialog).getByText("MULTI-B")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(screen.getByText("LEG-50")).toBeInTheDocument();
    expect(screen.getByText("LEG-51")).toBeInTheDocument();
    expect(screen.getByText("Catálogo actual · Legado 51")).toBeInTheDocument();
  });
});
