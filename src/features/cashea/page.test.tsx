import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { productKeys } from "@/features/inventory";
import { movementKeys } from "@/features/movements";
import { transactionKeys } from "@/features/transactions";
import { casheaService } from "@/services/cashea-service";
import type { CasheaOrder } from "@/types";
import { formatCalendarDateString, formatDateTime } from "@/utils/formatters";
import {
  casheaTestOrder as order,
  collectedCasheaTestOrder as collectedOrder,
  createCasheaPageTestHarness,
} from "./cashea-page-test-harness";
import { resolveCasheaOrdersFilter } from "./data/cashea-filters";
import { casheaKeys } from "./data/use-cashea-queries";

const harness = createCasheaPageTestHarness();
const { renderCashea, renderCasheaEntry } = harness;

beforeEach(() => {
  harness.stubServices();
});

afterEach(() => {
  harness.cleanup();
});

describe("acciones de las órdenes Cashea", () => {
  it.each([
    { action: "Cobrar orden Cashea", dialog: /Cobrar orden Cashea/, status: "pending" },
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
    harness.setMobileViewport(true);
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
    expect(document.querySelector('[data-slot="data-table-footer"]')).toBeNull();
    expect(screen.queryByLabelText("Órdenes seleccionadas")).not.toBeInTheDocument();

    fireEvent.click(within(row).getByText(order.invoice_number));
    const detail = await screen.findByRole("dialog", { name: /6400685/ });
    expect(within(detail).queryByRole("button", { name: "Cobrar orden" })).not.toBeInTheDocument();
    expect(within(detail).queryByRole("button", { name: "Ajustar" })).not.toBeInTheDocument();
    expect(within(detail).queryByRole("button", { name: "Devolución / Cambio" })).not.toBeInTheDocument();
    expect(within(detail).queryByRole("button", { name: "Anular" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Conciliar reporte/ })).not.toBeInTheDocument();
  });

  it("muestra por separado Monto financiado ($53.40), Cupón ($4.00), Cuenta por cobrar ($57.40) y Neto esperado ($51.20)", async () => {
    const couponOrder: CasheaOrder = {
      ...order,
      id: "10000000-0000-4000-8000-000000000031",
      order_number: "6400777",
      invoice_number: "1777",
      total_usd: 89,
      paid_today_usd: 31.6,
      financed_usd: 53.4,
      coupon_usd: 10,
      initial_coupon_usd: 4,
      receivable_usd: 57.4,
      advance_discount_usd: 2.14,
      expected_net_usd: 51.2,
    };
    vi.mocked(casheaService.getOrders).mockResolvedValueOnce([couponOrder]);
    vi.mocked(casheaService.getOrder).mockResolvedValueOnce({
      ...couponOrder,
      activity: { adjustments: [], depositReversals: [] },
    });
    vi.mocked(casheaService.getReceivableSummary).mockResolvedValueOnce({
      orders_count: 1,
      total_usd: 89,
      paid_today_usd: 31.6,
      financed_usd: 53.4,
      initial_coupon_usd: 4,
      receivable_usd: 57.4,
      service_fee_usd: 3.56,
      iva_usd: 0.57,
      islr_usd: 0.07,
      advance_discount_usd: 2.14,
      expected_net_usd: 51.2,
      oldest_sale_date: couponOrder.sale_date,
    });

    await renderCasheaEntry("/receivables/cashea?status=pending");

    const summary = await screen.findByRole("region", { name: "Resumen de órdenes pendientes Cashea" });
    expect(within(summary).getByText("$53.40")).toBeInTheDocument();
    expect(within(summary).getByText("$51.20")).toBeInTheDocument();

    fireEvent.focus(within(summary).getByRole("button", { name: "Desglose del monto financiado pendiente" }));
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("Monto financiado$53.40");
    expect(tooltip).toHaveTextContent("(+) Cupón de cuota inicial+$4.00");
    expect(tooltip).toHaveTextContent("Cuenta por cobrar$57.40");

    const row = screen.getByRole("row", { name: "Ver detalle de la orden Cashea 6400777" });
    fireEvent.click(within(row).getByText("1777"));
    const detail = await screen.findByRole("dialog", { name: /6400777/ });
    expect(within(detail).getByText("Monto financiado")).toBeInTheDocument();
    expect(within(detail).getByText("$53.40")).toBeInTheDocument();
    expect(within(detail).getByText("Cupón de cuota inicial")).toBeInTheDocument();
    expect(within(detail).getByText("$4.00")).toBeInTheDocument();
    expect(within(detail).getByText("$2.14")).toBeInTheDocument();
    expect(within(detail).getByText("$51.20")).toBeInTheDocument();
  });

  it("conserva navegación entre pestañas de estado y muestra error recuperable cuando se rechaza el acceso", async () => {
    const { router } = await renderCashea("pending");
    fireEvent.click(screen.getByRole("radio", { name: /Cobradas/ }));
    expect(router.state.location.search).toEqual({ status: "collected" });

    vi.mocked(casheaService.getOrders).mockRejectedValueOnce(
      new Error("Negocio inexistente, inactivo o no autorizado"),
    );
    fireEvent.click(screen.getByRole("radio", { name: /Anuladas/ }));
    expect(await screen.findByText("No pudimos cargar las cuentas por cobrar Cashea")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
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

  it("muestra en el historial de la orden autor, momento, valores previos/nuevos de ajustes y autor de anulación", async () => {
    const voidedOrder: CasheaOrder = {
      ...order,
      id: "10000000-0000-4000-8000-000000000088",
      order_number: "6400888",
      invoice_number: "1888",
      status: "voided",
      voided_at: "2026-11-15T16:30:00Z",
      voided_by: "admin-1",
      void_reason: "registration_error",
      void_note: "Asociada a la venta equivocada",
      has_adjustments: true,
    };
    vi.mocked(casheaService.getOrders).mockResolvedValueOnce([voidedOrder]);
    vi.mocked(casheaService.getOrder).mockResolvedValueOnce({
      ...voidedOrder,
      void_operator: { fullname: "Maria Admin" },
      activity: {
        adjustments: [
          {
            id: "adj-88",
            created_at: "2026-11-13T15:00:00Z",
            created_by: "admin-1",
            operator: { fullname: "Carlos Admin" },
            note: "Corrección de transcripción",
            previous_order_number: "6400880",
            new_order_number: "6400888",
            previous_invoice_number: "1880",
            new_invoice_number: "1888",
            previous_total_usd: 50,
            new_total_usd: 50,
            previous_paid_today_usd: 25,
            new_paid_today_usd: 20,
            previous_financed_usd: 25,
            new_financed_usd: 30,
            previous_coupon_usd: 0,
            new_coupon_usd: 0,
            previous_initial_coupon_usd: 0,
            new_initial_coupon_usd: 0,
          },
        ],
        depositReversals: [],
      },
    });

    await renderCasheaEntry("/receivables/cashea?status=voided&from=2026-11-01&to=2026-11-30");

    const row = await screen.findByRole("row", { name: /6400888/ });
    fireEvent.click(within(row).getByText("1888"));
    const detail = await screen.findByRole("dialog", { name: /6400888/ });

    expect(await within(detail).findByText(/Maria Admin/)).toBeInTheDocument();
    expect(within(detail).getByText("Anulada · Error de registro")).toBeInTheDocument();
    expect(within(detail).getByText("Asociada a la venta equivocada")).toBeInTheDocument();
    expect(within(detail).getByText("Orden ajustada")).toBeInTheDocument();
    expect(within(detail).getByText(/Carlos Admin/)).toBeInTheDocument();
    expect(
      within(detail).getByText(
        /Orden #6400880 → #6400888 · Factura 1880 → 1888 · Inicial \$25\.00 → \$20\.00 · Monto financiado \$25\.00 → \$30\.00/,
      ),
    ).toBeInTheDocument();
    expect(within(detail).getByText(/Corrección de transcripción/)).toBeInTheDocument();
  });
});

describe("orden de la tabla Cashea", () => {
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
      receivable_usd: 124.5,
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
  });

  it("consulta el resumen del periodo por defecto (últimos 30 días) en Cobradas sin rango explícito", async () => {
    const defaultCollectedFilter = resolveCasheaOrdersFilter({ status: "collected" });
    vi.mocked(casheaService.getReceivableSummary).mockResolvedValueOnce({
      orders_count: 0,
      total_usd: 0,
      paid_today_usd: 0,
      financed_usd: 0,
      initial_coupon_usd: 0,
      receivable_usd: 0,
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
      receivable_usd: 60,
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
});

describe("discrepancias pendientes entre Venta y Orden Cashea", () => {
  it("muestra al Administrador ambos importes registrados y la diferencia pendiente sin generar discrepancia en órdenes cuadradas", async () => {
    const discrepantOrder: CasheaOrder = {
      ...order,
      id: "10000000-0000-4000-8000-000000000089",
      order_number: "153-DISC",
      invoice_number: "FAC-153",
      total_usd: 90,
      paid_today_usd: 36,
      financed_usd: 54,
      sale_total_usd: 89,
      discrepancy_usd: 1,
      has_pending_discrepancy: true,
      attached_at: "2026-11-12T15:00:00Z",
    };
    const matchedOrder: CasheaOrder = {
      ...order,
      id: "10000000-0000-4000-8000-000000000090",
      order_number: "153-MATCH",
      invoice_number: "FAC-154",
      total_usd: 50,
      paid_today_usd: 20,
      financed_usd: 30,
      sale_total_usd: 50,
      discrepancy_usd: 0,
      has_pending_discrepancy: false,
    };

    vi.mocked(casheaService.getOrders).mockResolvedValueOnce([discrepantOrder, matchedOrder]);
    vi.mocked(casheaService.getOrder).mockImplementation(async (_businessId, orderId) => {
      const target = orderId === discrepantOrder.id ? discrepantOrder : matchedOrder;
      return { ...target, activity: { adjustments: [], depositReversals: [] } };
    });

    await renderCasheaEntry("/receivables/cashea?status=pending");

    const discRow = await screen.findByRole("row", { name: /153-DISC/ });
    const matchRow = screen.getByRole("row", { name: /153-MATCH/ });
    expect(within(discRow).getByText("Discrepancia")).toBeInTheDocument();
    expect(within(matchRow).queryByText("Discrepancia")).not.toBeInTheDocument();

    fireEvent.click(within(discRow).getByText("FAC-153"));
    const discSheet = await screen.findByRole("dialog", { name: /153-DISC/ });
    expect(within(discSheet).getByText("Discrepancia pendiente")).toBeInTheDocument();
    const comparison = within(discSheet).getByRole("region", { name: "Discrepancia entre documentos" });
    expect(within(comparison).getByText("Venta registrada")).toBeInTheDocument();
    expect(within(comparison).getByText("$89.00")).toBeInTheDocument();
    expect(within(comparison).getByText("Orden Cashea")).toBeInTheDocument();
    expect(within(comparison).getByText("$90.00")).toBeInTheDocument();
    expect(within(comparison).getByText("+$1.00")).toBeInTheDocument();

    fireEvent.click(within(discSheet).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(within(matchRow).getByText("FAC-154"));
    const matchSheet = await screen.findByRole("dialog", { name: /153-MATCH/ });
    expect(within(matchSheet).queryByRole("region", { name: "Discrepancia entre documentos" })).not.toBeInTheDocument();
    expect(within(matchSheet).queryByText("Discrepancia pendiente")).not.toBeInTheDocument();
  });
});

describe("ciclo completo de cobro y reversión de depósito Cashea", () => {
  it("cobra una orden, invalida módulos dependientes, revierte el depósito y conserva la auditoría en la orden reabierta", async () => {
    const cycleOrder: CasheaOrder = { ...order, expected_net_usd: 26.52 };
    const collectedCycleOrder: CasheaOrder = {
      ...cycleOrder,
      status: "collected",
      deposit_id: "dep-cycle",
      collected_at: "2026-11-20T14:00:00Z",
    };
    let phase: "pending" | "collected" | "reverted" = "pending";

    vi.mocked(casheaService.getOrders).mockImplementation(async (_businessId, filter) => {
      if (filter.status === "pending") return phase === "collected" ? [] : [cycleOrder];
      if (filter.status === "collected") return phase === "collected" ? [collectedCycleOrder] : [];
      return [phase === "collected" ? collectedCycleOrder : cycleOrder];
    });
    vi.mocked(casheaService.getOrderCounts).mockImplementation(async () =>
      phase === "collected"
        ? { pending: 0, collected: 1, voided: 0, all: 1 }
        : { pending: 1, collected: 0, voided: 0, all: 1 },
    );
    vi.mocked(casheaService.getOrder).mockImplementation(async () => {
      if (phase === "collected") {
        return {
          ...collectedCycleOrder,
          deposit: {
            original_net_usd: 26.52,
            expected_net_usd: 26.52,
            report_adjustments: null,
            adjustment_note: null,
            report_business_id: null,
            report_business: null,
            operator: { fullname: "Maria Admin" },
          },
          activity: { adjustments: [], depositReversals: [] },
        };
      }
      return {
        ...cycleOrder,
        activity: {
          adjustments: [],
          depositReversals:
            phase === "reverted"
              ? [
                  {
                    deposit_id: "dep-cycle",
                    collected_at: "2026-11-20T14:00:00Z",
                    deposit: {
                      reverted_at: "2026-11-21T09:00:00Z",
                      revert_note: "Depósito aplicado a fecha incorrecta",
                      original_net_usd: 26.52,
                      expected_net_usd: 26.52,
                      report_adjustments: null,
                      adjustment_note: null,
                      operator: { fullname: "Maria Admin" },
                    },
                  },
                ]
              : [],
        },
      };
    });
    const depositFields = {
      business_id: cycleOrder.business_id,
      deposit_date: "2026-11-20",
      received_ves: 1060.8,
      applied_rate: 40,
      original_net_usd: null,
      expected_net_usd: 26.52,
      implied_rate: 40,
      difference_usd: 0,
      reference: "REF-CYCLE",
      report_business_id: null,
      report_adjustments: null,
      adjustment_note: null,
      created_by: cycleOrder.created_by,
      created_at: "2026-11-20T14:00:00Z",
    };
    vi.mocked(casheaService.getDeposit).mockResolvedValue({
      ...depositFields,
      id: "dep-cycle",
      reverted_at: null,
      reverted_by: null,
      revert_note: null,
      cashea_orders: [{ order_number: cycleOrder.order_number }],
    });
    const registerSpy = vi.spyOn(casheaService, "registerDeposit").mockImplementation(async () => {
      phase = "collected";
      return { ...depositFields, deposit_id: "dep-cycle", order_ids: [cycleOrder.id] };
    });
    const revertSpy = vi.spyOn(casheaService, "revertDeposit").mockImplementation(async () => {
      phase = "reverted";
      return {
        ...depositFields,
        deposit_id: "dep-cycle",
        reverted_at: "2026-11-21T09:00:00Z",
        reverted_by: cycleOrder.created_by,
        revert_note: "Depósito aplicado a fecha incorrecta",
        reopened_order_ids: [cycleOrder.id],
      };
    });

    const { queryClient } = await renderCasheaEntry("/receivables/cashea?status=pending");
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const pendingRow = await screen.findByRole("row", { name: /6400685/ });
    fireEvent.click(within(pendingRow).getByRole("button", { name: /Cobrar orden Cashea 6400685/ }));

    const collectDialog = await screen.findByRole("alertdialog", { name: /Cobrar orden Cashea/ });
    fireEvent.change(within(collectDialog).getByLabelText("Bolívares recibidos"), { target: { value: "1060.80" } });
    fireEvent.change(within(collectDialog).getByLabelText("Tasa aplicada"), { target: { value: "40" } });
    fireEvent.click(within(collectDialog).getByRole("button", { name: "Registrar depósito" }));

    await waitFor(() =>
      expect(registerSpy).toHaveBeenCalledWith(
        cycleOrder.business_id,
        expect.objectContaining({
          requestId: expect.any(String),
          orderIds: [cycleOrder.id],
          receivedVes: 1060.8,
          appliedRate: 40,
          expectedOriginalNetUsd: 26.52,
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: casheaKeys.business(cycleOrder.business_id) });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: transactionKeys.business(cycleOrder.business_id) });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: productKeys.business(cycleOrder.business_id) });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: movementKeys.business(cycleOrder.business_id) });

    invalidateSpy.mockClear();
    fireEvent.click(screen.getByRole("radio", { name: /Cobradas/ }));
    const collectedRow = await screen.findByRole("row", { name: /6400685/ });
    fireEvent.click(within(collectedRow).getByRole("button", { name: /Revertir depósito de la orden Cashea 6400685/ }));

    const revertDialog = await screen.findByRole("alertdialog", { name: /Revertir depósito Cashea/ });
    expect(await within(revertDialog).findByText("$26.52")).toBeInTheDocument();
    fireEvent.change(within(revertDialog).getByLabelText("Nota"), {
      target: { value: "Depósito aplicado a fecha incorrecta" },
    });
    fireEvent.click(within(revertDialog).getByRole("button", { name: "Revertir depósito" }));

    await waitFor(() =>
      expect(revertSpy).toHaveBeenCalledWith(
        cycleOrder.business_id,
        expect.objectContaining({
          requestId: expect.any(String),
          depositId: "dep-cycle",
          note: "Depósito aplicado a fecha incorrecta",
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: casheaKeys.business(cycleOrder.business_id) });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: transactionKeys.business(cycleOrder.business_id) });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: productKeys.business(cycleOrder.business_id) });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: movementKeys.business(cycleOrder.business_id) });

    fireEvent.click(screen.getByRole("radio", { name: /Pendientes/ }));
    const reopenedRow = await screen.findByRole("row", { name: /6400685/ });
    fireEvent.click(within(reopenedRow).getByText(cycleOrder.invoice_number));

    const detail = await screen.findByRole("dialog", { name: /6400685/ });
    expect(await within(detail).findByText("Depósito Cashea revertido")).toBeInTheDocument();
    expect(within(detail).getByText("Depósito aplicado a fecha incorrecta")).toBeInTheDocument();
    expect(within(detail).getByText("Cobrada en un Depósito Cashea")).toBeInTheDocument();
    expect(within(detail).getByText("Esperando Depósito Cashea")).toBeInTheDocument();
  });
});
