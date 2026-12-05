import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useCasheaOrderForm } from "../hooks/use-cashea-order-form";
import type { CasheaOrderDraft } from "../cashea-order-draft";
import { CasheaOrderFields } from "./cashea-order-fields";
import { PasteCasheaSummaryButton } from "./paste-cashea-summary-button";

function CasheaOrderFieldsHarness({
  saleTotalUsd = 100,
  editableCoupon = false,
  initialDraft,
}: {
  saleTotalUsd?: number;
  editableCoupon?: boolean;
  initialDraft?: CasheaOrderDraft;
}) {
  const orderForm = useCasheaOrderForm(saleTotalUsd, initialDraft);
  return (
    <TooltipProvider>
      <PasteCasheaSummaryButton orderForm={orderForm} />
      <CasheaOrderFields orderForm={orderForm} editableCoupon={editableCoupon} />
      <div hidden data-testid="valid-order">
        {JSON.stringify(orderForm.evaluation.order)}
      </div>
    </TooltipProvider>
  );
}

const DEBE_PAGAR = "# Orden\n6400685\nTotal\n$ 185.6\nCobrar hoy\n$ 92.80\nFinanciado\n$ 92.80\nID\n551-000738";

const COUPON_DETAIL = [
  "Detalle de orden #253411102",
  "Plan de pago de $79.00",
  "QR",
  "Pagada",
  "Por Otro",
  "$31.60",
  "Canal de venta",
  "QR",
  "Beneficio aplicado",
  "-$10.00",
  "Descuento aplicado",
  "Factura",
  "0029",
].join("\n");

const readClipboardText = vi.fn<() => Promise<string>>();

/** Simula copiar `text` en el panel de Cashea y pulsar «Pegar resumen». */
async function pasteSummary(text: string) {
  readClipboardText.mockResolvedValueOnce(text);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Pegar resumen" }));
  });
}

