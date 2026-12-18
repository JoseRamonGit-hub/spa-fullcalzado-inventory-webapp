import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { casheaService } from "@/services/cashea-service";
import { returnsService } from "@/services/returns-service";
import type { CasheaOrder } from "@/types";
import { casheaTestOrder as order, createCasheaPageTestHarness } from "./cashea-page-test-harness";

const harness = createCasheaPageTestHarness();
const { renderCashea, renderCasheaEntry } = harness;

beforeEach(() => {
  harness.stubServices();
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

    await waitFor(() => expect(rescue).not.toBeInTheDocument());
    expect(casheaService.voidOrder).toHaveBeenCalledExactlyOnceWith(order.business_id, {
      orderId: order.id,
      reason: "customer_return",
      note: "Cambio registrado por el empleado.",
    });
    expect(casheaService.processReturn).not.toHaveBeenCalled();
    expect(returnsService.processReturn).not.toHaveBeenCalled();
  });
});
