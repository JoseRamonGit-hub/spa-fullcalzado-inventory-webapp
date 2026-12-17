import { useRef, useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NumericInput } from "./numeric-input";

function ControlledNumericInput({
  initialValue = null,
  decimalScale = 2,
  onValueChangeSpy,
}: {
  initialValue?: number | null;
  decimalScale?: number;
  onValueChangeSpy?: (value: number | null) => void;
}) {
  const [value, setValue] = useState<number | null>(initialValue);
  return (
    <>
      <NumericInput
        aria-label="Monto"
        value={value}
        decimalScale={decimalScale}
        onValueChange={(next) => {
          setValue(next);
          onValueChangeSpy?.(next);
        }}
      />
      <button type="button" onClick={() => setValue(null)}>
        Limpiar
      </button>
      <button type="button" onClick={() => setValue(12500.5)}>
        Asignar
      </button>
      <output data-testid="numeric-value">{value === null ? "null" : String(value)}</output>
    </>
  );
}

describe("NumericInput", () => {
  it("formatea miles con coma y decimales con punto al escribir o pegar", () => {
    const spy = vi.fn();
    render(<ControlledNumericInput onValueChangeSpy={spy} />);

    const input = screen.getByLabelText("Monto");
    expect(input).toHaveValue("");
    expect(input).toHaveAttribute("inputmode", "decimal");

    fireEvent.change(input, { target: { value: "10000.81" } });
    expect(input).toHaveValue("10,000.81");
    expect(screen.getByTestId("numeric-value")).toHaveTextContent("10000.81");
    expect(spy).toHaveBeenLastCalledWith(10000.81);

    fireEvent.change(input, { target: { value: "1,234,567.89" } });
    expect(input).toHaveValue("1,234,567.89");
    expect(screen.getByTestId("numeric-value")).toHaveTextContent("1234567.89");
  });

  it("limita decimales según decimalScale e impide negativos por defecto", () => {
    render(<ControlledNumericInput decimalScale={2} />);
    const input = screen.getByLabelText("Monto");

    fireEvent.change(input, { target: { value: "92.815" } });
    expect(input).toHaveValue("92.81");
    expect(screen.getByTestId("numeric-value")).toHaveTextContent("92.81");

    fireEvent.change(input, { target: { value: "-50" } });
    expect(input).toHaveValue("50");
    expect(screen.getByTestId("numeric-value")).toHaveTextContent("50");
  });

  it("soporta enteros (decimalScale=0) con teclado numérico y formato de miles", () => {
    render(<ControlledNumericInput decimalScale={0} />);
    const input = screen.getByLabelText("Monto");
    expect(input).toHaveAttribute("inputmode", "numeric");

    fireEvent.change(input, { target: { value: "1250.99" } });
    expect(input).toHaveValue("1,250");
    expect(screen.getByTestId("numeric-value")).toHaveTextContent("1250");
  });

  it("soporta tasas con hasta 4 decimales", () => {
    render(<ControlledNumericInput decimalScale={4} />);
    const input = screen.getByLabelText("Monto");

    fireEvent.change(input, { target: { value: "1234.56789" } });
    expect(input).toHaveValue("1,234.5678");
    expect(screen.getByTestId("numeric-value")).toHaveTextContent("1234.5678");
  });

  it("distingue cero de vacío y sincroniza cambios programáticos sin disparar onValueChange", () => {
    const spy = vi.fn();
    render(<ControlledNumericInput initialValue={0} onValueChangeSpy={spy} />);
    const input = screen.getByLabelText("Monto");

    expect(input).toHaveValue("0");
    expect(spy).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "" } });
    expect(input).toHaveValue("");
    expect(screen.getByTestId("numeric-value")).toHaveTextContent("null");
    expect(spy).toHaveBeenLastCalledWith(null);

    spy.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Asignar" }));
    expect(input).toHaveValue("12,500.5");
    expect(spy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Limpiar" }));
    expect(input).toHaveValue("");
    expect(spy).not.toHaveBeenCalled();
  });

  it("conserva el separador decimal intermedio mientras el usuario escribe", () => {
    render(<ControlledNumericInput />);
    const input = screen.getByLabelText("Monto");

    fireEvent.change(input, { target: { value: "10000" } });
    expect(input).toHaveValue("10,000");

    fireEvent.change(input, { target: { value: "10,000." } });
    expect(input).toHaveValue("10,000.");

    fireEvent.change(input, { target: { value: "10,000.8" } });
    expect(input).toHaveValue("10,000.8");

    fireEvent.change(input, { target: { value: "10,000.81" } });
    expect(input).toHaveValue("10,000.81");

    fireEvent.change(input, { target: { value: "" } });
    fireEvent.change(input, { target: { value: "." } });
    expect(input).toHaveValue(".");
    expect(screen.getByTestId("numeric-value")).toHaveTextContent("null");

    fireEvent.change(input, { target: { value: ".5" } });
    expect(input).toHaveValue("0.5");
    expect(screen.getByTestId("numeric-value")).toHaveTextContent("0.5");

    fireEvent.change(input, { target: { value: "0.50" } });
    expect(input).toHaveValue("0.50");
    expect(screen.getByTestId("numeric-value")).toHaveTextContent("0.5");
  });

  it("emite null (nunca NaN) al perder foco con un punto suelto y limita dígitos para preservar precisión", () => {
    const spy = vi.fn();
    render(<ControlledNumericInput onValueChangeSpy={spy} />);
    const input = screen.getByLabelText("Monto");

    fireEvent.change(input, { target: { value: "." } });
    fireEvent.blur(input);
    expect(input).toHaveValue("");
    expect(screen.getByTestId("numeric-value")).toHaveTextContent("null");
    expect(spy).toHaveBeenLastCalledWith(null);

    fireEvent.change(input, { target: { value: "1234567890123.45" } });
    expect(input).toHaveValue("1,234,567,890,123.45");

    fireEvent.change(input, { target: { value: "12345678901234.56" } });
    expect(input).toHaveValue("1,234,567,890,123.45");
  });

  it("reenvía ref al elemento input real", () => {
    function RefHarness() {
      const ref = useRef<HTMLInputElement>(null);
      return (
        <>
          <NumericInput aria-label="Con ref" value={null} onValueChange={vi.fn()} ref={ref} />
          <button type="button" onClick={() => ref.current?.focus()}>
            Enfocar
          </button>
        </>
      );
    }

    render(<RefHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Enfocar" }));
    expect(screen.getByLabelText("Con ref")).toHaveFocus();
  });
});
