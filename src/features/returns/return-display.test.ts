import { describe, expect, it } from "vitest";
import type { ReturnWithRelations } from "@/types";
import {
  getCasheaReturnCredit,
  getReturnMovementTotals,
  getReturnOutcome,
  getReturnPurchaseTotals,
  getReturnsSummary,
  isReturnExchange,
} from "./return-display";

const canceledOrder = {
  id: "order-1",
  order_number: "1001",
  total_usd: 50,
  paid_today_usd: 20,
  financed_usd: 25,
  initial_coupon_usd: 5,
  void_exchange_rate: 100,
};

function makeReturn(overrides: Partial<ReturnWithRelations> = {}): ReturnWithRelations {
  return {
    id: "return-1",
    business_id: "business-1",
    user_id: "user-1",
    type: "exchange",
    credit_usd: 20,
    credit_ves: 1_800,
    difference_usd: 10,
    difference_ves: 900,
    exchange_rate: 90,
    date: "2026-07-05",
    time: "10:00:00",
    created_at: "2026-07-05T10:00:00",
    notes: null,
    origin_sale_id: null,
    origin_cashea_order_id: null,
    replacement_sale_id: null,
    origin_cashea_order: null,
    replacement_sale: null,
    users: { fullname: "María Admin" },
    return_items: [
      {
        id: "return-item-1",
        business_id: "business-1",
        return_id: "return-1",
        product_id: "product-1",
        origin_transaction_id: null,
        quantity: 2,
        price_usd: 10,
        price_ves: 900,
        products: { code: "NK-39", description: "Producto devuelto" },
      },
    ],
    transactions: [
      {
        id: "transaction-1",
        business_id: "business-1",
        user_id: "user-1",
        product_id: "product-2",
        return_id: "return-1",
        sale_id: null,
        line_number: null,
        quantity: 1,
        price_usd: 30,
        price_ves: 2_700,
        total_usd: 30,
        total_ves: 2_700,
        exchange_rate: 90,
        date: "2026-07-05",
        time: "10:00:00",
        created_at: "2026-07-05T10:00:00",
        products: { code: "EST-40", description: "Producto de cambio" },
      },
    ],
    ...overrides,
  };
}

