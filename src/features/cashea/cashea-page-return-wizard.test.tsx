import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cashClosesService } from "@/services/cash-closes-service";
import { casheaService } from "@/services/cashea-service";
import { exchangeRatesService } from "@/services/exchange-rates-service";
import { productsService } from "@/services/products-service";
import { returnsService } from "@/services/returns-service";
import { transactionsService } from "@/services/transactions-service";
import type { CasheaOrder } from "@/types";
import { formatCurrencyVES } from "@/utils/formatters";
import {
  casheaTestOrder as order,
  collectedCasheaTestOrder as collectedOrder,
  createCasheaPageTestHarness,
} from "./cashea-page-test-harness";

const harness = createCasheaPageTestHarness();
const { renderCashea, renderCasheaEntry } = harness;

beforeEach(() => {
  harness.stubServices();
});

afterEach(() => {
  harness.cleanup();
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

  it("registra un Cambio con Orden Cashea vigente y entrega un producto inactivo con existencias", async () => {
    vi.mocked(transactionsService.getSaleLines).mockResolvedValueOnce([
      {
        id: "tx-live",
        product_id: "prod-original",
        quantity: 1,
        price_usd: 25,
        products: { code: "ORI-01", description: "Producto original" },
      },
    ]);
    vi.mocked(productsService.getAll).mockResolvedValueOnce([
      {
        id: "prod-replacement",
        business_id: order.business_id,
        code: "CAM-01",
        description: "Producto de cambio",
        price_usd: 35,
        stock: 3,
        active: false,
        created_at: null,
        updated_at: null,
        stagnantSince: null,
        stagnantDays: null,
      },
    ]);
    vi.mocked(exchangeRatesService.getCurrent).mockResolvedValueOnce({ rate: 100 } as never);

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
    expect(cash).toHaveTextContent("Cliente paga");
    expect(cash).toHaveTextContent("$10.00");
    expect(cash).toHaveTextContent(formatCurrencyVES(1000));
    expect(dialog.getByText("Nueva compra")).toBeInTheDocument();
    expect(dialog.getByText("Producto de cambio")).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Confirmar cambio" }));

    await waitFor(() => expect(dialogElement).not.toBeInTheDocument());
    expect(returnsService.processReturn).toHaveBeenCalledExactlyOnceWith(order.business_id, {
      p_origin_sale_id: order.sale_id,
      p_pending_cashea_order_id: order.id,
      p_type: "exchange",
      p_returned_items: [{ product_id: "prod-original", quantity: 1, price_usd: 25, price_ves: 2500 }],
      p_new_items: [{ product_id: "prod-replacement", quantity: 1, price_usd: 35, price_ves: 3500 }],
      p_exchange_rate: 100,
      p_notes: undefined,
    });
    expect(casheaService.processReturn).not.toHaveBeenCalled();
  });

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
      expect(within(dialog).getByLabelText("Inicial")).toHaveValue("10");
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
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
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
    });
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

    await renderCasheaEntry("/receivables/cashea?status=pending");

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

    await waitFor(() => expect(dialog).not.toBeInTheDocument());

    expect(casheaService.processReturn).toHaveBeenCalledWith(order.business_id, {
      orderId: mismatchOrder.id,
      mode: "full_refund",
      returnedItems: [{ product_id: "prod-3u", quantity: 3 }],
      exchangeRate: 100,
      note: "Cliente devolvió las 3 unidades",
      useOrderTotalCredit: true,
    });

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
});
