import { describe, expect, it } from "vitest";
import {
  allocateVesAmounts,
  calculateImpliedRate,
  convertUsdToVes,
  convertVesToUsd,
  fromCents,
  hasAtMostDecimals,
  multiplyUsdByQuantity,
  roundCents,
  sumAmounts,
  toCents,
} from "./money";

describe("money exact arithmetic and half-away-from-zero rounding", () => {
  it("redondea empates positivos y negativos alejándose de cero sin deriva binaria", () => {
    expect(toCents(10.075)).toBe(1008);
    expect(toCents(-10.075)).toBe(-1008);
    expect(roundCents(1.005)).toBe(1.01);
    expect(roundCents(-1.005)).toBe(-1.01);
    expect(roundCents(0.005)).toBe(0.01);
    expect(roundCents(-0.005)).toBe(-0.01);
    expect(Object.is(toCents(-0), 0)).toBe(true);
    expect(Object.is(fromCents(-0), 0)).toBe(true);
    expect(Object.is(roundCents(-0.004), 0)).toBe(true);
  });

  it("calcula tres pares de $16.40 a 91.2345 Bs/USD como $49.20 y Bs 4488.74 juntos y separados", () => {
    const groupedUsd = multiplyUsdByQuantity(16.4, 3);
    const splitUsd = sumAmounts([16.4, 16.4, 16.4]);

    expect(groupedUsd).toBe(49.2);
    expect(splitUsd).toBe(49.2);
    expect(convertUsdToVes(groupedUsd, 91.2345)).toBe(4488.74);
    expect(allocateVesAmounts([groupedUsd], 91.2345)).toEqual([4488.74]);

    const splitVes = allocateVesAmounts([16.4, 16.4, 16.4], 91.2345);
    expect(splitVes).toEqual([1496.25, 1496.25, 1496.24]);
    expect(sumAmounts(splitVes)).toBe(4488.74);
  });

  it("convierte Bs 1007.50 a 100 Bs/USD en $10.08 y redondea empates negativos alejándose de cero", () => {
    expect(convertVesToUsd(1007.5, 100)).toBe(10.08);
    expect(convertVesToUsd(-1007.5, 100)).toBe(-10.08);
    expect(convertVesToUsd(100.5, 100)).toBe(1.01);
    expect(convertVesToUsd(-100.5, 100)).toBe(-1.01);
    expect(convertUsdToVes(0.01, 0.5)).toBe(0.01);
    expect(convertUsdToVes(-0.01, 0.5)).toBe(-0.01);
    expect(allocateVesAmounts([-16.4, -16.4, -16.4], 91.2345)).toEqual([-1496.25, -1496.25, -1496.24]);
    expect(Object.is(convertUsdToVes(-0, 91.2345), 0)).toBe(true);
    expect(Object.is(convertVesToUsd(-0, 100), 0)).toBe(true);
  });

  it("calcula la tasa implícita con hasta cuatro decimales redondeando empates alejándose de cero", () => {
    expect(calculateImpliedRate(2427.2, 60.68)).toBe(40);
    expect(calculateImpliedRate(100.01, 200)).toBe(0.5001);
    expect(calculateImpliedRate(40, 0)).toBeNull();
    expect(calculateImpliedRate(40, -10)).toBeNull();
  });

  it("valida la cantidad máxima de decimales de manera exacta", () => {
    expect(hasAtMostDecimals(16.4, 2)).toBe(true);
    expect(hasAtMostDecimals(16.405, 2)).toBe(false);
    expect(hasAtMostDecimals(91.2345, 4)).toBe(true);
    expect(hasAtMostDecimals(91.23456, 4)).toBe(false);
    expect(hasAtMostDecimals(10.0000001, 2)).toBe(false);
    expect(hasAtMostDecimals(Number.NaN, 2)).toBe(false);
  });
});
