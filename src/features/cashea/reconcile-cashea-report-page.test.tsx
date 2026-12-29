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
import { useAuthStore } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import { businessesService } from "@/services/businesses-service";
import { casheaService } from "@/services/cashea-service";
import { transactionsService } from "@/services/transactions-service";
import type { Business, CasheaDepositReceipt, CasheaOrder } from "@/types";
import { parseCasheaWeeklyReportWorkbook } from "./reconciliation/parse-cashea-weekly-report";
import * as reportReader from "./reconciliation/read-cashea-weekly-report-file";
import { ReconcileCasheaReportPage } from "./reconcile-cashea-report-page";

vi.unmock("@tanstack/react-router");

const fullCalzado: Business = {
  id: "biz-full",
  name: "Full Calzado C.A.",
  slug: "full-calzado",
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const estilos: Business = {
  id: "biz-estilos",
  name: "Zapatería Estilos C.A.",
  slug: "zapateria-estilos",
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

function makeOrder(overrides: Partial<CasheaOrder>): CasheaOrder {
  return {
    id: overrides.id ?? "10000000-0000-4000-8000-000000000001",
    business_id: overrides.business_id ?? fullCalzado.id,
    sale_id: overrides.sale_id ?? "sale-1",
    sale_date: overrides.sale_date ?? "2026-11-23",
    exchange_rate: overrides.exchange_rate ?? 40,
    order_number: overrides.order_number ?? "252095274",
    invoice_number: overrides.invoice_number ?? "F-100",
    total_usd: overrides.total_usd ?? 100,
    paid_today_usd: overrides.paid_today_usd ?? 40,
    financed_usd: overrides.financed_usd ?? 60,
    coupon_usd: overrides.coupon_usd ?? 0,
    initial_coupon_usd: overrides.initial_coupon_usd ?? 0,
    service_fee_pct: overrides.service_fee_pct ?? 4,
    advance_fee_pct: overrides.advance_fee_pct ?? 4,
    iva_pct: overrides.iva_pct ?? 16,
    islr_pct: overrides.islr_pct ?? 2,
    advance_discount_usd: overrides.advance_discount_usd ?? 2.4,
    expected_net_usd: overrides.expected_net_usd ?? 53.04,
    status: overrides.status ?? "pending",
    deposit: overrides.deposit,
    deposit_id: overrides.deposit_id ?? null,
    collected_at: overrides.collected_at ?? null,
    voided_at: overrides.voided_at ?? null,
    voided_by: overrides.voided_by ?? null,
    void_reason: overrides.void_reason ?? null,
    void_note: overrides.void_note ?? null,
    void_exchange_rate: overrides.void_exchange_rate ?? null,
    attached_at: overrides.attached_at ?? null,
    created_by: overrides.created_by ?? "admin-1",
    created_at: overrides.created_at ?? "2026-11-23T14:00:00Z",
  };
}

const parsedTwoOrderReport = parseCasheaWeeklyReportWorkbook([
  {
    sheetName: "Reporte Semanal",
    rows: [
      [null, null, "Grupo Cashea VE, C.A"],
      [null, null, "Reporte Factoring Casa de Bolsa"],
      [null, null, "INVERSIONES FULL CALZADO, C.A."],
      [null, "Período: Del 23/11/2026 Hasta 29/11/2026"],
      [null, "Ventas Totales (incluye IVA)", null, 300],
      [null, "(-) Monto Pagado en Caja", null, 140],
      [null, "Monto Financiado", null, 160],
      [null, "Servicios Prestados", null, 12],
      [null, "(+) IVA 16%", null, 1.92],
      [null, "(-) IVA retenido por aliado (75%)", null, 0],
      [null, "(-) ISLR retenido por aliado", null, 0.24],
      [null, "(-) Total Servicios Tecnológicos", null, 13.68],
      [null, "(-) Descuento sobre Monto financiado a desembolsar", null, 6.4],
      [null, "(-) Total Ajustes por cancelaciones", null, 0],
      [null, "(+) Pago de cupon por cuota inicial", null, 0],
      [null, "(-) Reverso de cupon por cuota inicial", null, 0],
      [null, "Total a pagar Cashea a INVERSIONES FULL CALZADO, C.A.", null, 139.92],
    ],
  },
  {
    sheetName: "Órdenes_FCB",
    rows: [
      [
        "Fecha de Compra",
        "Cédula de usuario",
        "Aliado",
        "Número de orden",
        "Monto total de la orden",
        "Monto Financiado",
      ],
      ["23/11/2026", "111", "ALIADO", 252095274, 100, 20],
      ["23/11/2026", "111", "ALIADO", 252095274, 100, 20],
      ["23/11/2026", "111", "ALIADO", 252095274, 100, 20],
      ["24/11/2026", "222", "ALIADO", 252241702, 200, 33.33],
      ["24/11/2026", "222", "ALIADO", 252241702, 200, 33.33],
      ["24/11/2026", "222", "ALIADO", 252241702, 200, 33.34],
    ],
  },
]);

function renderReconcilePage() {
  useAuthStore.setState({
    user: {
      id: "admin-1",
      email: "admin@test.com",
      fullname: "Admin",
      role: "admin",
      is_active: true,
      permissions: ["operations.use", "cashea.manage"],
      businessIds: [fullCalzado.id, estilos.id],
      default_business_id: fullCalzado.id,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
  });
  useBusinessStore.setState({
    userId: "admin-1",
    activeBusinessId: fullCalzado.id,
    selectedBusinessByUser: { "admin-1": fullCalzado.id },
  });

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute();
  const casheaListRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/receivables/cashea",
    component: () => <div>Lista Cashea</div>,
  });
  const reconcileRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/receivables/cashea/reconcile",
    component: ReconcileCasheaReportPage,
  });
  const routeTree = rootRoute.addChildren([casheaListRoute, reconcileRoute]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/receivables/cashea/reconcile"] }),
  });

  render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <RouterProvider router={router} />
      </TooltipProvider>
    </QueryClientProvider>,
  );

  return { queryClient, router };
}

