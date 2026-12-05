import { describe, expect, it } from "vitest";
import { formatCurrencyUSD } from "@/utils/formatters";
import { getCasheaOrderAmountRows } from "./cashea-order-amount-rows";

const report = {
  total_usd: 1137.8,
  paid_today_usd: 639.98,
  financed_usd: 497.82,
  expected_net_usd: 426.03,
  advance_discount_usd: 19.91,
  iva_pct: 16,
  islr_pct: 2,
};

describe("deducciones de Cashea", () => {
  it("separa los servicios tecnológicos del descuento sobre lo financiado", () => {
    const rows = getCasheaOrderAmountRows(report);
    expect(rows.slice(3)).toEqual([
      { label: "Total de deducciones", value: formatCurrencyUSD(-71.79) },
      { label: "Servicios tecnológicos (con IVA e ISLR)", value: formatCurrencyUSD(51.88), isComponent: true },
      { label: "Descuento sobre el monto financiado", value: formatCurrencyUSD(19.91), isComponent: true },
    ]);
  });

  it("conserva el total registrado para órdenes históricas sin desglose fiscal", () => {
    const rows = getCasheaOrderAmountRows({ ...report, iva_pct: null, islr_pct: null, expected_net_usd: 432.4 });
    expect(rows.slice(3)).toEqual([{ label: "Total de deducciones", value: formatCurrencyUSD(-65.42) }]);
  });

  it("muestra el reembolso del cupón de cuota inicial y calcula correctamente las deducciones", () => {
    const rows = getCasheaOrderAmountRows({
      total_usd: 89,
      paid_today_usd: 31.6,
      financed_usd: 53.4,
      initial_coupon_usd: 4,
      advance_discount_usd: 2.14,
      expected_net_usd: 51.2,
      iva_pct: 16,
      islr_pct: 2,
    });
    expect(rows.slice(2)).toEqual([
      { label: "Monto financiado", value: formatCurrencyUSD(53.4) },
      { label: "Total de deducciones", value: formatCurrencyUSD(-6.2) },
      { label: "Servicios tecnológicos (con IVA e ISLR)", value: formatCurrencyUSD(4.06), isComponent: true },
      { label: "Descuento sobre el monto financiado", value: formatCurrencyUSD(2.14), isComponent: true },
      { label: "Pago de cupón por cuota inicial", value: formatCurrencyUSD(4) },
    ]);
  });
});
