import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { casheaService } from "@/services/cashea-service";
import type { CasheaOrder } from "@/types";
import { formatCalendarDateString, formatDateTime } from "@/utils/formatters";
import {
  casheaTestOrder as order,
  collectedCasheaTestOrder as collectedOrder,
  createCasheaPageTestHarness,
} from "./cashea-page-test-harness";
import { resolveCasheaOrderCountFilters, resolveCasheaOrdersFilter } from "./data/cashea-filters";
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
});

describe("orden de la tabla Cashea", () => {
  it("separa el lunes 7 del domingo 6 de diciembre aunque el corte coincida con el cambio de página", async () => {
    const saleDates = [...Array<string>(20).fill("2026-12-07"), "2026-12-06", "2026-12-02", "2026-11-30", "2026-11-29"];
    const orders = saleDates.map((sale_date, index) => ({
      ...order,
      id: `order-${index}`,
      order_number: String(6400000 + index),
      sale_date,
    }));

    await renderCasheaEntry("/receivables/cashea?status=all&from=2026-11-29&to=2026-12-07", (client) => {
      client.setQueryData(
        casheaKeys.orderList(
          order.business_id,
          resolveCasheaOrdersFilter({ status: "all", from: "2026-11-29", to: "2026-12-07" }),
        ),
        orders,
      );
      client.setQueryData(
        casheaKeys.orderCounts(
          order.business_id,
          resolveCasheaOrderCountFilters({ from: "2026-11-29", to: "2026-12-07" }),
        ),
        {
          pending: orders.length,
          collected: 0,
          voided: 0,
          all: orders.length,
        },
      );
      client.setQueryData(casheaKeys.receivableSummary(order.business_id, { from: "2026-11-29", to: "2026-12-07" }), {
        orders_count: orders.length,
        total_usd: 50 * orders.length,
        paid_today_usd: 20 * orders.length,
        financed_usd: 30 * orders.length,
        initial_coupon_usd: 0,
        service_fee_usd: 0,
        iva_usd: 0,
        islr_usd: 0,
        advance_discount_usd: 0,
        expected_net_usd: 25 * orders.length,
        oldest_sale_date: "2026-11-29",
      });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    });

    expect(screen.getByRole("row", { name: "Ver detalle de la orden Cashea 6400020" })).toBeInTheDocument();
    const weekBoundaries = () =>
      screen
        .getAllByRole("row")
        .filter((row) => row.classList.contains("[&>td]:border-t-2"))
        .map((row) => row.querySelector("time")?.dateTime);
    expect(weekBoundaries()).toEqual(["2026-12-06", "2026-11-29"]);

    const dateHeader = screen.getByRole("columnheader", { name: /Fecha y hora/ });
    await act(async () => {
      fireEvent.click(within(dateHeader).getByRole("button"));
    });
    expect(weekBoundaries()).toEqual(["2026-11-30", "2026-12-07"]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    });
    expect(weekBoundaries()).toEqual([]);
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
});
