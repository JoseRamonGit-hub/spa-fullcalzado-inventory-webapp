import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toServiceError } from "@/lib/errors";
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
      requestId: expect.any(String),
      orderId: order.id,
      reason: "customer_return",
      note: "Cambio registrado por el empleado.",
    });
    expect(casheaService.processReturn).not.toHaveBeenCalled();
    expect(returnsService.processReturn).not.toHaveBeenCalled();
  });

  it("permite ajustar una Orden Pendiente con reintento idempotente, avisa sobre fechas pasadas y maneja un cobro concurrente", async () => {
    const adjustSpy = vi
      .mocked(casheaService.adjustOrder)
      .mockRejectedValueOnce(new Error("Fallo temporal de red"))
      .mockResolvedValueOnce({
        ...order,
        order_number: "6400686",
        invoice_number: "1002",
        total_usd: 49,
        paid_today_usd: 19,
        financed_usd: 30,
        receivable_usd: 30,
        sale_total_usd: 50,
        discrepancy_usd: -1,
        has_pending_discrepancy: true,
        adjustment: {
          id: "adj-1",
          created_at: "2026-11-13T10:00:00Z",
          created_by: order.created_by,
          operator: { fullname: "Admin" },
          note: "Corrección de transcripción",
          previous_order_number: "6400685",
          new_order_number: "6400686",
          previous_invoice_number: "1001",
          new_invoice_number: "1002",
          previous_total_usd: 50,
          new_total_usd: 49,
          previous_paid_today_usd: 20,
          new_paid_today_usd: 19,
          previous_financed_usd: 30,
          new_financed_usd: 30,
          previous_coupon_usd: 0,
          new_coupon_usd: 0,
          previous_initial_coupon_usd: 0,
          new_initial_coupon_usd: 0,
        },
      });

    vi.mocked(casheaService.getOrders).mockResolvedValue([order]);
    const { row } = await renderCashea("pending");
    fireEvent.click(within(row).getByRole("button", { name: `Ajustar orden Cashea ${order.order_number}` }));

    const dialog = await screen.findByRole("alertdialog", { name: /Ajustar orden Cashea/ });
    expect(within(dialog).getByText("El Cierre de caja guardado de esa fecha no se recalculará.")).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText("N° de orden"), { target: { value: "6400686" } });
    fireEvent.change(within(dialog).getByLabelText("N° de factura"), { target: { value: "1002" } });
    fireEvent.change(within(dialog).getByLabelText("Total de la orden"), { target: { value: "49" } });
    fireEvent.change(within(dialog).getByLabelText("Inicial"), { target: { value: "19" } });

    expect(
      within(dialog).getByText(/Ajustar la Orden Cashea no modifica la Venta ni agrega o recalcula un recargo/i),
    ).toBeInTheDocument();

    const confirmTotal = within(dialog).getByRole("checkbox", { name: /Confirmo el total de la Orden Cashea/i });
    fireEvent.click(confirmTotal);
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Nota" }), {
      target: { value: "Corrección de transcripción" },
    });

    const saveButton = within(dialog).getByRole("button", { name: "Guardar ajuste" });
    fireEvent.click(saveButton);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/No se pudo ajustar la Orden Cashea/i);

    fireEvent.click(saveButton);
    await waitFor(() => expect(dialog).not.toBeInTheDocument());

    expect(adjustSpy).toHaveBeenCalledTimes(2);
    const firstRequestId = adjustSpy.mock.calls[0][1].requestId;
    expect(firstRequestId).toBeTruthy();
    expect(adjustSpy.mock.calls[1][1].requestId).toBe(firstRequestId);
    expect(adjustSpy.mock.calls[1][1]).toMatchObject({
      orderId: order.id,
      note: "Corrección de transcripción",
      order: {
        order_number: "6400686",
        invoice_number: "1002",
        total_usd: 49,
        paid_today_usd: 19,
        financed_usd: 30,
      },
    });

    // Reopen and verify concurrent collection error surfaces clearly
    adjustSpy.mockRejectedValueOnce(
      toServiceError({
        code: "P0001",
        message: "Una Orden Cashea Cobrada no se ajusta: primero revierte su depósito",
      }),
    );
    const updatedRow = await screen.findByRole("row", {
      name: `Ver detalle de la orden Cashea ${order.order_number}`,
    });
    fireEvent.click(within(updatedRow).getByRole("button", { name: `Ajustar orden Cashea ${order.order_number}` }));
    const raceDialog = await screen.findByRole("alertdialog", { name: /Ajustar orden Cashea/ });
    fireEvent.change(within(raceDialog).getByLabelText("N° de factura"), { target: { value: "1009" } });
    fireEvent.change(within(raceDialog).getByRole("textbox", { name: "Nota" }), {
      target: { value: "Otro ajuste" },
    });
    fireEvent.click(within(raceDialog).getByRole("button", { name: "Guardar ajuste" }));
    expect(await within(raceDialog).findByRole("alert")).toHaveTextContent(
      "Una Orden Cashea Cobrada no se ajusta: primero revierte su depósito",
    );
  });

  it("anula por Error de registro con clave de reintento estable, sin generar devolución y reflejando cobro concurrente", async () => {
    const voidSpy = vi
      .mocked(casheaService.voidOrder)
      .mockRejectedValueOnce(new Error("Fallo temporal de red"))
      .mockResolvedValueOnce({
        id: order.id,
        business_id: order.business_id,
        sale_id: order.sale_id,
        sale_date: order.sale_date,
        order_number: order.order_number,
        invoice_number: order.invoice_number,
        total_usd: order.total_usd,
        paid_today_usd: order.paid_today_usd,
        financed_usd: order.financed_usd,
        coupon_usd: 0,
        initial_coupon_usd: 0,
        receivable_usd: order.financed_usd,
        status: "voided",
        voided_at: "2026-11-24T14:00:00Z",
        voided_by: order.created_by,
        void_reason: "registration_error",
        void_note: "Asociación equivocada",
        void_exchange_rate: null,
        can_reattach: true,
      });

    vi.mocked(casheaService.getOrders).mockResolvedValue([order]);
    const { row } = await renderCashea("pending");
    fireEvent.click(within(row).getByRole("button", { name: `Anular orden Cashea ${order.order_number}` }));

    const dialog = await screen.findByRole("alertdialog", { name: /Anular orden Cashea/ });
    fireEvent.click(within(dialog).getByRole("radio", { name: /Error de registro/i }));
    expect(
      within(dialog).getByText(/Retira la asociación de Cashea sin registrar una devolución/i),
    ).toBeInTheDocument();

    fireEvent.change(within(dialog).getByRole("textbox", { name: "Nota" }), {
      target: { value: "  Asociación equivocada  " },
    });

    const confirmButton = within(dialog).getByRole("button", { name: "Anular orden" });
    fireEvent.click(confirmButton);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/No se pudo anular la Orden Cashea/i);

    fireEvent.click(confirmButton);
    await waitFor(() => expect(dialog).not.toBeInTheDocument());

    expect(voidSpy).toHaveBeenCalledTimes(2);
    expect(voidSpy.mock.calls[0][1].requestId).toBe(voidSpy.mock.calls[1][1].requestId);
    expect(voidSpy.mock.calls[1][1]).toMatchObject({
      orderId: order.id,
      reason: "registration_error",
      note: "Asociación equivocada",
    });
    expect(casheaService.processReturn).not.toHaveBeenCalled();
    expect(returnsService.processReturn).not.toHaveBeenCalled();

    // Concurrent collection rejection on void
    voidSpy.mockRejectedValueOnce(
      toServiceError({
        code: "P0001",
        message: "Una Orden Cashea Cobrada no se anula: primero revierte su depósito",
      }),
    );
    const reopenedRow = await screen.findByRole("row", {
      name: `Ver detalle de la orden Cashea ${order.order_number}`,
    });
    fireEvent.click(within(reopenedRow).getByRole("button", { name: `Anular orden Cashea ${order.order_number}` }));
    const raceDialog = await screen.findByRole("alertdialog", { name: /Anular orden Cashea/ });
    fireEvent.click(within(raceDialog).getByRole("radio", { name: /Error de registro/i }));
    fireEvent.change(within(raceDialog).getByRole("textbox", { name: "Nota" }), {
      target: { value: "Intento tras cobro" },
    });
    fireEvent.click(within(raceDialog).getByRole("button", { name: "Anular orden" }));
    expect(await within(raceDialog).findByRole("alert")).toHaveTextContent(
      "Una Orden Cashea Cobrada no se anula: primero revierte su depósito",
    );
  });
});