async function uploadMockReportFile() {
  const input = await screen.findByLabelText("Seleccionar archivo Excel de Reporte semanal Cashea");
  const fakeFile = new File(["xlsx"], "Reporte_Factoring Casa de Bolsa_11_2026.xlsx", {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  await act(async () => {
    fireEvent.change(input, { target: { files: [fakeFile] } });
  });
}

function expectReportStep(label: string, completed: number) {
  const steps = within(screen.getByRole("list", { name: "Pasos del asistente" }));
  expect(steps.getAllByRole("listitem")).toHaveLength(3);
  expect(steps.getByRole("listitem", { current: "step" })).toHaveTextContent(label);
  expect(steps.queryAllByText("Completado")).toHaveLength(completed);
}

function makeDepositReceipt(overrides: Partial<CasheaDepositReceipt> = {}): CasheaDepositReceipt {
  return {
    deposit_id: overrides.deposit_id ?? "dep-1",
    business_id: overrides.business_id ?? fullCalzado.id,
    deposit_date: overrides.deposit_date ?? "2026-11-29",
    received_ves: overrides.received_ves ?? 5596.8,
    applied_rate: overrides.applied_rate ?? null,
    original_net_usd: overrides.original_net_usd ?? null,
    expected_net_usd: overrides.expected_net_usd ?? 139.92,
    implied_rate: overrides.implied_rate ?? 40,
    difference_usd: overrides.difference_usd ?? null,
    reference: overrides.reference ?? null,
    report_business_id: overrides.report_business_id ?? null,
    report_adjustments: overrides.report_adjustments ?? null,
    adjustment_note: overrides.adjustment_note ?? null,
    created_by: overrides.created_by ?? "admin-1",
    created_at: overrides.created_at ?? "2026-11-29T18:00:00Z",
    order_ids: overrides.order_ids ?? ["ord-1", "ord-2"],
  };
}

beforeEach(() => {
  vi.spyOn(businessesService, "getAccessible").mockResolvedValue([]);
  vi.spyOn(casheaService, "getOrdersForReconciliation").mockResolvedValue([]);
  vi.spyOn(casheaService, "getSaleTotalUsd").mockResolvedValue(0);
  vi.spyOn(casheaService, "adjustOrder").mockResolvedValue({
    ...makeOrder({}),
    sale_id: "sale-1",
    receivable_usd: 60,
    sale_total_usd: 100,
    discrepancy_usd: 0,
    has_pending_discrepancy: false,
    adjustment: {
      id: "adj-1",
      created_at: "2026-11-26T10:00:00Z",
      created_by: "user-1",
      operator: { fullname: "Admin" },
      note: "Ajuste",
      previous_order_number: "252095274",
      new_order_number: "252095274",
      previous_invoice_number: "1001",
      new_invoice_number: "1001",
      previous_total_usd: 100,
      new_total_usd: 100,
      previous_paid_today_usd: 40,
      new_paid_today_usd: 40,
      previous_financed_usd: 60,
      new_financed_usd: 60,
      previous_coupon_usd: 0,
      new_coupon_usd: 0,
      previous_initial_coupon_usd: 0,
      new_initial_coupon_usd: 0,
    },
  });
  vi.spyOn(casheaService, "registerDeposit").mockResolvedValue(makeDepositReceipt());
  vi.spyOn(casheaService, "registerDepositsAcrossBusinesses").mockResolvedValue([]);
  vi.spyOn(transactionsService, "getSaleLines").mockResolvedValue([]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function collectedReportOrders(netUsd = 139.92) {
  const deposit = {
    orders_count: 2,
    expected_net_usd: netUsd,
    report_business_id: null,
    report_business: null,
  };
  return [
    makeOrder({ status: "collected", deposit_id: "dep-1", deposit }),
    makeOrder({
      id: "ord-2",
      order_number: "252241702",
      sale_date: "2026-11-24",
      total_usd: 200,
      paid_today_usd: 100,
      financed_usd: 100,
      expected_net_usd: 86.88,
      status: "collected",
      deposit_id: "dep-1",
      deposit,
    }),
  ];
}

describe("ReconcileCasheaReportPage", () => {
  it("confirma que el reporte ya está conciliado cuando todas sus órdenes están cobradas", async () => {
    vi.spyOn(reportReader, "readCasheaWeeklyReportFile").mockResolvedValue(parsedTwoOrderReport);
    vi.mocked(businessesService.getAccessible).mockResolvedValue([fullCalzado]);
    vi.mocked(casheaService.getOrdersForReconciliation).mockResolvedValue(collectedReportOrders());
    renderReconcilePage();
    await uploadMockReportFile();

    expect(await screen.findByText("Reporte ya conciliado")).toBeInTheDocument();
    expect(screen.getByText(/Las 2 órdenes ya están cobradas/)).toBeInTheDocument();
    expect(screen.getByText("Neto del reporte").parentElement).toHaveTextContent("$139.92");
    expect(screen.queryByText("Desglose financiero")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /al depósito|Revisar depósito/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cambiar reporte" }));
    expectReportStep("Reporte", 0);
  });

  it.each([
    { reason: "falta una orden", orders: collectedReportOrders().slice(0, 1), warning: /Falta 1 orden/ },
    { reason: "el neto no coincide", orders: collectedReportOrders(140), warning: /El neto de los depósitos/ },
    {
      reason: "las fechas difieren",
      orders: collectedReportOrders().map((order) => ({ ...order, sale_date: "2026-11-24" })),
      warning: /Revisa las diferencias de fecha o monto/,
    },
  ])("evita confirmar la conciliación cuando $reason", async ({ orders, warning }) => {
    vi.spyOn(reportReader, "readCasheaWeeklyReportFile").mockResolvedValue(parsedTwoOrderReport);
    vi.mocked(businessesService.getAccessible).mockResolvedValue([fullCalzado]);
    vi.mocked(casheaService.getOrdersForReconciliation).mockResolvedValue(orders);
    renderReconcilePage();
    await uploadMockReportFile();

    expect(await screen.findByText(warning)).toBeInTheDocument();
    expect(screen.queryByText("Reporte ya conciliado")).not.toBeInTheDocument();
  });

  it("permite revisar y aceptar el IVA del Excel antes de registrar el depósito ajustado", async () => {
    vi.spyOn(reportReader, "readCasheaWeeklyReportFile").mockResolvedValue({
      ...parsedTwoOrderReport,
      summary: {
        ...parsedTwoOrderReport.summary,
        ivaWithheldUsd: 1.44,
        totalTechnologicalServicesUsd: 12.24,
        totalPayableUsd: 141.36,
      },
      alerts: { ...parsedTwoOrderReport.alerts, hasIvaWithholding: true, hasAnyAlert: true },
    });
    vi.mocked(businessesService.getAccessible).mockResolvedValue([fullCalzado]);
    vi.mocked(casheaService.getOrdersForReconciliation).mockResolvedValue([
      makeOrder({ id: "ord-1", order_number: "252095274", total_usd: 100, paid_today_usd: 40, financed_usd: 60 }),
      makeOrder({
        id: "ord-2",
        order_number: "252241702",
        sale_date: "2026-11-24",
        total_usd: 200,
        paid_today_usd: 100,
        financed_usd: 100,
      }),
    ]);
    vi.mocked(casheaService.registerDepositsAcrossBusinesses)
      .mockRejectedValueOnce(new Error("Network down"))
      .mockResolvedValueOnce([makeDepositReceipt({ business_id: fullCalzado.id, deposit_id: "dep" })]);
    const { queryClient } = renderReconcilePage();
    await uploadMockReportFile();
    const checkbox = await screen.findByRole("checkbox", { name: /Retención de IVA/i });
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);
    await act(async () => {
      await queryClient.invalidateQueries();
    });
    expect(checkbox).toBeChecked();
    vi.mocked(casheaService.getOrdersForReconciliation).mockResolvedValueOnce([
      makeOrder({ id: "ord-1", order_number: "252095274", total_usd: 110, paid_today_usd: 50, financed_usd: 60 }),
      makeOrder({
        id: "ord-2",
        order_number: "252241702",
        sale_date: "2026-11-24",
        total_usd: 200,
        paid_today_usd: 100,
        financed_usd: 100,
      }),
    ]);
    await act(async () => {
      await queryClient.invalidateQueries();
    });
    expect(await screen.findByText(/Las órdenes cambiaron/)).toBeInTheDocument();
    expect(checkbox).not.toBeChecked();
    await act(async () => {
      await queryClient.invalidateQueries();
    });
    await waitFor(() => expect(screen.queryByText(/Las órdenes cambiaron/)).not.toBeInTheDocument());
    expect(screen.getByRole("checkbox", { name: /Retención de IVA/i })).toBeChecked();
    fireEvent.change(screen.getByLabelText(/Observación del ajuste/), { target: { value: "  Según el reporte  " } });
    expect(screen.getByText("Diferencia pendiente").parentElement).toHaveTextContent("$0.00");
    fireEvent.click(screen.getByRole("button", { name: /Continuar al depósito/ }));
    expect(screen.getByText("Neto ajustado").parentElement).toHaveTextContent("$141.36");
    fireEvent.click(screen.getByRole("button", { name: /Volver a conciliación/ }));
    expect(screen.getByRole("checkbox", { name: /Retención de IVA/i })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: /Continuar al depósito/ }));
    fireEvent.change(await screen.findByLabelText("Bolívares recibidos"), { target: { value: "5654.40" } });
    const submitButton = screen.getByRole("button", { name: "Registrar depósito" });
    fireEvent.click(submitButton);
    expect(await screen.findByText(/No se pudo registrar el Depósito Cashea/)).toBeInTheDocument();
    fireEvent.click(submitButton);
    await waitFor(() => expect(casheaService.registerDepositsAcrossBusinesses).toHaveBeenCalledTimes(2));
    const [firstAdjustedPayload] = vi.mocked(casheaService.registerDepositsAcrossBusinesses).mock.calls[0];
    const [secondAdjustedPayload] = vi.mocked(casheaService.registerDepositsAcrossBusinesses).mock.calls[1];
    expect(secondAdjustedPayload.requestId).toBe(firstAdjustedPayload.requestId);
    expect(secondAdjustedPayload).toMatchObject({
      requestId: expect.any(String),
      adjustments: { iva_withheld: 1.44 },
      adjustmentNote: "Según el reporte",
      entries: [
        {
          businessId: fullCalzado.id,
          orderIds: ["ord-1", "ord-2"],
          receivedVes: 5654.4,
          originalNetUsd: 139.92,
          adjustments: { iva_withheld: 1.44 },
        },
      ],
    });
  });

  it("concilia un reporte completo del negocio activo y registra un Depósito Cashea", async () => {
    vi.spyOn(reportReader, "readCasheaWeeklyReportFile").mockResolvedValue(parsedTwoOrderReport);
    vi.mocked(businessesService.getAccessible).mockResolvedValue([fullCalzado, estilos]);
    vi.mocked(casheaService.getOrdersForReconciliation).mockResolvedValue([
      makeOrder({ id: "ord-1", order_number: "252095274", total_usd: 100, paid_today_usd: 40, financed_usd: 60 }),
      makeOrder({
        id: "ord-2",
        order_number: "252241702",
        sale_date: "2026-11-24",
        total_usd: 200,
        paid_today_usd: 100,
        financed_usd: 100,
        expected_net_usd: 86.88,
      }),
    ]);
    vi.mocked(casheaService.registerDeposit).mockResolvedValue(makeDepositReceipt({ deposit_id: "dep-1" }));

    renderReconcilePage();
    await screen.findByRole("button", { name: "Seleccionar Excel" });
    expectReportStep("Reporte", 0);
    await uploadMockReportFile();

    expect(await screen.findByText("2 órdenes coinciden")).toBeInTheDocument();
    expectReportStep("Conciliación", 1);
    expect(screen.getByText("Desglose financiero").closest("details")).toHaveAttribute("open");
    expect(screen.getByText("Ver órdenes").closest("details")).not.toHaveAttribute("open");

    fireEvent.click(screen.getByRole("button", { name: /Continuar al depósito/i }));

    const receivedInput = await screen.findByLabelText("Bolívares recibidos");
    expectReportStep("Depósito", 2);
    fireEvent.change(receivedInput, { target: { value: "5596.80" } });

    const submitButton = screen.getByRole("button", { name: "Registrar depósito" });
    await waitFor(() => expect(submitButton).toBeEnabled());
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(casheaService.registerDeposit).toHaveBeenCalledWith(
        fullCalzado.id,
        expect.objectContaining({
          requestId: expect.any(String),
          orderIds: ["ord-1", "ord-2"],
          receivedVes: 5596.8,
          expectedOriginalNetUsd: 139.92,
        }),
      );
    });
    expect(await screen.findByText("Lista Cashea")).toBeInTheDocument();
  });

  it("mantiene el borrador al revisar una diferencia de cuatro céntimos sin pedir confirmación", async () => {
    vi.spyOn(reportReader, "readCasheaWeeklyReportFile").mockResolvedValue(parsedTwoOrderReport);
    vi.mocked(businessesService.getAccessible).mockResolvedValue([fullCalzado]);
    vi.mocked(casheaService.getOrdersForReconciliation).mockResolvedValue([
      makeOrder({ id: "ord-1", order_number: "252095274", total_usd: 100, paid_today_usd: 39.96, financed_usd: 60.04 }),
      makeOrder({
        id: "ord-2",
        order_number: "252241702",
        sale_date: "2026-11-24",
        total_usd: 200,
        paid_today_usd: 100,
        financed_usd: 100,
      }),
    ]);
    renderReconcilePage();
    await uploadMockReportFile();
    expect(await screen.findByText("Órdenes con diferencia menor · 1")).toBeInTheDocument();
    expect(screen.getByText("Diferencia +$0.04")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continuar al depósito" }));
    fireEvent.change(screen.getByLabelText("Bolívares recibidos"), { target: { value: "5596.80" } });
    fireEvent.click(screen.getByText(/Tasa aplicada y referencia/));
    fireEvent.change(screen.getByLabelText("Tasa aplicada"), { target: { value: "40" } });
    fireEvent.change(screen.getByLabelText("Referencia"), { target: { value: "DEP-123" } });
    fireEvent.click(screen.getByRole("button", { name: "Volver a conciliación" }));
    expectReportStep("Conciliación", 1);
    fireEvent.click(screen.getByRole("button", { name: "Continuar al depósito" }));
    expect(screen.getByLabelText("Bolívares recibidos")).toHaveValue("5,596.8");
    expect(screen.getByLabelText("Tasa aplicada")).toHaveValue("40");
    expect(screen.getByLabelText("Referencia")).toHaveValue("DEP-123");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Registrar depósito" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Volver a conciliación" }));
    fireEvent.click(screen.getByRole("button", { name: "Cambiar reporte" }));
    expectReportStep("Reporte", 0);
    expect(screen.getByRole("button", { name: "Seleccionar Excel" })).toBeEnabled();
  });

  it("permite ampliar búsqueda a otros negocios bajo demanda y registrar depósitos atómicos prorrateados", async () => {
    vi.spyOn(reportReader, "readCasheaWeeklyReportFile").mockResolvedValue(parsedTwoOrderReport);
    vi.mocked(businessesService.getAccessible).mockResolvedValue([fullCalzado, estilos]);
    vi.mocked(casheaService.getOrdersForReconciliation).mockImplementation(async (businessId) => {
      if (businessId === fullCalzado.id) {
        return [makeOrder({ id: "ord-1", business_id: fullCalzado.id, order_number: "252095274" })];
      }
      return [
        makeOrder({
          id: "ord-2",
          business_id: estilos.id,
          order_number: "252241702",
          sale_date: "2026-11-24",
          total_usd: 200,
          paid_today_usd: 100,
          financed_usd: 100,
          expected_net_usd: 86.88,
        }),
      ];
    });
    vi.mocked(casheaService.registerDepositsAcrossBusinesses).mockResolvedValue([
      makeDepositReceipt({ business_id: fullCalzado.id, deposit_id: "dep-full" }),
      makeDepositReceipt({ business_id: estilos.id, deposit_id: "dep-estilos" }),
    ]);

    renderReconcilePage();
    await uploadMockReportFile();

    expect(await screen.findByText("1 de 2 coincide")).toBeInTheDocument();
    const expandButton = await screen.findByRole("button", { name: "Buscar en otros negocios" });
    fireEvent.click(expandButton);

    expect(await screen.findByText("2 órdenes coinciden")).toBeInTheDocument();
    expect(screen.getByText("Ver órdenes")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Continuar al depósito/i }));

    const receivedInput = await screen.findByLabelText("Bolívares recibidos");
    fireEvent.change(receivedInput, { target: { value: "5596.80" } });

    const submitButton = screen.getByRole("button", { name: "Registrar depósitos" });
    expect(screen.getByText("2.121,60 Bs.")).toBeInTheDocument();
    expect(screen.getByText("3.475,20 Bs.")).toBeInTheDocument();
    fireEvent.change(receivedInput, { target: { value: "0.01" } });
    expect(submitButton).toBeDisabled();
    expect(screen.getByText(/al menos 0,01 Bs. por negocio/)).toBeInTheDocument();
    fireEvent.change(receivedInput, { target: { value: "5596.80" } });
    await waitFor(() => expect(submitButton).toBeEnabled());
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(casheaService.registerDepositsAcrossBusinesses).toHaveBeenCalledWith(
        expect.objectContaining({
          requestId: expect.any(String),
          totalReceivedVes: 5596.8,
          entries: [
            { businessId: fullCalzado.id, orderIds: ["ord-1"], receivedVes: 2121.6, originalNetUsd: 53.04 },
            { businessId: estilos.id, orderIds: ["ord-2"], receivedVes: 3475.2, originalNetUsd: 86.88 },
          ],
        }),
      );
    });
  });

  it("permite abrir el ajuste inline con el indicador del negocio correcto y exige confirmación explícita ante diferencia mayor", async () => {
    vi.spyOn(reportReader, "readCasheaWeeklyReportFile").mockResolvedValue(parsedTwoOrderReport);
    vi.mocked(businessesService.getAccessible).mockResolvedValue([fullCalzado, estilos]);
    vi.mocked(casheaService.getSaleTotalUsd).mockResolvedValue(105);
    vi.mocked(transactionsService.getSaleLines).mockResolvedValue([]);
    vi.mocked(casheaService.getOrdersForReconciliation).mockResolvedValue([
      makeOrder({
        id: "ord-1",
        order_number: "252095274",
        total_usd: 105,
        paid_today_usd: 45,
        financed_usd: 60,
      }),
      makeOrder({
        id: "ord-2",
        order_number: "252241702",
        sale_date: "2026-11-24",
        total_usd: 200,
        paid_today_usd: 100,
        financed_usd: 100,
      }),
    ]);

    const { queryClient } = renderReconcilePage();
    await uploadMockReportFile();

    expect(await screen.findByText("Órdenes con diferencia mayor · 1")).toBeInTheDocument();
    const adjustButtons = await screen.findAllByRole("button", { name: /Ajustar/i });
    expect(adjustButtons[0]).toHaveAccessibleName("Ajustar orden 252095274");
    fireEvent.click(adjustButtons[0]);
    expect(await screen.findByText(/Ajustar orden Cashea/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    fireEvent.click(screen.getByRole("button", { name: /Revisar depósito/i }));
    const receivedInput = await screen.findByLabelText("Bolívares recibidos");
    fireEvent.change(receivedInput, { target: { value: "5500" } });

    const submitButton = screen.getByRole("button", { name: "Registrar depósito" });
    expect(submitButton).toBeDisabled();

    const confirmCheckbox = screen.getByRole("checkbox", {
      name: /Acepto estas diferencias/i,
    });
    fireEvent.click(confirmCheckbox);
    await waitFor(() => expect(submitButton).toBeEnabled());
    vi.mocked(casheaService.getOrdersForReconciliation).mockResolvedValue([
      makeOrder({ id: "ord-1", order_number: "252095274", total_usd: 110, paid_today_usd: 50, financed_usd: 60 }),
      makeOrder({
        id: "ord-2",
        order_number: "252241702",
        sale_date: "2026-11-24",
        total_usd: 200,
        paid_today_usd: 100,
        financed_usd: 100,
      }),
    ]);
    await act(async () => {
      await queryClient.invalidateQueries();
    });
    await waitFor(() => expect(confirmCheckbox).not.toBeChecked());
    expect(submitButton).toBeDisabled();
  });

  it("conserva el reporte al cambiar de negocio A → B → A sin revivir el paso de depósito ni la búsqueda multinegocio", async () => {
    vi.spyOn(reportReader, "readCasheaWeeklyReportFile").mockResolvedValue(parsedTwoOrderReport);
    vi.mocked(businessesService.getAccessible).mockResolvedValue([fullCalzado, estilos]);
    vi.mocked(casheaService.getOrdersForReconciliation).mockImplementation(async (businessId) => {
      if (businessId === fullCalzado.id) {
        return [makeOrder({ id: "ord-1", business_id: fullCalzado.id, order_number: "252095274" })];
      }
      return [
        makeOrder({
          id: "ord-2",
          business_id: estilos.id,
          order_number: "252241702",
          sale_date: "2026-11-24",
          total_usd: 200,
          paid_today_usd: 100,
          financed_usd: 100,
        }),
      ];
    });

    renderReconcilePage();
    await uploadMockReportFile();

    fireEvent.click(await screen.findByRole("button", { name: "Buscar en otros negocios" }));
    expect(await screen.findByText("2 órdenes coinciden")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Continuar al depósito/i }));
    expect(await screen.findByLabelText("Bolívares recibidos")).toBeInTheDocument();

    await act(async () => {
      useBusinessStore.setState({ activeBusinessId: estilos.id });
    });
    expect(await screen.findByText("1 de 2 coincide")).toBeInTheDocument();
    expect(screen.queryByLabelText("Bolívares recibidos")).not.toBeInTheDocument();

    await act(async () => {
      useBusinessStore.setState({ activeBusinessId: fullCalzado.id });
    });
    expect(await screen.findByText("1 de 2 coincide")).toBeInTheDocument();
    expect(screen.queryByLabelText("Bolívares recibidos")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buscar en otros negocios" })).toBeInTheDocument();
  });

  it("oculta los importes sin datos y permite reintentar cuando falla la consulta de órdenes", async () => {
    vi.spyOn(reportReader, "readCasheaWeeklyReportFile").mockResolvedValue(parsedTwoOrderReport);
    vi.mocked(businessesService.getAccessible).mockResolvedValue([fullCalzado]);
    vi.mocked(casheaService.getOrdersForReconciliation)
      .mockRejectedValueOnce(new Error("Network down"))
      .mockResolvedValueOnce([
        makeOrder({ id: "ord-1", order_number: "252095274" }),
        makeOrder({
          id: "ord-2",
          order_number: "252241702",
          sale_date: "2026-11-24",
          total_usd: 200,
          paid_today_usd: 100,
          financed_usd: 100,
        }),
      ]);

    renderReconcilePage();
    await uploadMockReportFile();

    expect(await screen.findByText("No se pudieron consultar las Órdenes Cashea.")).toBeInTheDocument();
    expect(screen.queryByText("0 / 2")).not.toBeInTheDocument();
    expect(screen.queryByText("Neto esperado")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("2 órdenes coinciden")).toBeInTheDocument();
  });

  it("reutiliza la misma clave requestId al reintentar un cobro conciliado y bloquea ajustes con cobertura parcial", async () => {
    vi.spyOn(reportReader, "readCasheaWeeklyReportFile").mockResolvedValue({
      ...parsedTwoOrderReport,
      summary: {
        ...parsedTwoOrderReport.summary,
        ivaWithheldUsd: 1.44,
        totalTechnologicalServicesUsd: 12.24,
        totalPayableUsd: 141.36,
      },
      alerts: { ...parsedTwoOrderReport.alerts, hasIvaWithholding: true, hasAnyAlert: true },
    });
    vi.mocked(businessesService.getAccessible).mockResolvedValue([fullCalzado]);
    vi.mocked(casheaService.getOrdersForReconciliation).mockResolvedValue([
      makeOrder({ id: "ord-1", order_number: "252095274", total_usd: 100, paid_today_usd: 40, financed_usd: 60 }),
    ]);
    vi.mocked(casheaService.registerDeposit)
      .mockRejectedValueOnce(new Error("Network down"))
      .mockResolvedValueOnce(makeDepositReceipt({ deposit_id: "dep-retry" }));

    renderReconcilePage();
    await uploadMockReportFile();

    // Partial coverage (1 of 2 orders): adjustment checkbox is disabled and cannot be applied
    const checkbox = await screen.findByRole("checkbox", { name: /Retención de IVA/i });
    expect(checkbox).toBeDisabled();
    expect(screen.getByText(/debes incluir todas las órdenes del reporte/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Revisar depósito/i }));
    fireEvent.change(await screen.findByLabelText("Bolívares recibidos"), { target: { value: "2121.60" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Acepto estas diferencias/i }));

    const submitButton = screen.getByRole("button", { name: "Registrar depósito" });
    await waitFor(() => expect(submitButton).toBeEnabled());

    fireEvent.click(submitButton);
    expect(await screen.findByText(/No se pudo registrar el Depósito Cashea/)).toBeInTheDocument();

    // Retry must send the exact same requestId
    fireEvent.click(submitButton);
    await waitFor(() => expect(casheaService.registerDeposit).toHaveBeenCalledTimes(2));

    const firstPayload = vi.mocked(casheaService.registerDeposit).mock.calls[0][1];
    const secondPayload = vi.mocked(casheaService.registerDeposit).mock.calls[1][1];
    expect(firstPayload.requestId).toBeTruthy();
    expect(secondPayload.requestId).toBe(firstPayload.requestId);
    expect(firstPayload.expectedOriginalNetUsd).toBe(53.04);
  });
});
