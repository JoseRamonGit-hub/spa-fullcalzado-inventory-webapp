import { describe, expect, it } from "vitest";
import { canAttachCasheaOrder, toSaleTableRows } from "./sales-display";
import { makeSaleFixture } from "./sale-test-fixtures";

describe("toSaleTableRows", () => {
  it("conserva cada entrega heredada como fila individual sin inferir agrupaciones por fecha, usuario ni producto", () => {
    const rows = toSaleTableRows([
      makeSaleFixture({
        id: "legacy:tx-1",
        sale_id: null,
        source_kind: "legacy",
        lines: [
          {
            id: "tx-1",
            product_id: "product-1",
            quantity: 1,
            price_usd: 20,
            price_ves: 1_800,
            total_usd: 20,
            total_ves: 1_800,
            products: { code: "FC-01", description: "Zapato actual", currentReference: true },
          },
        ],
        total_usd: 20,
        total_ves: 1_800,
      }),
      makeSaleFixture({
        id: "legacy:tx-2",
        sale_id: null,
        source_kind: "legacy",
        lines: [
          {
            id: "tx-2",
            product_id: "product-1",
            quantity: 1,
            price_usd: 20,
            price_ves: 1_800,
            total_usd: 20,
            total_ves: 1_800,
            products: { code: "FC-01", description: "Zapato actual", currentReference: true },
          },
        ],
        total_usd: 20,
        total_ves: 1_800,
      }),
    ]);

    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.id)).toEqual(["legacy:tx-1", "legacy:tx-2"]);
    expect(rows[0].lines).toBeUndefined();
    expect(rows[0].products.currentReference).toBe(true);
    expect(rows[0].price_usd).toBe(20);
  });

  it("despliega una Venta multi-renglón combinando renglones idénticos y separando precios históricos distintos", () => {
    const rows = toSaleTableRows([
      makeSaleFixture({
        id: "sale:sale-multi",
        sale_id: "sale-multi",
        line_count: 3,
        quantity: 4,
        total_usd: 115,
        total_ves: 10_350,
        lines: [
          {
            id: "l-1",
            product_id: "product-1",
            quantity: 1,
            price_usd: 20,
            price_ves: 1_800,
            total_usd: 20,
            total_ves: 1_800,
            products: { code: "FC-01", description: "Modelo histórico" },
          },
          {
            id: "l-2",
            product_id: "product-1",
            quantity: 2,
            price_usd: 20,
            price_ves: 1_800,
            total_usd: 40,
            total_ves: 3_600,
            products: { code: "FC-01", description: "Modelo histórico" },
          },
          {
            id: "l-3",
            product_id: "product-1",
            quantity: 1,
            price_usd: 55,
            price_ves: 4_950,
            total_usd: 55,
            total_ves: 4_950,
            products: { code: "FC-01", description: "Modelo histórico" },
          },
        ],
      }),
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0].products).toEqual({ code: "FC-01", description: "4 unidades" });
    expect(rows[0].price_usd).toBeNull();
    expect(rows[0].lines).toHaveLength(2);
    expect(rows[0].lines?.[0]).toMatchObject({ quantity: 3, price_usd: 20, total_usd: 60, total_ves: 5_400 });
    expect(rows[0].lines?.[1]).toMatchObject({ quantity: 1, price_usd: 55, total_usd: 55, total_ves: 4_950 });
  });

  it("marca referencia actual en el resumen colapsado cuando una Venta multi-renglón comparte un código sin snapshot histórico", () => {
    const rows = toSaleTableRows([
      makeSaleFixture({
        id: "sale:sale-ref-multi",
        sale_id: "sale-ref-multi",
        line_count: 2,
        quantity: 2,
        total_usd: 45,
        total_ves: 4_050,
        lines: [
          {
            id: "lr-1",
            product_id: "product-1",
            quantity: 1,
            price_usd: 20,
            price_ves: 1_800,
            total_usd: 20,
            total_ves: 1_800,
            products: { code: "CUR-01", description: "Actual", currentReference: true },
          },
          {
            id: "lr-2",
            product_id: "product-1",
            quantity: 1,
            price_usd: 25,
            price_ves: 2_250,
            total_usd: 25,
            total_ves: 2_250,
            products: { code: "CUR-01", description: "Actual", currentReference: true },
          },
        ],
      }),
    ]);

    expect(rows[0].products).toEqual({ code: "CUR-01", description: "2 unidades", currentReference: true });
  });

  it("desglosa el recargo comercial separado de los renglones de producto incluso en una Venta de un solo producto", () => {
    const rows = toSaleTableRows([
      makeSaleFixture({
        id: "sale:sale-surcharge-1",
        sale_id: "sale-surcharge-1",
        line_count: 1,
        quantity: 1,
        exchange_rate: 91.2345,
        products_total_usd: 89,
        products_total_ves: 8119.87,
        surcharge_usd: 1,
        surcharge_ves: 91.24,
        total_usd: 90,
        total_ves: 8211.11,
        lines: [
          {
            id: "line-89",
            product_id: "product-89",
            quantity: 1,
            price_usd: 89,
            price_ves: 8119.87,
            total_usd: 89,
            total_ves: 8119.87,
            products: { code: "HIST-89", description: "Bota histórica" },
          },
        ],
      }),
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      total_usd: 90,
      total_ves: 8211.11,
      surcharge_usd: 1,
      products: { code: "HIST-89", description: "Bota histórica" },
    });
    expect(rows[0].lines).toHaveLength(2);
    expect(rows[0].lines?.[0]).toMatchObject({
      products: { code: "HIST-89", description: "Bota histórica" },
      quantity: 1,
      total_usd: 89,
      total_ves: 8119.87,
    });
    expect(rows[0].lines?.[1]).toMatchObject({
      is_surcharge: true,
      products: { code: "Recargo", description: "Recargo comercial" },
      quantity: null,
      total_usd: 1,
      total_ves: 91.24,
    });
  });
});

describe("canAttachCasheaOrder", () => {
  const today = "2026-11-24";
  const baseSale = {
    sale_id: "sale-1",
    date: today,
    cashea_order: null,
  };

  it("permite asociar al empleado solo ventas de hoy y al administrador cualquier fecha", () => {
    expect(canAttachCasheaOrder(baseSale, { canAttachPast: false, today })).toBe(true);
    expect(canAttachCasheaOrder({ ...baseSale, date: "2026-11-23" }, { canAttachPast: false, today })).toBe(false);
    expect(canAttachCasheaOrder({ ...baseSale, date: "2026-11-23" }, { canAttachPast: true, today })).toBe(true);
  });

  it("rechaza entregas heredadas y ventas con orden Cashea vigente o anulada por devolución del cliente", () => {
    expect(canAttachCasheaOrder({ ...baseSale, sale_id: null }, { canAttachPast: true, today })).toBe(false);
    expect(
      canAttachCasheaOrder(
        {
          ...baseSale,
          cashea_order: { id: "ord-1", order_number: "6400685", status: "pending", void_reason: null },
        },
        { canAttachPast: true, today },
      ),
    ).toBe(false);
    expect(
      canAttachCasheaOrder(
        {
          ...baseSale,
          cashea_order: { id: "ord-2", order_number: "6400686", status: "voided", void_reason: "customer_return" },
        },
        { canAttachPast: true, today },
      ),
    ).toBe(false);
  });
});
