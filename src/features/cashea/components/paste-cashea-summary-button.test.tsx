import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useCasheaOrderForm } from "../hooks/use-cashea-order-form";
import { CasheaOrderFields } from "./cashea-order-fields";
import { PasteCasheaSummaryButton } from "./paste-cashea-summary-button";

function CasheaOrderFieldsHarness({ saleTotalUsd = 100 }: { saleTotalUsd?: number }) {
  const orderForm = useCasheaOrderForm(saleTotalUsd);
  return (
    <TooltipProvider>
      <PasteCasheaSummaryButton orderForm={orderForm} />
      <CasheaOrderFields orderForm={orderForm} />
    </TooltipProvider>
  );
}

const DEBE_PAGAR = "# Orden\n6400685\nTotal\n$ 185.6\nCobrar hoy\n$ 92.80\nFinanciado\n$ 92.80\nID\n551-000738";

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

  it("separa el cupón de cuota inicial del monto financiado al pegar el detalle de Cashea", async () => {
    render(<CasheaOrderFieldsHarness saleTotalUsd={89} />);
    await pasteSummary(
      [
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
      ].join("\n"),
    );

    expect(screen.getByLabelText("Total de la orden")).toHaveValue("89.00");
    expect(screen.getByText("$79.00")).toBeVisible();
    expect(screen.getByLabelText("Inicial")).toHaveValue("31.60");
    expect(screen.getByLabelText("Cupón en inicial")).toHaveValue("4.00");
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("53.40");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Cupón -$10.00 Cashea cubre el descuento del cliente y reembolsa el cupón inicial sin comisión de adelanto.",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/confirma la diferencia/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Desbloquear cupón en inicial" }));
    fireEvent.change(screen.getByLabelText("Cupón en inicial"), { target: { value: "5.00" } });
    expect(screen.getByLabelText("Monto financiado")).toHaveValue("52.40");

    await pasteSummary(DEBE_PAGAR);
    expect(screen.queryByText(/cupón/i)).not.toBeInTheDocument();
    expect(screen.queryByText("$79.00")).not.toBeInTheDocument();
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
