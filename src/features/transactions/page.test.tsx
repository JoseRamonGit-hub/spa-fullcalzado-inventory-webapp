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
import { toServiceError } from "@/lib/errors";
import { useBusinessStore } from "@/features/business";
import { Route as TransactionsRoute } from "@/routes/_app/transactions";
import { casheaService } from "@/services/cashea-service";
import { transactionsService } from "@/services/transactions-service";
import type { AttachedCasheaOrderReceipt, Permission, SaleRecord, SalesSummaryMetrics } from "@/types";
import { formatDateForBackend, shiftCalendarDate } from "@/utils/formatters";
import { TransactionsPage } from "./page";
import { makeSaleFixture } from "./sale-test-fixtures";

const BUSINESS_ID = "business-1";

function makeSale(overrides: Partial<SaleRecord> = {}): SaleRecord {
  return makeSaleFixture({
    business_id: BUSINESS_ID,
    date: formatDateForBackend(new Date()),
    created_at: "2026-12-06T14:00:00Z",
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
    ...overrides,
  });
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

async function renderTransactionsPage(
  initialPath = "/transactions",
  options?: { role?: "employee" | "admin"; permissions?: Permission[] },
) {
  const role = options?.role ?? "employee";
  const permissions =
    options?.permissions ?? (role === "admin" ? ["operations.use", "cashea.attach_past"] : ["operations.use"]);
  useAuthStore.getState().setAuth({
    id: "user-1",
    email: role === "admin" ? "admin@example.com" : "cajero@example.com",
    fullname: role === "admin" ? "Administrador" : "Cajero",
    role,
    is_active: true,
    created_at: null,
    updated_at: null,
    default_business_id: BUSINESS_ID,
    permissions,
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

  return { router, history, queryClient };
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
    expect(
      within(returnRow!).getByRole("link", { name: "Ver orden Cashea 6400701 (Anulada por devolución)" }),
    ).toBeInTheDocument();
    expect(within(errorRow!).getByRole("button", { name: "Asociar orden Cashea" })).toBeInTheDocument();
    expect(within(errorRow!).queryByRole("link", { name: /Ver orden Cashea/ })).not.toBeInTheDocument();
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

  it("permite al empleado asociar una Orden Cashea del día con discrepancia ($89 vs $90), reintentar con la misma clave e invalidar los módulos afectados", async () => {
    const today = formatDateForBackend(new Date());
    const yesterday = shiftCalendarDate(today, -1);
    const receipt: AttachedCasheaOrderReceipt = {
      id: "ord-153",
      business_id: BUSINESS_ID,
      sale_id: "sale-89",
      sale_date: today,
      exchange_rate: 40,
      order_number: "153-DISC",
      invoice_number: "FAC-153",
      total_usd: 90,
      paid_today_usd: 36,
      financed_usd: 54,
      coupon_usd: 0,
      initial_coupon_usd: 0,
      receivable_usd: 54,
      service_fee_pct: 4,
      advance_fee_pct: 4,
      iva_pct: 16,
      islr_pct: 2,
      advance_discount_usd: 2.16,
      expected_net_usd: 47.74,
      status: "pending",
      created_by: "user-1",
      created_at: `${today}T14:00:00Z`,
      attached_at: `${today}T15:00:00Z`,
      sale_total_usd: 89,
      discrepancy_usd: 1,
      has_pending_discrepancy: true,
    };

    const attachSpy = vi
      .spyOn(casheaService, "attachOrder")
      .mockRejectedValueOnce(new Error("Fallo temporal de red"))
      .mockResolvedValueOnce(receipt);

    vi.mocked(transactionsService.getAll).mockResolvedValue([
      makeSale({
        id: "sale:sale-89",
        sale_id: "sale-89",
        date: today,
        total_usd: 89,
        total_ves: 3_560,
        products_total_usd: 89,
        products_total_ves: 3_560,
        lines: [
          {
            id: "line-89",
            product_id: "product-1",
            quantity: 1,
            price_usd: 89,
            price_ves: 3_560,
            total_usd: 89,
            total_ves: 3_560,
            products: { code: "HOY-89", description: "Venta de hoy 89" },
          },
        ],
      }),
      makeSale({
        id: "sale:sale-ayer",
        sale_id: "sale-ayer",
        date: yesterday,
        total_usd: 89,
        total_ves: 3_560,
        products_total_usd: 89,
        products_total_ves: 3_560,
        lines: [
          {
            id: "line-ayer",
            product_id: "product-1",
            quantity: 1,
            price_usd: 89,
            price_ves: 3_560,
            total_usd: 89,
            total_ves: 3_560,
            products: { code: "AYER-89", description: "Venta de ayer 89" },
          },
        ],
      }),
    ]);

    const { queryClient } = await renderTransactionsPage(`/transactions?from=${yesterday}&to=${today}`);
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const todayRow = (await screen.findByText("HOY-89")).closest("tr");
    const yesterdayRow = screen.getByText("AYER-89").closest("tr");
    expect(within(yesterdayRow!).queryByRole("button", { name: "Asociar orden Cashea" })).not.toBeInTheDocument();

    fireEvent.click(within(todayRow!).getByRole("button", { name: "Asociar orden Cashea" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Asociar venta a orden Cashea" });
    fireEvent.change(within(dialog).getByLabelText("N° de orden"), { target: { value: "153-DISC" } });
    fireEvent.change(within(dialog).getByLabelText("N° de factura"), { target: { value: "FAC-153" } });
    fireEvent.change(within(dialog).getByLabelText("Total de la orden"), { target: { value: "90" } });
    fireEvent.change(within(dialog).getByLabelText("Inicial"), { target: { value: "36" } });

    expect(within(dialog).getByText(/pendiente de revisión administrativa/i)).toBeInTheDocument();
    const confirmButton = within(dialog).getByRole("button", { name: "Asociar orden" });
    expect(confirmButton).toBeDisabled();

    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Confirmo el total de la Orden Cashea" }));
    expect(confirmButton).toBeEnabled();

    fireEvent.click(confirmButton);
    expect(await within(dialog).findByText(/No se pudo asociar la Orden Cashea/i)).toBeInTheDocument();

    fireEvent.click(confirmButton);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());

    expect(attachSpy).toHaveBeenCalledTimes(2);
    const [firstCall, secondCall] = attachSpy.mock.calls;
    expect(firstCall[0]).toBe(BUSINESS_ID);
    expect(firstCall[1].requestId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(secondCall[1].requestId).toBe(firstCall[1].requestId);
    expect(secondCall[1]).toMatchObject({
      saleId: "sale-89",
      order: {
        order_number: "153-DISC",
        invoice_number: "FAC-153",
        total_usd: 90,
        paid_today_usd: 36,
        financed_usd: 54,
      },
    });

    const invalidatedKeys = invalidateSpy.mock.calls.map(([filters]) => filters?.queryKey);
    expect(invalidatedKeys).toEqual(
      expect.arrayContaining([
        ["transactions", BUSINESS_ID],
        ["cashea", BUSINESS_ID],
        ["returns", BUSINESS_ID],
        ["products", BUSINESS_ID],
        ["movements", BUSINESS_ID],
        ["cash-closes", BUSINESS_ID, "summary"],
        ["cash-closes", BUSINESS_ID, "unclosed"],
        ["dashboard", BUSINESS_ID],
      ]),
    );
    expect(invalidatedKeys).not.toContainEqual(["cash-closes", BUSINESS_ID, "list"]);
  });

  it("permite al Administrador con cashea.attach_past asociar una venta de fecha anterior avisando que el cierre guardado no cambia y muestra rechazo si pierde permiso", async () => {
    const today = formatDateForBackend(new Date());
    const yesterday = shiftCalendarDate(today, -1);

    const attachSpy = vi
      .spyOn(casheaService, "attachOrder")
      .mockRejectedValueOnce(
        toServiceError({
          code: "P0001",
          message: "Solo el Administrador puede asociar una Orden Cashea a una venta de otro día",
        }),
      )
      .mockResolvedValueOnce({
        id: "ord-past",
        business_id: BUSINESS_ID,
        sale_id: "sale-past",
        sale_date: yesterday,
        exchange_rate: 40,
        order_number: "153-PAST",
        invoice_number: "FAC-PAST",
        total_usd: 89,
        paid_today_usd: 35,
        financed_usd: 54,
        coupon_usd: 0,
        initial_coupon_usd: 0,
        receivable_usd: 54,
        service_fee_pct: 4,
        advance_fee_pct: 4,
        iva_pct: 16,
        islr_pct: 2,
        advance_discount_usd: 2.16,
        expected_net_usd: 47.74,
        status: "pending",
        created_by: "user-1",
        created_at: `${yesterday}T14:00:00Z`,
        attached_at: `${today}T15:00:00Z`,
        sale_total_usd: 89,
        discrepancy_usd: 0,
        has_pending_discrepancy: false,
      });

    vi.mocked(transactionsService.getAll).mockResolvedValue([
      makeSale({
        id: "sale:sale-past",
        sale_id: "sale-past",
        date: yesterday,
        total_usd: 89,
        total_ves: 3_560,
        products_total_usd: 89,
        products_total_ves: 3_560,
        lines: [
          {
            id: "line-past",
            product_id: "product-1",
            quantity: 1,
            price_usd: 89,
            price_ves: 3_560,
            total_usd: 89,
            total_ves: 3_560,
            products: { code: "PAST-89", description: "Venta de ayer" },
          },
        ],
      }),
    ]);

    await renderTransactionsPage(`/transactions?from=${yesterday}&to=${yesterday}`, {
      role: "admin",
      permissions: ["operations.use", "cashea.attach_past"],
    });

    const pastRow = (await screen.findByText("PAST-89")).closest("tr");
    fireEvent.click(within(pastRow!).getByRole("button", { name: "Asociar orden Cashea" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Asociar venta a orden Cashea" });
    expect(within(dialog).getByText("El Cierre de caja guardado de esa fecha no se recalculará.")).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText("N° de orden"), { target: { value: "153-PAST" } });
    fireEvent.change(within(dialog).getByLabelText("N° de factura"), { target: { value: "FAC-PAST" } });
    fireEvent.change(within(dialog).getByLabelText("Total de la orden"), { target: { value: "89" } });
    fireEvent.change(within(dialog).getByLabelText("Inicial"), { target: { value: "35" } });

    const confirmButton = within(dialog).getByRole("button", { name: "Asociar orden" });
    fireEvent.click(confirmButton);
    expect(
      await within(dialog).findByText("Solo el Administrador puede asociar una Orden Cashea a una venta de otro día"),
    ).toBeInTheDocument();

    fireEvent.click(confirmButton);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(attachSpy).toHaveBeenCalledTimes(2);
  });

  it("muestra la etiqueta Discrepancia en Ventas solo cuando la Orden Cashea difiere de la Venta y conserva el total de la Venta", async () => {
    vi.mocked(transactionsService.getAll).mockResolvedValue([
      makeSale({
        id: "sale:sale-disc",
        sale_id: "sale-disc",
        total_usd: 89,
        total_ves: 3_560,
        products_total_usd: 89,
        products_total_ves: 3_560,
        cashea_order: {
          id: "ord-disc",
          order_number: "153-DISC",
          status: "pending",
          void_reason: null,
          total_usd: 90,
          discrepancy_usd: 1,
          has_pending_discrepancy: true,
        },
        lines: [
          {
            id: "line-d",
            product_id: "product-1",
            quantity: 1,
            price_usd: 89,
            price_ves: 3_560,
            total_usd: 89,
            total_ves: 3_560,
            products: { code: "DISC-89", description: "Venta con diferencia" },
          },
        ],
      }),
      makeSale({
        id: "sale:sale-match",
        sale_id: "sale-match",
        total_usd: 89,
        total_ves: 3_560,
        products_total_usd: 89,
        products_total_ves: 3_560,
        cashea_order: {
          id: "ord-match",
          order_number: "153-MATCH",
          status: "pending",
          void_reason: null,
          total_usd: 89,
          discrepancy_usd: 0,
          has_pending_discrepancy: false,
        },
        lines: [
          {
            id: "line-m",
            product_id: "product-2",
            quantity: 1,
            price_usd: 89,
            price_ves: 3_560,
            total_usd: 89,
            total_ves: 3_560,
            products: { code: "MATCH-89", description: "Venta cuadrada" },
          },
        ],
      }),
    ]);

    await renderTransactionsPage();

    const discRow = (await screen.findByText("DISC-89")).closest("tr");
    const matchRow = screen.getByText("MATCH-89").closest("tr");
    expect(within(discRow!).getByText("$89.00")).toBeInTheDocument();
    expect(within(discRow!).getByText("Discrepancia")).toBeInTheDocument();
    expect(within(discRow!).queryByText(/recargo/i)).not.toBeInTheDocument();
    expect(within(matchRow!).queryByText("Discrepancia")).not.toBeInTheDocument();
  });
});