describe("PasteCasheaSummaryButton", () => {
  beforeEach(() => {
    readClipboardText.mockReset();
    vi.mocked(toast.error).mockClear();
    Object.defineProperty(navigator, "clipboard", { value: { readText: readClipboardText }, configurable: true });
  });

  it("rellena los campos reconocidos al pegar el resumen copiado", async () => {
    render(<CasheaOrderFieldsHarness saleTotalUsd={185.6} />);

    await pasteSummary(DEBE_PAGAR);

    expect(screen.getByLabelText("N° de orden")).toHaveValue("6400685");
    expect(screen.getByLabelText("N° de factura")).toHaveValue("551-000738");
    expect(screen.getByLabelText("Total de la orden")).toHaveValue("185.60");
    expect(screen.getByLabelText("Inicial")).toHaveValue("92.80");
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("92.80");
  });

  it("rellena una Inicial de cero al pegar el resumen «Debe pagar»", async () => {
    render(<CasheaOrderFieldsHarness saleTotalUsd={100} />);

    await pasteSummary("# Orden 6400685 Total $100 Cobrar hoy $0 Financiado $100 ID 551-000738");

    expect(screen.getByLabelText("Inicial")).toHaveValue("0.00");
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("100.00");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("avisa si los montos pegados no cuadran y recalcula el financiado al editar el total", async () => {
    render(<CasheaOrderFieldsHarness saleTotalUsd={120} />);

    await pasteSummary("Total $ 100 Cobrar hoy $ 40 Financiado $ 50");

    const financed = screen.getByLabelText("Monto financiado");
    expect(financed).toBeDisabled();
    expect(financed).toHaveValue("50.00");
    expect(screen.getByRole("alert")).toHaveTextContent("Faltan $10.00");
    expect(screen.queryByText(/menor que la venta/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Total de la orden"), { target: { value: "110" } });
    expect(financed).toHaveValue("70.00");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText(/menor que la venta/)).toBeInTheDocument();
  });

  it("rellena los cinco campos al pegar el detalle con plan de pago", async () => {
    render(<CasheaOrderFieldsHarness saleTotalUsd={41} />);

    await pasteSummary(
      [
        "Detalle de orden #249663589",
        "Factura",
        "19 Nov 2026",
        "Plan de pago de $41.00",
        "QR",
        "Pagada",
        "Por Otro",
        "$24.60",
        "19 Nov 2026",
        "Pagada",
        "$5.46",
        "Canal de venta",
        "QR",
        "Factura",
        "0011",
      ].join("\n"),
    );

    expect(screen.getByLabelText("N° de orden")).toHaveValue("249663589");
    expect(screen.getByLabelText("N° de factura")).toHaveValue("0011");
    expect(screen.getByLabelText("Total de la orden")).toHaveValue("41.00");
    expect(screen.getByLabelText("Inicial")).toHaveValue("24.60");
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("16.40");
  });

  it("calcula sin campos de cupón la parte que cubre la inicial al pegar el detalle de Cashea", async () => {
    render(<CasheaOrderFieldsHarness saleTotalUsd={89} />);
    await pasteSummary(COUPON_DETAIL);

    const total = screen.getByLabelText("Total de la orden");
    expect(total).toHaveValue("89.00");
    expect(total).toHaveAccessibleDescription("Cupón -$10.00");
    expect(screen.getByLabelText("Inicial")).toHaveValue("31.60");
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("53.40");
    expect(screen.queryByLabelText(/cupón/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Agregar cupón" })).not.toBeInTheDocument();
    expect(screen.getByTestId("valid-order")).toHaveTextContent('"coupon_usd":10,"initial_coupon_usd":4');
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/confirma la diferencia/i)).not.toBeInTheDocument();

    fireEvent.change(total, { target: { value: "90" } });
    expect(total).toHaveAccessibleDescription("Cupón -$10.00");
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("54.45");

    fireEvent.change(total, { target: { value: "5" } });
    expect(screen.getByRole("alert")).toHaveTextContent("El cupón ($10.00) supera el total de la orden.");

    await pasteSummary(DEBE_PAGAR);
    expect(screen.getByLabelText("Total de la orden")).not.toHaveAccessibleDescription();
    expect(screen.queryByText(/Cupón -\$10\.00/)).not.toBeInTheDocument();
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
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("53.40");
    expect(screen.getByTestId("valid-order")).toHaveTextContent('"coupon_usd":10,"initial_coupon_usd":4');

    fireEvent.click(screen.getByRole("button", { name: "Quitar cupón" }));
    expect(screen.queryByLabelText("Cupón aplicado")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Agregar cupón" })).toHaveFocus();
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("57.40");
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
          totalUsd: "89.00",
          paidTodayUsd: "31.60",
          financedUsd: "52.40",
          couponUsd: "10.00",
          initialCouponUsd: "5.00",
        }}
      />,
    );

    expect(screen.getByLabelText("Cupón aplicado")).toHaveValue("10.00");
    expect(screen.queryByRole("button", { name: "Agregar cupón" })).not.toBeInTheDocument();
    expect(screen.getByTestId("valid-order")).toHaveTextContent('"initial_coupon_usd":5');

    fireEvent.change(screen.getByLabelText("Cupón aplicado"), { target: { value: "10" } });
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("53.40");
    expect(screen.getByTestId("valid-order")).toHaveTextContent('"initial_coupon_usd":4');
  });

  it("abre el cupón aplicado al pegar un detalle con cupón", async () => {
    render(<CasheaOrderFieldsHarness saleTotalUsd={89} editableCoupon />);
    await pasteSummary(COUPON_DETAIL);

    expect(screen.getByLabelText("Cupón aplicado")).toHaveValue("10.00");
    expect(screen.getByLabelText("Total de la orden")).not.toHaveAccessibleDescription();
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("53.40");
  });

  it("combina el cupón y la inicial pegados en fragmentos de la misma orden", async () => {
    render(<CasheaOrderFieldsHarness saleTotalUsd={89} />);
    await pasteSummary("# Orden 253411102 Total $89 Cobrar hoy $31.60 ID 0029");
    await pasteSummary(
      "Detalle de orden #253411102\nPlan de pago de $79.00\nCanal de venta\nBeneficio aplicado\n-$10.00\nDescuento aplicado",
    );

    expect(screen.getByLabelText("Monto financiado")).toHaveValue("53.40");

    await pasteSummary("# Orden 253411102 Cobrar hoy $39.50");

    expect(screen.getByLabelText("Monto financiado")).toHaveValue("44.50");
    expect(screen.getByTestId("valid-order")).toHaveTextContent('"initial_coupon_usd":5');
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("una orden distinta descarta los campos de la anterior", async () => {
    render(<CasheaOrderFieldsHarness saleTotalUsd={185.6} />);

    await pasteSummary("Total $ 185.6 Cobrar hoy $ 92.80 Financiado $ 92.80");
    fireEvent.change(screen.getByLabelText("N° de orden"), { target: { value: "6400685" } });
    fireEvent.change(screen.getByLabelText("N° de factura"), { target: { value: "551-000738" } });

    await pasteSummary("# Orden 6400700 Total $ 120");

    expect(screen.getByLabelText("N° de orden")).toHaveValue("6400700");
    expect(screen.getByLabelText("N° de factura")).toHaveValue("");
    expect(screen.getByLabelText("Total de la orden")).toHaveValue("120.00");
    expect(screen.getByLabelText("Inicial")).toHaveValue("");
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("");
  });

  it("un texto irreconocible no cambia ni marca con error ningún campo", async () => {
    render(<CasheaOrderFieldsHarness />);

    fireEvent.change(screen.getByLabelText("N° de orden"), { target: { value: "6400685" } });
    await pasteSummary("hola");

    expect(screen.getByLabelText("N° de orden")).toHaveValue("6400685");
    expect(screen.getByLabelText("Total de la orden")).toHaveValue("");
    expect(screen.queryByText("Campo obligatorio")).not.toBeInTheDocument();
  });

  it("conserva los datos al reescribir el mismo número y los limpia al sustituirlo", async () => {
    render(<CasheaOrderFieldsHarness />);
    await pasteSummary(DEBE_PAGAR);
    const number = screen.getByLabelText("N° de orden");
    fireEvent.focus(number);
    fireEvent.change(number, { target: { value: "6" } });
    fireEvent.change(number, { target: { value: "6400685" } });
    fireEvent.blur(number);
    expect(screen.getByLabelText("N° de factura")).toHaveValue("551-000738");
    fireEvent.focus(number);
    fireEvent.change(number, { target: { value: "6400685 " } });
    fireEvent.change(number, { target: { value: "777777" } });
    fireEvent.blur(number);
    expect(screen.getByLabelText("N° de factura")).toHaveValue("");
    expect(screen.getByLabelText("Total de la orden")).toHaveValue("");
  });

  it("descarta el número anterior si el fragmento identifica otra factura", async () => {
    render(<CasheaOrderFieldsHarness />);
    await pasteSummary(DEBE_PAGAR);
    await pasteSummary("Factura B-002 Total $89 Cobrar hoy $31.60 Financiado $57.40");
    expect(screen.getByLabelText("N° de orden")).toHaveValue("");
    expect(screen.getByLabelText("N° de factura")).toHaveValue("B-002");
  });

  it("avisa si no puede leer el portapapeles y deja los campos como estaban", async () => {
    render(<CasheaOrderFieldsHarness />);
    readClipboardText.mockRejectedValueOnce(new DOMException("Denied", "NotAllowedError"));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Pegar resumen" }));
    });

    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("portapapeles"));
    expect(screen.getByLabelText("Total de la orden")).toHaveValue("");
  });
});
