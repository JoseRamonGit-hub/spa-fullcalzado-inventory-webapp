import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { casheaService } from "@/services/cashea-service";
import { returnsService } from "@/services/returns-service";
import type { CasheaOrder } from "@/types";
import { formatDateForBackend, shiftCalendarDate } from "@/utils/formatters";
import { casheaTestOrder as order, createCasheaPageTestHarness } from "./cashea-page-test-harness";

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
