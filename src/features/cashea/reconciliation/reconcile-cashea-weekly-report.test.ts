import { describe, expect, it } from "vitest";
import type { Business, CasheaOrder } from "@/types";
import { parseCasheaWeeklyReportWorkbook, type SpreadsheetSheetData } from "./parse-cashea-weekly-report";
import { prorateReceivedVesAcrossBusinesses, reconcileCasheaWeeklyReport } from "./reconcile-cashea-weekly-report";

const fullCalzadoBusiness: Business = {
  id: "biz-full",
  name: "Full Calzado C.A.",
  slug: "full-calzado",
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const estilosBusiness: Business = {
  id: "biz-estilos",
  name: "Zapatería Estilos C.A.",
  slug: "zapateria-estilos",
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const businessesById = new Map<string, Business>([
  [fullCalzadoBusiness.id, fullCalzadoBusiness],
  [estilosBusiness.id, estilosBusiness],
]);

function createCasheaOrder(overrides: Partial<CasheaOrder>): CasheaOrder {
  return {
    id: overrides.id ?? "ord-1",
    business_id: overrides.business_id ?? fullCalzadoBusiness.id,
    sale_id: overrides.sale_id ?? "sale-1",
    sale_date: overrides.sale_date ?? "2026-11-23",
    exchange_rate: overrides.exchange_rate ?? 40,
    order_number: overrides.order_number ?? "252095274",
    invoice_number: overrides.invoice_number ?? "F-001",
    total_usd: overrides.total_usd ?? 100,
    paid_today_usd: overrides.paid_today_usd ?? 40,
    financed_usd: overrides.financed_usd ?? 60,
    coupon_usd: overrides.coupon_usd ?? 0,
    initial_coupon_usd: overrides.initial_coupon_usd ?? 0,
    service_fee_pct: overrides.service_fee_pct ?? 4,
    advance_fee_pct: overrides.advance_fee_pct ?? 4,
    iva_pct: overrides.iva_pct ?? 16,
    islr_pct: overrides.islr_pct ?? 2,
    advance_discount_usd: overrides.advance_discount_usd ?? 2.4,
    expected_net_usd: overrides.expected_net_usd ?? 53.04,
    status: overrides.status ?? "pending",
    deposit_id: overrides.deposit_id ?? null,
    collected_at: overrides.collected_at ?? null,
    voided_at: overrides.voided_at ?? null,
    voided_by: overrides.voided_by ?? null,
    void_reason: overrides.void_reason ?? null,
    void_note: overrides.void_note ?? null,
    void_exchange_rate: overrides.void_exchange_rate ?? null,
    attached_at: overrides.attached_at ?? null,
    created_by: overrides.created_by ?? "user-1",
    created_at: overrides.created_at ?? "2026-11-23T14:00:00Z",
  };
}

function createSampleReport(options?: {
  orders?: Array<{ date: string; number: string; total: number; financed: number }>;
  totalSalesUsd?: number;
  paidInStoreUsd?: number;
  financedUsd?: number;
  serviceFeeUsd?: number;
  ivaUsd?: number;
  ivaWithheldUsd?: number;
  islrWithheldUsd?: number;
  totalServicesUsd?: number;
  advanceDiscountUsd?: number;
  initialCouponUsd?: number;
  initialCouponReversalUsd?: number;
  bankErrorsUsd?: number;
  priorAdjustmentsUsd?: number;
  totalPayableUsd?: number;
  samePeriodCanceledNumbers?: string[];
}) {
  const orders = options?.orders ?? [
    { date: "23/11/2026", number: "252095274", total: 100, financed: 60 },
    { date: "24/11/2026", number: "252241702", total: 200, financed: 100 },
  ];

  const summaryRows: Array<Array<string | number | null>> = [
    [null, null, "Grupo Cashea VE, C.A"],
    [null, null, "Reporte Factoring Casa de Bolsa"],
    [null, null, "INVERSIONES FULL CALZADO, C.A."],
    [null, "Período: Del 23/11/2026 Hasta 29/11/2026"],
    [null, "Ventas Totales (incluye IVA)", null, options?.totalSalesUsd ?? 300],
    [null, "(-) Monto Pagado en Caja", null, options?.paidInStoreUsd ?? 140],
    [null, "Monto Financiado", null, options?.financedUsd ?? 160],
    [null, "Servicios Prestados", null, options?.serviceFeeUsd ?? 12],
    [null, "(+) IVA 16%", null, options?.ivaUsd ?? 1.92],
    [null, "(-) IVA retenido por aliado (75%)", null, options?.ivaWithheldUsd ?? 0],
    [null, "(-) ISLR retenido por aliado", null, options?.islrWithheldUsd ?? 0.24],
    [null, "(-) Total Servicios Tecnológicos", null, options?.totalServicesUsd ?? 13.68],
    [null, "(-) Descuento sobre Monto financiado a desembolsar", null, options?.advanceDiscountUsd ?? 6.4],
    [null, "(-) Total Ajustes por cancelaciones", null, options?.priorAdjustmentsUsd ?? 0],
    ...(options?.bankErrorsUsd ? [[null, "(-) Errores Bancarios", null, options.bankErrorsUsd]] : []),
    [null, "(+) Pago de cupon por cuota inicial", null, options?.initialCouponUsd ?? 0],
    [null, "(-) Reverso de cupon por cuota inicial", null, options?.initialCouponReversalUsd ?? 0],
    [null, "Total a pagar Cashea a INVERSIONES FULL CALZADO, C.A.", null, options?.totalPayableUsd ?? 139.92],
  ];

  const orderRows: Array<Array<string | number | null>> = [
    [
      "Fecha de Compra",
      "Cédula de usuario",
      "Aliado",
      "Número de orden",
      "Monto total de la orden",
      "Monto Financiado",
    ],
    ...orders.flatMap((order) => {
      const firstInstallment = Math.floor((order.financed * 100) / 3) / 100;
      const lastInstallment = Number((order.financed - firstInstallment * 2).toFixed(2));
      return [
        [order.date, "12345678", "INVERSIONES FULL CALZADO, C.A.", Number(order.number), order.total, firstInstallment],
        [order.date, "12345678", "INVERSIONES FULL CALZADO, C.A.", Number(order.number), order.total, firstInstallment],
        [order.date, "12345678", "INVERSIONES FULL CALZADO, C.A.", Number(order.number), order.total, lastInstallment],
      ];
    }),
  ];

  const sheets: SpreadsheetSheetData[] = [
    { sheetName: "Reporte Semanal", rows: summaryRows },
    { sheetName: "Órdenes_FCB", rows: orderRows },
    {
      sheetName: "Ordenes Canceladas dentro del p",
      rows: [
        [
          "Número de Orden",
          "CI Usuario",
          "RIF",
          "Aliado",
          "Fecha de Creación",
          "Monto de Orden",
          "Monto financiado",
          "ID de Tienda",
          "Canal",
          "Estado de Orden",
          "Fecha de Cancelación",
        ],
        ...(options?.samePeriodCanceledNumbers ?? []).map((num) => [
          num,
          "12345678",
          "J-000",
          "INVERSIONES FULL CALZADO, C.A.",
          "25/11/2026",
          40,
          20,
          "1",
          "Tienda",
          "Cancelada",
          "25/11/2026",
        ]),
      ],
    },
  ];

  return parseCasheaWeeklyReportWorkbook(sheets);
}

describe("reconcileCasheaWeeklyReport", () => {
  it("aplica solo la retención elegida por el administrador y conserva el neto original de Estilos", () => {
    // Synthetic orders reproduce the 117 installments and statement totals without customer data.
    const orders = Array.from({ length: 39 }, (_, i) =>
      createCasheaOrder({
        id: String(i),
        business_id: estilosBusiness.id,
        order_number: String(100000000 + i),
        total_usd: i === 38 ? 80 : 50,
        paid_today_usd: i === 38 ? 24.7 : 25,
        financed_usd: i === 38 ? 55.3 : 25,
      }),
    );
    const report = createSampleReport({
      orders: orders.map((o) => ({
        date: "23/11/2026",
        number: o.order_number,
        total: o.total_usd,
        financed: o.financed_usd,
      })),
      totalSalesUsd: 1980,
      paidInStoreUsd: 974.7,
      financedUsd: 1005.3,
      serviceFeeUsd: 79.2,
      ivaUsd: 12.67,
      ivaWithheldUsd: 9.5,
      islrWithheldUsd: 1.58,
      totalServicesUsd: 80.79,
      advanceDiscountUsd: 40.21,
      totalPayableUsd: 884.3,
    });
    const input = {
      report,
      ordersByBusiness: new Map([[estilosBusiness.id, orders]]),
      activeBusinessId: estilosBusiness.id,
      businessesById,
    };
    expect(reconcileCasheaWeeklyReport(input)).toMatchObject({
      depositExpectedNetUsd: 874.8,
      netDifferenceUsd: -9.5,
      appliedAdjustments: [],
    });
    const result = reconcileCasheaWeeklyReport({ ...input, selectedAdjustments: ["iva_withheld"] });
    expect(result).toMatchObject({
      counts: { matched: 39, collectible: 39 },
      originalNetUsd: 874.8,
      depositExpectedNetUsd: 884.3,
      netDifferenceUsd: 0,
      hasAnyFinancialComparisonDiscrepancy: false,
      appliedAdjustments: [{ key: "iva_withheld", amountUsd: 9.5 }],
      requiresExplicitConfirmation: false,
    });
  });

  it("concilia al centavo un reporte del negocio activo sin advertencias ni confirmación extra", () => {
    const report = createSampleReport();
    const order1 = createCasheaOrder({
      id: "o1",
      order_number: "252095274",
      sale_date: "2026-11-23",
      total_usd: 100,
      paid_today_usd: 40,
      financed_usd: 60,
    });
    const order2 = createCasheaOrder({
      id: "o2",
      order_number: "252241702",
      sale_date: "2026-11-24",
      total_usd: 200,
      paid_today_usd: 100,
      financed_usd: 100,
      expected_net_usd: 86.88,
    });

    const result = reconcileCasheaWeeklyReport({
      report,
      ordersByBusiness: new Map([[fullCalzadoBusiness.id, [order1, order2]]]),
      activeBusinessId: fullCalzadoBusiness.id,
      businessesById,
    });

    expect(result.counts.matched).toBe(2);
    expect(result.counts.collectible).toBe(2);
    expect(result.canRegisterDeposit).toBe(true);
    expect(result.requiresExplicitConfirmation).toBe(false);
    expect(result.hasNetDiscrepancy).toBe(false);
    expect(result.depositExpectedNetUsd).toBe(139.92);
    expect(result.isMultiBusiness).toBe(false);
  });

  it("distingue diferencias menores ($0.02-$0.05) sin exigir confirmación extra de diferencias mayores (> $0.05)", () => {
    const report = createSampleReport();
    const minorDiffOrder = createCasheaOrder({
      id: "o1",
      order_number: "252095274",
      sale_date: "2026-11-24",
      total_usd: 100.04,
      paid_today_usd: 40.04,
      financed_usd: 60,
    });
    const exactOrder = createCasheaOrder({
      id: "o2",
      order_number: "252241702",
      sale_date: "2026-11-24",
      total_usd: 200,
      paid_today_usd: 100,
      financed_usd: 100,
    });

    const minorResult = reconcileCasheaWeeklyReport({
      report,
      ordersByBusiness: new Map([[fullCalzadoBusiness.id, [minorDiffOrder, exactOrder]]]),
      activeBusinessId: fullCalzadoBusiness.id,
      businessesById,
    });

    expect(minorResult.counts.minorAmountDifference).toBe(1);
    expect(minorResult.counts.majorAmountDifference).toBe(0);
    expect(minorResult.counts.dateDifference).toBe(1);
    expect(minorResult.canRegisterDeposit).toBe(true);
    expect(minorResult.requiresExplicitConfirmation).toBe(false);

    const majorDiffOrder = createCasheaOrder({
      id: "o1",
      order_number: "252095274",
      sale_date: "2026-11-23",
      total_usd: 101,
      paid_today_usd: 40,
      financed_usd: 61,
    });

    const majorResult = reconcileCasheaWeeklyReport({
      report,
      ordersByBusiness: new Map([[fullCalzadoBusiness.id, [majorDiffOrder, exactOrder]]]),
      activeBusinessId: fullCalzadoBusiness.id,
      businessesById,
    });

    expect(majorResult.counts.majorAmountDifference).toBe(1);
    expect(majorResult.canRegisterDeposit).toBe(true);
    expect(majorResult.requiresExplicitConfirmation).toBe(true);
  });

  it("bloquea números duplicados con y sin # dentro del mismo negocio", () => {
    const result = reconcileCasheaWeeklyReport({
      report: createSampleReport(),
      ordersByBusiness: new Map([
        [
          fullCalzadoBusiness.id,
          [
            createCasheaOrder({ id: "cobrada", order_number: "#252095274", status: "collected" }),
            createCasheaOrder({ id: "pendiente", order_number: "252095274" }),
          ],
        ],
      ]),
      activeBusinessId: fullCalzadoBusiness.id,
      businessesById,
    });
    expect(result.counts.duplicateOrderNumber).toBe(1);
    expect(result.canRegisterDeposit).toBe(false);
    expect(result.collectibleOrders).toHaveLength(0);
  });

  it("prioriza una orden activa sobre una anulada con el mismo número y marca pendientes ausentes del reporte", () => {
    const report = createSampleReport({
      orders: [{ date: "23/11/2026", number: "252095274", total: 100, financed: 60 }],
      totalSalesUsd: 100,
      paidInStoreUsd: 40,
      financedUsd: 60,
      serviceFeeUsd: 4,
      ivaUsd: 0.64,
      islrWithheldUsd: 0.08,
      totalServicesUsd: 4.56,
      advanceDiscountUsd: 2.4,
      totalPayableUsd: 53.04,
      samePeriodCanceledNumbers: ["259999999"],
    });

    const voidedDuplicate = createCasheaOrder({
      id: "o-void",
      order_number: "252095274",
      status: "voided",
    });
    const activeOrder = createCasheaOrder({
      id: "o-active",
      order_number: "252095274",
      status: "pending",
    });
    const absentPendingCanceled = createCasheaOrder({
      id: "o-absent",
      order_number: "259999999",
      sale_date: "2026-11-25",
      status: "pending",
    });

    const result = reconcileCasheaWeeklyReport({
      report,
      ordersByBusiness: new Map([[fullCalzadoBusiness.id, [voidedDuplicate, activeOrder, absentPendingCanceled]]]),
      activeBusinessId: fullCalzadoBusiness.id,
      businessesById,
    });

    expect(result.counts.matched).toBe(1);
    expect(result.counts.voidedInApp).toBe(0);
    expect(result.pendingOrdersMissingFromReport).toHaveLength(1);
    expect(result.pendingOrdersMissingFromReport[0].wasCanceledInSamePeriodReport).toBe(true);
  });

  it("bloquea cuando todas las órdenes ya fueron cobradas o hay duplicado activo entre negocios", () => {
    const report = createSampleReport();

    const collectedResult = reconcileCasheaWeeklyReport({
      report,
      ordersByBusiness: new Map([
        [
          fullCalzadoBusiness.id,
          [
            createCasheaOrder({ id: "o1", order_number: "252095274", status: "collected" }),
            createCasheaOrder({ id: "o2", order_number: "252241702", status: "collected" }),
          ],
        ],
      ]),
      activeBusinessId: fullCalzadoBusiness.id,
      businessesById,
    });

    expect(collectedResult.canRegisterDeposit).toBe(false);
    expect(collectedResult.allOrdersCollected).toBe(true);
    expect(collectedResult.blockingReasons).toEqual([]);
    expect(collectedResult.confirmationReasons).toEqual([]);

    const duplicateResult = reconcileCasheaWeeklyReport({
      report,
      ordersByBusiness: new Map([
        [fullCalzadoBusiness.id, [createCasheaOrder({ id: "o1", order_number: "252095274" })]],
        [
          estilosBusiness.id,
          [
            createCasheaOrder({ id: "o1-dup", business_id: estilosBusiness.id, order_number: "252095274" }),
            createCasheaOrder({
              id: "o2",
              business_id: estilosBusiness.id,
              order_number: "252241702",
              total_usd: 200,
              paid_today_usd: 100,
              financed_usd: 100,
            }),
          ],
        ],
      ]),
      activeBusinessId: fullCalzadoBusiness.id,
      businessesById,
    });

    expect(duplicateResult.counts.duplicateOrderNumber).toBe(1);
    expect(duplicateResult.allOrdersCollected).toBe(false);
    expect(duplicateResult.canRegisterDeposit).toBe(false);
    expect(duplicateResult.blockingReasons[0]).toContain("números de orden duplicados");
  });

  it("distribuye cada ajuste una sola vez y deja visibles las diferencias sin explicar", () => {
    const report = createSampleReport({
      priorAdjustmentsUsd: 2.03,
      bankErrorsUsd: 1,
      initialCouponReversalUsd: 3,
      totalPayableUsd: 133.79,
    });
    const first = createCasheaOrder({});
    const second = createCasheaOrder({
      id: "o2",
      business_id: estilosBusiness.id,
      order_number: "252241702",
      sale_date: "2026-11-24",
      total_usd: 200,
      paid_today_usd: 100,
      financed_usd: 100,
    });
    const input = {
      report,
      activeBusinessId: fullCalzadoBusiness.id,
      businessesById,
      ordersByBusiness: new Map([
        [fullCalzadoBusiness.id, [first]],
        [estilosBusiness.id, [second]],
      ]),
    };
    const result = reconcileCasheaWeeklyReport({
      ...input,
      selectedAdjustments: ["prior_cancellations", "bank_errors", "coupon_reversal", "bank_errors"],
    });
    expect(result.depositExpectedNetUsd).toBe(133.89);
    expect(result.netDifferenceUsd).toBe(0.1);
    expect(result.requiresExplicitConfirmation).toBe(true);
    expect(result.businessGroups.map((group) => group.adjustments.map((item) => item.amountUsd))).toEqual([
      [-0.77, -0.38, -1.14],
      [-1.26, -0.62, -1.86],
    ]);
    expect(reconcileCasheaWeeklyReport({ ...input, selectedAdjustments: ["bank_errors"] }).depositExpectedNetUsd).toBe(
      138.92,
    );
    const partial = reconcileCasheaWeeklyReport({
      ...input,
      ordersByBusiness: new Map([[fullCalzadoBusiness.id, [first]]]),
      selectedAdjustments: ["bank_errors"],
    });
    expect(partial.appliedAdjustments).toEqual([]);
    expect(partial.depositExpectedNetUsd).toBe(53.04);
  });

  it("separa cancelaciones y reintegros, incluso cuando el total neto es cero", () => {
    const report = createSampleReport();
    report.summary.priorPeriodCancellationSubtotalUsd = 5;
    report.summary.priorPeriodCanceledServicesRefundUsd = 5;
    const result = reconcileCasheaWeeklyReport({
      report,
      activeBusinessId: fullCalzadoBusiness.id,
      businessesById,
      ordersByBusiness: new Map([
        [
          fullCalzadoBusiness.id,
          [
            createCasheaOrder({}),
            createCasheaOrder({
              id: "o2",
              order_number: "252241702",
              sale_date: "2026-11-24",
              total_usd: 200,
              paid_today_usd: 100,
              financed_usd: 100,
            }),
          ],
        ],
      ]),
      selectedAdjustments: ["service_refund"],
    });
    expect(result.depositExpectedNetUsd).toBe(144.92);
    expect(result.availableAdjustments).toEqual([
      { key: "prior_cancellations", amountUsd: -5 },
      { key: "service_refund", amountUsd: 5 },
    ]);
    expect(result.netDifferenceUsd).toBe(5);
  });

  it("toma el ajuste neto por cancelaciones una vez, incluido el reintegro de servicios", () => {
    const report = createSampleReport({ priorAdjustmentsUsd: -1.25, totalPayableUsd: 141.17 });
    report.summary.priorPeriodCanceledServicesRefundUsd = 1.25;
    const result = reconcileCasheaWeeklyReport({
      report,
      activeBusinessId: fullCalzadoBusiness.id,
      businessesById,
      ordersByBusiness: new Map([
        [
          fullCalzadoBusiness.id,
          [
            createCasheaOrder({}),
            createCasheaOrder({
              id: "o2",
              order_number: "252241702",
              sale_date: "2026-11-24",
              total_usd: 200,
              paid_today_usd: 100,
              financed_usd: 100,
            }),
          ],
        ],
      ]),
      selectedAdjustments: ["service_refund", "prior_cancellations"],
    });
    expect(result.depositExpectedNetUsd).toBe(141.17);
    expect(result.netDifferenceUsd).toBe(0);
  });

  it("al reponer un depósito solo ofrece la parte del ajuste que queda por cobrar", () => {
    const report = createSampleReport({ ivaWithheldUsd: 1.44, totalServicesUsd: 12.24, totalPayableUsd: 141.36 });
    const first = createCasheaOrder({ status: "collected", deposit_id: "paid" });
    first.deposit = {
      orders: [{ count: 1 }],
      report_business_id: null,
      report_business: null,
      original_net_usd: 53.04,
      expected_net_usd: 53.52,
      report_adjustments: { iva_withheld: 0.48 },
    };
    const second = createCasheaOrder({
      id: "o2",
      business_id: estilosBusiness.id,
      order_number: "252241702",
      sale_date: "2026-11-24",
      total_usd: 200,
      paid_today_usd: 100,
      financed_usd: 100,
    });
    const input = {
      report,
      activeBusinessId: fullCalzadoBusiness.id,
      businessesById,
      ordersByBusiness: new Map([
        [fullCalzadoBusiness.id, [first]],
        [estilosBusiness.id, [second]],
      ]),
    };
    const result = reconcileCasheaWeeklyReport({ ...input, selectedAdjustments: ["iva_withheld"] });
    expect(result.appliedAdjustments).toEqual([{ key: "iva_withheld", amountUsd: 0.96 }]);
    expect(result.depositExpectedNetUsd).toBe(87.84);
    expect(result.netDifferenceUsd).toBe(0);
    expect(result.requiresExplicitConfirmation).toBe(true);
    first.deposit.report_business_id = "another";
    expect(reconcileCasheaWeeklyReport({ ...input, selectedAdjustments: ["iva_withheld"] }).appliedAdjustments).toEqual(
      [],
    );
  });

  it("reparte la retención según el IVA y bloquea importes superiores al IVA generado", () => {
    const second = createCasheaOrder({
      id: "o2",
      business_id: estilosBusiness.id,
      order_number: "252241702",
      sale_date: "2026-11-24",
      total_usd: 200,
      paid_today_usd: 100,
      financed_usd: 100,
    });
    const input = {
      activeBusinessId: fullCalzadoBusiness.id,
      businessesById,
      ordersByBusiness: new Map([
        [fullCalzadoBusiness.id, [createCasheaOrder({})]],
        [estilosBusiness.id, [second]],
      ]),
      selectedAdjustments: ["iva_withheld"] as const,
    };
    const result = reconcileCasheaWeeklyReport({
      ...input,
      report: createSampleReport({ ivaWithheldUsd: 1.44, totalServicesUsd: 12.24, totalPayableUsd: 141.36 }),
    });
    expect(result.businessGroups.map((g) => g.depositNetUsd)).toEqual([53.52, 87.84]);
    expect(
      reconcileCasheaWeeklyReport({ ...input, report: createSampleReport({ ivaWithheldUsd: 1.93 }) })
        .canRegisterDeposit,
    ).toBe(false);
  });

  it("agrupa órdenes entre varios negocios con el Negocio activo primero", () => {
    const report = createSampleReport();
    const result = reconcileCasheaWeeklyReport({
      report,
      ordersByBusiness: new Map([
        [fullCalzadoBusiness.id, [createCasheaOrder({ id: "o1", order_number: "252095274" })]],
        [
          estilosBusiness.id,
          [
            createCasheaOrder({
              id: "o2",
              business_id: estilosBusiness.id,
              order_number: "252241702",
              sale_date: "2026-11-24",
              total_usd: 200,
              paid_today_usd: 100,
              financed_usd: 100,
            }),
          ],
        ],
      ]),
      activeBusinessId: fullCalzadoBusiness.id,
      businessesById,
    });

    expect(result.isMultiBusiness).toBe(true);
    expect(result.businessGroups.map((group) => group.business.id)).toEqual([
      fullCalzadoBusiness.id,
      estilosBusiness.id,
    ]);
    expect(result.depositExpectedNetUsd).toBe(139.92);
    expect(result.canRegisterDeposit).toBe(true);
    expect(result.requiresExplicitConfirmation).toBe(false);
  });

  it("marca diferencia en comparativa financiera cuando Inicial y Cupón difieren aunque el neto cuadre", () => {
    const report = createSampleReport({
      paidInStoreUsd: 136,
      initialCouponUsd: 4,
      totalPayableUsd: 143.92,
    });
    const order1 = createCasheaOrder({
      id: "o1",
      order_number: "252095274",
      sale_date: "2026-11-23",
      total_usd: 100,
      paid_today_usd: 40,
      initial_coupon_usd: 0,
      financed_usd: 60,
    });
    const order2 = createCasheaOrder({
      id: "o2",
      order_number: "252241702",
      sale_date: "2026-11-24",
      total_usd: 200,
      paid_today_usd: 100,
      initial_coupon_usd: 0,
      financed_usd: 100,
    });

    const result = reconcileCasheaWeeklyReport({
      report,
      ordersByBusiness: new Map([[fullCalzadoBusiness.id, [order1, order2]]]),
      activeBusinessId: fullCalzadoBusiness.id,
      businessesById,
    });

    expect(result.counts.matched).toBe(2);
    expect(result.hasAnyFinancialComparisonDiscrepancy).toBe(true);
    expect(result.financialComparisonRows.find((row) => row.key === "initialCouponUsd")?.isWithinTolerance).toBe(false);
  });
});

describe("prorateReceivedVesAcrossBusinesses", () => {
  it("reparte bolívares proporcionalmente y ajusta céntimos para conservar la suma exacta", () => {
    const allocations = prorateReceivedVesAcrossBusinesses(100, [
      { businessId: "biz-1", expectedNetUsd: 10, financedUsd: 15 },
      { businessId: "biz-2", expectedNetUsd: 10, financedUsd: 15 },
      { businessId: "biz-3", expectedNetUsd: 10, financedUsd: 15 },
    ]);

    expect(allocations).toEqual([
      { businessId: "biz-1", receivedVes: 33.34 },
      { businessId: "biz-2", receivedVes: 33.33 },
      { businessId: "biz-3", receivedVes: 33.33 },
    ]);
    const total = allocations.reduce((sum, item) => sum + Math.round(item.receivedVes * 100), 0);
    expect(total).toBe(10000);
  });

  it("usa Monto financiado como respaldo cuando algún negocio tiene Neto esperado menor o igual a cero", () => {
    const allocations = prorateReceivedVesAcrossBusinesses(1000, [
      { businessId: "biz-1", expectedNetUsd: -1, financedUsd: 25 },
      { businessId: "biz-2", expectedNetUsd: 50, financedUsd: 75 },
    ]);

    expect(allocations).toEqual([
      { businessId: "biz-1", receivedVes: 250 },
      { businessId: "biz-2", receivedVes: 750 },
    ]);
  });
});
