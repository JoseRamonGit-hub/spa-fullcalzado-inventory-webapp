import { describe, expect, it } from "vitest";
import {
  formatCasheaAgeDays,
  getCasheaOrderAgeDays,
  isCasheaOrderLate,
  resolveCasheaOrderCountFilters,
  resolveCasheaOrdersFilter,
  searchCasheaOrders,
} from "./cashea-filters";

const TODAY = "2026-11-24";

describe("resolveCasheaOrdersFilter", () => {
  it("muestra pendientes sin límite de fecha por defecto y aplica últimos 30 días en los demás estados", () => {
    expect(resolveCasheaOrdersFilter({}, TODAY)).toEqual({ status: "pending" });
    expect(resolveCasheaOrdersFilter({ status: "collected" }, TODAY)).toEqual({
      status: "collected",
      from: "2026-10-25",
    });
    expect(resolveCasheaOrdersFilter({ status: "voided" }, TODAY)).toEqual({
      status: "voided",
      from: "2026-10-25",
    });
    expect(resolveCasheaOrdersFilter({ status: "all" }, TODAY)).toEqual({
      status: null,
      from: "2026-10-25",
    });
  });

  it("respeta el rango explícito y normaliza fechas invertidas", () => {
    expect(resolveCasheaOrdersFilter({ status: "pending", from: "2026-11-20", to: "2026-11-10" }, TODAY)).toEqual({
      status: "pending",
      from: "2026-11-10",
      to: "2026-11-20",
    });
  });

  it("genera filtros consistentes para el conteo de todos los estados", () => {
    expect(resolveCasheaOrderCountFilters({}, TODAY)).toEqual({
      pending: { status: "pending" },
      collected: { status: "collected", from: "2026-10-25" },
      voided: { status: "voided", from: "2026-10-25" },
      all: { status: null, from: "2026-10-25" },
    });
  });
});

describe("antigüedad y búsqueda de órdenes Cashea", () => {
  it("calcula días de antigüedad, formatea singular/plural y marca atraso desde 15 días solo en pendientes", () => {
    expect(getCasheaOrderAgeDays("2026-11-23", TODAY)).toBe(1);
    expect(getCasheaOrderAgeDays("2026-11-09", TODAY)).toBe(15);
    expect(getCasheaOrderAgeDays("fecha-invalida", TODAY)).toBeNull();

    expect(formatCasheaAgeDays(1)).toBe("1 día");
    expect(formatCasheaAgeDays(15)).toBe("15 días");
    expect(formatCasheaAgeDays(null)).toBe("—");

    expect(isCasheaOrderLate({ status: "pending" }, 14)).toBe(false);
    expect(isCasheaOrderLate({ status: "pending" }, 15)).toBe(true);
    expect(isCasheaOrderLate({ status: "collected" }, 20)).toBe(false);
    expect(isCasheaOrderLate({ status: "voided" }, 20)).toBe(false);
  });

  it("filtra por número de orden o factura sin distinguir mayúsculas ni espacios", () => {
    const orders = [
      { order_number: "6400685", invoice_number: "A-551-000738" },
      { order_number: "6400700", invoice_number: "B-002" },
    ];

    expect(searchCasheaOrders(orders, "  6400685 ")).toEqual([orders[0]]);
    expect(searchCasheaOrders(orders, "b-002")).toEqual([orders[1]]);
    expect(searchCasheaOrders(orders, "")).toEqual(orders);
  });
});
