import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { EMPTY_CASHEA_ORDER_DRAFT, type CasheaOrderDraft } from "./cashea-order-draft";
import { useCasheaOrderForm } from "./use-cashea-order-form";
import { CasheaOrderFields, CasheaOrderNotices } from "./cashea-order-fields";
import { CasheaOrderSection } from "./cashea-order-section";

function CasheaOrderFieldsHarness({
  saleTotalUsd = 100,
  editableCoupon = false,
  initialDraft,
  resetOnOrderNumberChange = true,
}: {
  saleTotalUsd?: number;
  editableCoupon?: boolean;
  initialDraft?: CasheaOrderDraft;
  resetOnOrderNumberChange?: boolean;
}) {
  const orderForm = useCasheaOrderForm(saleTotalUsd, { initialDraft, resetOnOrderNumberChange });
  return (
    <TooltipProvider>
      <CasheaOrderFields orderForm={orderForm} editableCoupon={editableCoupon} />
      <CasheaOrderNotices orderForm={orderForm} />
      <div hidden data-testid="valid-order">
        {JSON.stringify(orderForm.evaluation.order)}
      </div>
    </TooltipProvider>
  );
}

describe("CasheaOrderFields", () => {
  it("mantiene estable la banda de la venta hasta salir del importe", () => {
    function SaleHarness() {
      const orderForm = useCasheaOrderForm(100);
      return (
        <TooltipProvider>
          <CasheaOrderSection title="Pago con Cashea" orderForm={orderForm} />
        </TooltipProvider>
      );
    }
    render(<SaleHarness />);
    const total = screen.getByLabelText("Total de la orden");
    fireEvent.focus(total);
    fireEvent.change(total, { target: { value: "10" } });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    fireEvent.blur(total);
    expect(screen.getByRole("status")).toHaveTextContent("$90.00");
    fireEvent.focus(total);
    fireEvent.change(total, { target: { value: "100" } });
    expect(screen.getByRole("status")).toHaveTextContent("$90.00");
    fireEvent.blur(total);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("calcula el Monto financiado en un campo deshabilitado al editar el total o la Inicial", () => {
    render(<CasheaOrderFieldsHarness saleTotalUsd={185.6} />);
    const financed = screen.getByLabelText("Monto financiado");

    expect(financed).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Total de la orden"), { target: { value: "185.60" } });
    fireEvent.change(screen.getByLabelText("Inicial"), { target: { value: "92.8" } });
    expect(financed).toHaveValue("92.8");

    fireEvent.change(screen.getByLabelText("Total de la orden"), { target: { value: "150" } });
    expect(financed).toHaveValue("57.2");
    expect(financed).toBeDisabled();
  });

  it("formatea miles con coma y decimales con punto automáticamente en montos grandes", () => {
    render(<CasheaOrderFieldsHarness saleTotalUsd={10000.81} />);
    const total = screen.getByLabelText("Total de la orden");
    const paidToday = screen.getByLabelText("Inicial");
    const financed = screen.getByLabelText("Monto financiado");

    fireEvent.change(total, { target: { value: "10000.81" } });
    fireEvent.change(paidToday, { target: { value: "4000.81" } });

    expect(total).toHaveValue("10,000.81");
    expect(paidToday).toHaveValue("4,000.81");
    expect(financed).toHaveValue("6,000");
  });

  it("permite corregir el monto financiado y conserva el valor al volver a bloquearlo", () => {
    render(<CasheaOrderFieldsHarness />);
    const financed = screen.getByLabelText("Monto financiado");

    fireEvent.change(screen.getByLabelText("Total de la orden"), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText("Inicial"), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "Desbloquear monto financiado" }));

    expect(financed).toBeEnabled();
    expect(financed).toHaveFocus();
    fireEvent.change(financed, { target: { value: "59.99" } });
    fireEvent.click(screen.getByRole("button", { name: "Bloquear monto financiado" }));

    expect(financed).toBeDisabled();
    expect(financed).toHaveValue("59.99");
  });

  it("valida cada campo al salir o escribir sin marcar los demás y limpia el error al corregir", async () => {
    render(<CasheaOrderFieldsHarness />);

    const orderNumberInput = screen.getByLabelText("N° de orden");
    expect(screen.queryByText("Campo obligatorio")).not.toBeInTheDocument();

    fireEvent.blur(orderNumberInput);
    expect(await screen.findAllByText("Campo obligatorio")).toHaveLength(1);
    expect(orderNumberInput).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("N° de factura")).toHaveAttribute("aria-invalid", "false");
    expect(screen.getByLabelText("Monto financiado")).toHaveAttribute("aria-invalid", "false");

    fireEvent.change(orderNumberInput, { target: { value: "6400685" } });
    expect(screen.queryByText("Campo obligatorio")).not.toBeInTheDocument();

    const totalInput = screen.getByLabelText("Total de la orden");
    fireEvent.change(totalInput, { target: { value: "0" } });
    fireEvent.blur(totalInput);
    expect(await screen.findByText("Debe ser mayor a 0")).toBeInTheDocument();

    fireEvent.change(totalInput, { target: { value: "92.815" } });
    expect(totalInput).toHaveValue("92.81");
    expect(screen.queryByText("Debe ser mayor a 0")).not.toBeInTheDocument();
  });

  it("revalida el Monto financiado calculado cuando baja el total de la venta", async () => {
    const { rerender } = render(<CasheaOrderFieldsHarness saleTotalUsd={120} />);

    fireEvent.change(screen.getByLabelText("Total de la orden"), { target: { value: "120" } });
    fireEvent.change(screen.getByLabelText("Inicial"), { target: { value: "60" } });
    expect(screen.queryByText("No puede superar el total de la venta")).not.toBeInTheDocument();

    rerender(<CasheaOrderFieldsHarness saleTotalUsd={50} />);

    expect(await screen.findByText("No puede superar el total de la venta")).toBeInTheDocument();
  });

  it("avisa que el total de la orden difiere del total de la venta", () => {
    render(<CasheaOrderFieldsHarness saleTotalUsd={120} />);

    fireEvent.change(screen.getByLabelText("Total de la orden"), { target: { value: "100" } });

    expect(screen.getByText(/La orden es \$20\.00 menor que la venta/)).toBeInTheDocument();
  });

  it("agrega a demanda el cupón aplicado y calcula su parte en la inicial", () => {
    render(<CasheaOrderFieldsHarness saleTotalUsd={89} editableCoupon />);
    fireEvent.change(screen.getByLabelText("N° de orden"), { target: { value: "253411102" } });
    fireEvent.change(screen.getByLabelText("N° de factura"), { target: { value: "0029" } });
    fireEvent.change(screen.getByLabelText("Total de la orden"), { target: { value: "89" } });
    fireEvent.change(screen.getByLabelText("Inicial"), { target: { value: "31.60" } });
    expect(screen.queryByLabelText("Cupón aplicado")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Agregar cupón" }));
    const coupon = screen.getByLabelText("Cupón aplicado");
    expect(coupon).toHaveFocus();
    fireEvent.change(coupon, { target: { value: "10" } });
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("53.4");
    expect(screen.getByTestId("valid-order")).toHaveTextContent('"coupon_usd":10,"initial_coupon_usd":4');

    fireEvent.click(screen.getByRole("button", { name: "Quitar cupón" }));
    expect(screen.queryByLabelText("Cupón aplicado")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Agregar cupón" })).toHaveFocus();
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("57.4");
    expect(screen.getByTestId("valid-order")).not.toHaveTextContent('"coupon_usd"');
  });

  it("muestra el cupón aplicado de la orden y conserva su parte en la inicial mientras no cambien los montos", () => {
    render(
      <CasheaOrderFieldsHarness
        saleTotalUsd={89}
        editableCoupon
        initialDraft={{
          orderNumber: "253411102",
          invoiceNumber: "0029",
          totalUsd: 89,
          paidTodayUsd: 31.6,
          financedUsd: 52.4,
          couponUsd: 10,
          initialCouponUsd: 5,
        }}
      />,
    );

    expect(screen.getByLabelText("Cupón aplicado")).toHaveValue("10");
    expect(screen.queryByRole("button", { name: "Agregar cupón" })).not.toBeInTheDocument();
    expect(screen.getByTestId("valid-order")).toHaveTextContent('"initial_coupon_usd":5');

    fireEvent.change(screen.getByLabelText("Cupón aplicado"), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText("Cupón aplicado"), { target: { value: "10" } });
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("53.4");
    expect(screen.getByTestId("valid-order")).toHaveTextContent('"initial_coupon_usd":4');
  });

  it("conserva los datos al reescribir el mismo número y los limpia al sustituirlo en modo creación", () => {
    render(
      <CasheaOrderFieldsHarness
        saleTotalUsd={185.6}
        initialDraft={{
          ...EMPTY_CASHEA_ORDER_DRAFT,
          orderNumber: "6400685",
          invoiceNumber: "551-000738",
          totalUsd: 185.6,
          paidTodayUsd: 92.8,
          financedUsd: 92.8,
        }}
      />,
    );
    const number = screen.getByLabelText("N° de orden");
    fireEvent.focus(number);
    fireEvent.change(number, { target: { value: "6" } });
    fireEvent.change(number, { target: { value: "6400685" } });
    fireEvent.blur(number);
    expect(screen.getByLabelText("N° de factura")).toHaveValue("551-000738");

    fireEvent.focus(number);
    fireEvent.change(number, { target: { value: "777777" } });
    fireEvent.blur(number);
    expect(screen.getByLabelText("N° de factura")).toHaveValue("");
    expect(screen.getByLabelText("Total de la orden")).toHaveValue("");
  });

  it("conserva los demás campos al corregir el N° de orden en modo ajuste", () => {
    render(
      <CasheaOrderFieldsHarness
        saleTotalUsd={89}
        editableCoupon
        resetOnOrderNumberChange={false}
        initialDraft={{
          orderNumber: "253411102",
          invoiceNumber: "0029",
          totalUsd: 89,
          paidTodayUsd: 31.6,
          financedUsd: 53.4,
          couponUsd: 10,
          initialCouponUsd: 4,
        }}
      />,
    );

    const number = screen.getByLabelText("N° de orden");
    fireEvent.focus(number);
    fireEvent.change(number, { target: { value: "253411109" } });
    fireEvent.blur(number);

    expect(number).toHaveValue("253411109");
    expect(screen.getByLabelText("N° de factura")).toHaveValue("0029");
    expect(screen.getByLabelText("Total de la orden")).toHaveValue("89");
    expect(screen.getByLabelText("Inicial")).toHaveValue("31.6");
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("53.4");
    expect(screen.getByLabelText("Cupón aplicado")).toHaveValue("10");
    expect(screen.getByTestId("valid-order")).toHaveTextContent('"order_number":"253411109"');
  });
});
