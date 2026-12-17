import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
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

    expect(dialog.querySelectorAll('input[data-numeric-input="true"]')).toHaveLength(1);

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
