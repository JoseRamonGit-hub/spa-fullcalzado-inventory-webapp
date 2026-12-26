import { describe, expect, it } from "vitest";
import { getMovementCasheaOrder, getMovementTypeInfo, isMovementReplacementExit } from "./movement-presentation";

describe("movement-presentation", () => {
  it("classifies Cashea replacement exits as exchange outputs even when return_id is null", () => {
    const movement = {
      type: "exit" as const,
      return_id: null,
      sales: {
        cashea_orders: [],
        replacement_returns: [{ id: "return-1" }],
      },
    };

    expect(isMovementReplacementExit(movement)).toBe(true);
    expect(getMovementTypeInfo(movement)).toEqual({
      variant: "exchange",
      label: "Salida",
      reason: "Cambio",
      title: "Salida por cambio",
      showReturnIcon: true,
    });
  });

  it("classifies ordinary exchange exits and return entries distinctly from regular sales", () => {
    const exchangeExit = { type: "exit" as const, return_id: "ret-149", sales: null };
    const returnEntry = { type: "return" as const, return_id: "ret-149", sales: null };
    const saleExit = { type: "exit" as const, return_id: null, sales: null };

    expect(isMovementReplacementExit(exchangeExit)).toBe(true);
    expect(getMovementTypeInfo(exchangeExit)).toEqual({
      variant: "exchange",
      label: "Salida",
      reason: "Cambio",
      title: "Salida por cambio",
      showReturnIcon: true,
    });
    expect(getMovementTypeInfo(returnEntry)).toEqual({
      variant: "refund",
      label: "Entrada",
      reason: "Devolución",
      title: "Entrada por devolución",
      showReturnIcon: true,
    });
    expect(getMovementTypeInfo(saleExit)).toEqual({
      variant: "destructive",
      label: "Salida",
      reason: "Venta",
      title: "Salida por venta",
    });
  });

  it("resolves Cashea order from sale, voided return, or live origin sale while ignoring registration_error", () => {
    expect(
      getMovementCasheaOrder({
        sales: {
          cashea_orders: [
            { id: "ord-err", order_number: "100", status: "voided", void_reason: "registration_error" },
            { id: "ord-ok", order_number: "101", status: "pending", void_reason: null },
          ],
          replacement_returns: [],
        },
        returns: null,
      }),
    ).toMatchObject({ id: "ord-ok", order_number: "101" });

    expect(
      getMovementCasheaOrder({
        sales: {
          cashea_orders: [{ id: "ord-err", order_number: "100", status: "voided", void_reason: "registration_error" }],
          replacement_returns: [],
        },
        returns: null,
      }),
    ).toBeNull();

    expect(
      getMovementCasheaOrder({
        sales: null,
        returns: {
          origin_cashea_order: {
            id: "ord-ret",
            order_number: "102",
            status: "voided",
            void_reason: "customer_return",
          },
          origin_sale: null,
        },
      }),
    ).toMatchObject({ id: "ord-ret", status: "voided", void_reason: "customer_return" });

    expect(
      getMovementCasheaOrder({
        sales: null,
        returns: {
          origin_cashea_order: null,
          origin_sale: {
            cashea_orders: [{ id: "ord-live", order_number: "103", status: "pending", void_reason: null }],
          },
        },
      }),
    ).toMatchObject({ id: "ord-live", order_number: "103" });
  });
});
