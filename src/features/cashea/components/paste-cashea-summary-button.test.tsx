import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useCasheaOrderForm } from "../hooks/useCasheaOrderForm";
import { CasheaOrderFields, CasheaOrderNotices } from "./cashea-order-fields";
import { PasteCasheaSummaryButton } from "./paste-cashea-summary-button";

function PasteSummaryHarness({
  saleTotalUsd = 100,
  editableCoupon = false,
}: {
  saleTotalUsd?: number;
  editableCoupon?: boolean;
}) {
  const orderForm = useCasheaOrderForm(saleTotalUsd);
  return (
    <TooltipProvider>
      <PasteCasheaSummaryButton orderForm={orderForm} />
      <CasheaOrderFields orderForm={orderForm} editableCoupon={editableCoupon} />
      <CasheaOrderNotices orderForm={orderForm} />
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
    render(<PasteSummaryHarness saleTotalUsd={185.6} />);

    await pasteSummary(DEBE_PAGAR);

    expect(screen.getByLabelText("N° de orden")).toHaveValue("6400685");
    expect(screen.getByLabelText("N° de factura")).toHaveValue("551-000738");
    expect(screen.getByLabelText("Total de la orden")).toHaveValue("185.60");
    expect(screen.getByLabelText("Inicial")).toHaveValue("92.80");
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("92.80");
  });

  it("avisa si los montos pegados no cuadran y recalcula el financiado al editar el total", async () => {
    render(<PasteSummaryHarness saleTotalUsd={120} />);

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

  it("calcula sin campos de cupón la parte que cubre la inicial al pegar el detalle de Cashea", async () => {
    render(<PasteSummaryHarness saleTotalUsd={89} />);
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

    fireEvent.change(total, { target: { value: "90" } });
    expect(total).toHaveAccessibleDescription("Cupón -$10.00");
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("54.45");

    fireEvent.change(total, { target: { value: "5" } });
    expect(screen.getByRole("alert")).toHaveTextContent("El cupón ($10.00) supera el total de la orden.");

    await pasteSummary(DEBE_PAGAR);
    expect(screen.getByLabelText("Total de la orden")).not.toHaveAccessibleDescription();
    expect(screen.queryByText(/Cupón -\$10\.00/)).not.toBeInTheDocument();
  });

  it("abre el cupón aplicado al pegar un detalle con cupón cuando es editable", async () => {
    render(<PasteSummaryHarness saleTotalUsd={89} editableCoupon />);
    await pasteSummary(COUPON_DETAIL);

    expect(screen.getByLabelText("Cupón aplicado")).toHaveValue("10.00");
    expect(screen.getByLabelText("Total de la orden")).not.toHaveAccessibleDescription();
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("53.40");
  });

  it("combina el cupón y la inicial pegados en fragmentos de la misma orden", async () => {
    render(<PasteSummaryHarness saleTotalUsd={89} />);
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

  it("descarta los campos anteriores al pegar otra orden o factura distinta", async () => {
    render(<PasteSummaryHarness saleTotalUsd={185.6} />);

    await pasteSummary(DEBE_PAGAR);
    await pasteSummary("# Orden 6400700 Total $ 120");
    expect(screen.getByLabelText("N° de orden")).toHaveValue("6400700");
    expect(screen.getByLabelText("N° de factura")).toHaveValue("");
    expect(screen.getByLabelText("Total de la orden")).toHaveValue("120.00");
    expect(screen.getByLabelText("Inicial")).toHaveValue("");

    await pasteSummary(DEBE_PAGAR);
    await pasteSummary("Factura B-002 Total $89 Cobrar hoy $31.60 Financiado $57.40");
    expect(screen.getByLabelText("N° de orden")).toHaveValue("");
    expect(screen.getByLabelText("N° de factura")).toHaveValue("B-002");
  });

  it("un texto irreconocible no cambia ni marca con error ningún campo", async () => {
    render(<PasteSummaryHarness />);

    fireEvent.change(screen.getByLabelText("N° de orden"), { target: { value: "6400685" } });
    await pasteSummary("hola");

    expect(screen.getByLabelText("N° de orden")).toHaveValue("6400685");
    expect(screen.getByLabelText("Total de la orden")).toHaveValue("");
    expect(screen.queryByText("Campo obligatorio")).not.toBeInTheDocument();
  });

  it("avisa si no puede leer el portapapeles y deja los campos como estaban", async () => {
    render(<PasteSummaryHarness />);
    readClipboardText.mockRejectedValueOnce(new DOMException("Denied", "NotAllowedError"));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Pegar resumen" }));
    });

    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("portapapeles"));
    expect(screen.getByLabelText("Total de la orden")).toHaveValue("");
  });
});
