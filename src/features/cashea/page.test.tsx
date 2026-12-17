import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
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

vi.unmock("@tanstack/react-router");
vi.mock("@/components/ui/calendar", () => ({ Calendar: () => null }));

vi.mock("@/services/cashea-service", () => ({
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

vi.mock("@/services/transactions-service", () => ({
  transactionsService: { getSaleLines: vi.fn().mockResolvedValue([]) },
}));

vi.mock("@/services/returns-service", () => ({
  returnsService: {
    getByOriginSale: vi.fn().mockResolvedValue([]),
    processReturn: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/services/exchange-rates-service", () => ({
  exchangeRatesService: { getCurrent: vi.fn().mockResolvedValue({ rate: 100 }) },
}));

vi.mock("@/services/products-service", () => ({
  productsService: { getAll: vi.fn().mockResolvedValue([]) },
}));

vi.mock("@/services/cash-closes-service", () => ({
  cashClosesService: { getAll: vi.fn().mockResolvedValue([]) },
}));

const harness = createCasheaPageTestHarness();
const { renderCashea, renderCasheaEntry } = harness;

beforeAll(() => {
  harness.stubMatchMedia();
});

afterEach(() => {
  harness.cleanup();
});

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
