import type { SaleRecord } from "@/types";

export function makeSaleFixture(overrides: Partial<SaleRecord> = {}): SaleRecord {
  const totalUsd = overrides.total_usd ?? 50;
  const totalVes = overrides.total_ves ?? 4_500;
  const surchargeUsd = overrides.surcharge_usd ?? 0;
  const surchargeVes = overrides.surcharge_ves ?? 0;

  return {
    id: "sale:sale-1",
    business_id: "business-1",
    sale_id: "sale-1",
    source_kind: "sale",
    user_id: "user-1",
    seller_fullname: "Cajero",
    date: "2026-11-12",
    time: "10:00:00",
    created_at: "2026-11-12T14:00:00Z",
    exchange_rate: 90,
    line_count: 1,
    quantity: 1,
    total_usd: totalUsd,
    total_ves: totalVes,
    products_total_usd: overrides.products_total_usd ?? totalUsd - surchargeUsd,
    products_total_ves: overrides.products_total_ves ?? totalVes - surchargeVes,
    surcharge_usd: surchargeUsd,
    surcharge_ves: surchargeVes,
    lines: [
      {
        id: "line-1",
        product_id: "product-1",
        quantity: 1,
        price_usd: 50,
        price_ves: 4_500,
        total_usd: 50,
        total_ves: 4_500,
        products: { code: "FC-01", description: "Producto 1" },
      },
    ],
    cashea_order: null,
    linked_return: null,
    ...overrides,
  };
}