describe("return display helpers", () => {
  it("resume unidades de entrada y salida", () => {
    expect(getReturnMovementTotals(makeReturn())).toEqual({ entries: 2, exits: 1 });
  });

  it("mantiene USD y Bs del resultado con la misma dirección", () => {
    expect(getReturnOutcome(makeReturn())).toEqual({
      label: "Cliente paga",
      usd: 10,
      ves: 900,
      className: "text-success",
    });

    expect(getReturnOutcome(makeReturn({ difference_usd: -5, difference_ves: -450 }))).toEqual({
      label: "Tienda devuelve",
      usd: 5,
      ves: 450,
      className: "text-destructive",
    });

    expect(getReturnOutcome(makeReturn({ difference_usd: 0, difference_ves: 0 }))).toEqual({
      label: "Cambio exacto",
      usd: 0,
      ves: 0,
      className: "text-foreground",
    });

    expect(isReturnExchange(makeReturn())).toBe(true);
    expect(isReturnExchange(makeReturn({ type: "refund", replacement_sale: null }))).toBe(false);
  });

  it("muestra el reembolso estándar con la diferencia registrada", () => {
    expect(getReturnOutcome(makeReturn({ type: "refund", difference_usd: -20, difference_ves: -1800 }))).toEqual({
      label: "Tienda devuelve",
      usd: 20,
      ves: 1800,
      className: "text-destructive",
    });
  });

  it.each([
    { financed: 30, coupon: 0 },
    { financed: 25, coupon: 5 },
  ])("reembolsa la Inicial al anular Cashea con $coupon USD de cupón de cuota inicial", ({ financed, coupon }) => {
    const record = makeReturn({
      type: "refund",
      credit_usd: 50,
      credit_ves: 5000,
      difference_usd: -50,
      difference_ves: -5000,
      exchange_rate: 90,
      origin_cashea_order_id: "order-1",
      origin_cashea_order: {
        ...canceledOrder,
        financed_usd: financed,
        initial_coupon_usd: coupon,
      },
    });

    expect(getReturnOutcome(record)).toEqual({
      label: "Tienda devuelve",
      usd: 20,
      ves: 2000,
      className: "text-destructive",
    });
  });

  it("cobra el saldo del reemplazo de contado después de compensar el crédito y Cashea", () => {
    const record = makeReturn({
      type: "refund",
      credit_usd: 45,
      credit_ves: 4500,
      exchange_rate: 100,
      origin_cashea_order: canceledOrder,
      replacement_sale: { id: "sale-2", date: "2026-07-05", total_usd: 30, total_ves: 3000.01, cashea_order: null },
    });

    expect(getReturnOutcome(record)).toEqual({
      label: "Cliente paga",
      usd: 15,
      ves: 1500.01,
      className: "text-success",
    });
  });

  it("usa solo la Inicial de la nueva Orden Cashea para obtener la diferencia en caja", () => {
    const record = makeReturn({
      type: "refund",
      credit_usd: 50,
      credit_ves: 5000,
      origin_cashea_order: canceledOrder,
      replacement_sale: {
        id: "sale-2",
        date: "2026-07-05",
        total_usd: 40,
        total_ves: 4000,
        cashea_order: { id: "order-2", order_number: "1002", original_paid_today_usd: 12, exchange_rate: 100 },
      },
    });

    expect(getReturnOutcome(record)).toEqual({
      label: "Tienda devuelve",
      usd: 8,
      ves: 800,
      className: "text-destructive",
    });
  });

  it("muestra cuando la nueva Inicial cubre exactamente el saldo", () => {
    const record = makeReturn({
      type: "refund",
      credit_usd: 50,
      credit_ves: 5000,
      origin_cashea_order: canceledOrder,
      replacement_sale: {
        id: "sale-2",
        date: "2026-07-05",
        total_usd: 40,
        total_ves: 4000,
        cashea_order: { id: "order-2", order_number: "1002", original_paid_today_usd: 20, exchange_rate: 100 },
      },
    });

    expect(getReturnOutcome(record)).toEqual({
      label: "Sin movimiento en caja",
      usd: 0,
      ves: 0,
      className: "text-foreground",
    });
  });

  it("aplica el crédito ajustado a la caja y conserva el valor bruto de los Productos", () => {
    const [returnedItem] = makeReturn().return_items;
    const record = makeReturn({
      type: "refund",
      credit_usd: 50,
      credit_ves: 5000,
      exchange_rate: 100,
      origin_cashea_order: { ...canceledOrder, void_exchange_rate: null },
      return_items: [{ ...returnedItem, price_ves: 1000.01 }],
    });

    expect(getReturnOutcome(record)).toMatchObject({ label: "Tienda devuelve", usd: 20, ves: 2000 });
    expect(getCasheaReturnCredit(record)).toEqual({
      items: { usd: 20, ves: 2000.02 },
      adjustment: { usd: 30, ves: 2999.98 },
    });
  });

  it("redondea los bolívares del Cashea anulado al medio centavo como Postgres", () => {
    const record = makeReturn({
      type: "refund",
      credit_usd: 2,
      credit_ves: 2.01,
      origin_cashea_order: {
        ...canceledOrder,
        total_usd: 2,
        financed_usd: 1,
        paid_today_usd: 1,
        initial_coupon_usd: 0,
        void_exchange_rate: 1.005,
      },
    });

    expect(getReturnOutcome(record)).toMatchObject({ usd: 1, ves: 1 });
  });

  it("calcula compra nueva exacta en múltiples renglones y resumen del período", () => {
    const record = makeReturn();
    const multiLineExchange = makeReturn({
      transactions: [
        { ...record.transactions[0], id: "tx-1", line_number: 1, price_usd: 16.4, total_usd: 16.4, total_ves: 1496.25 },
        { ...record.transactions[0], id: "tx-2", line_number: 2, price_usd: 16.4, total_usd: 16.4, total_ves: 1496.25 },
        { ...record.transactions[0], id: "tx-3", line_number: 3, price_usd: 16.4, total_usd: 16.4, total_ves: 1496.24 },
      ],
    });

    expect(getReturnPurchaseTotals(record)).toEqual({ usd: 30, ves: 2_700 });
    expect(getReturnPurchaseTotals(multiLineExchange)).toEqual({ usd: 49.2, ves: 4488.74 });
    expect(getReturnsSummary([record, makeReturn({ id: "return-2" })])).toEqual({
      operations: 2,
      entries: 4,
      exits: 2,
      creditUsd: 40,
      creditVes: 3_600,
    });
  });

  it("cuenta las salidas de una venta de reemplazo Cashea cuando transactions está vacío", () => {
    const casheaReplacement = makeReturn({
      type: "refund",
      transactions: [],
      replacement_sale: {
        id: "sale-replacement",
        date: "2026-07-05",
        total_usd: 60,
        total_ves: 6_000,
        transactions: [
          {
            id: "tx-1",
            quantity: 3,
            total_usd: 60,
            total_ves: 6_000,
            products: { code: "FC-99", description: "Reemplazo" },
          },
        ],
        cashea_order: null,
      },
    });

    expect(getReturnMovementTotals(casheaReplacement)).toEqual({ entries: 2, exits: 3 });
    expect(getReturnsSummary([casheaReplacement]).exits).toBe(3);
  });
});
