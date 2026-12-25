import { describe, expect, it } from "vitest";
import {
  formatCalendarDateForBackend,
  formatCurrencyUSD,
  formatCurrencyVES,
  formatExchangeRate,
  formatInteger,
  formatPercent,
} from "./formatters";

describe("formatCurrencyUSD", () => {
  it("formatea a dos decimales y evita cero negativo", () => {
    expect(formatCurrencyUSD(49.2)).toBe("$49.20");
    expect(formatCurrencyUSD(-10.075)).toBe("-$10.08");
    expect(formatCurrencyUSD(-0)).toBe("$0.00");
  });
});

describe("formatCurrencyVES", () => {
  it("incluye la moneda por defecto", () => {
    expect(formatCurrencyVES(3_334.5)).toBe("3.334,50 Bs.");
    expect(formatCurrencyVES(4_488.74)).toBe("4.488,74 Bs.");
  });

  it("permite omitir la moneda cuando la interfaz ya la etiqueta", () => {
    expect(formatCurrencyVES(3_334.5, { includeCurrency: false })).toBe("3.334,50");
  });
});

describe("formatExchangeRate", () => {
  it("conserva hasta cuatro decimales en tasas y mantiene mínimo dos", () => {
    expect(formatExchangeRate(90)).toBe("90,00 Bs.");
    expect(formatExchangeRate(91.2345)).toBe("91,2345 Bs.");
    expect(formatExchangeRate(91.2345, { includeCurrency: false })).toBe("91,2345");
    expect(formatExchangeRate(91.234)).toBe("91,234 Bs.");
  });
});

describe("formatCalendarDateForBackend", () => {
  it("preserva el día elegido en el calendario sin convertirlo a Caracas", () => {
    expect(formatCalendarDateForBackend(new Date(2026, 7, 8))).toBe("2026-08-08");
  });
});

describe("formatPercent", () => {
  it("usa la coma decimal y separa el signo de porcentaje", () => {
    expect(formatPercent(4)).toBe("4 %");
    expect(formatPercent(12.5)).toBe("12,5 %");
  });
});

describe("formatInteger", () => {
  it("usa el separador de miles venezolano", () => {
    expect(formatInteger(1350)).toBe("1.350");
  });
});
