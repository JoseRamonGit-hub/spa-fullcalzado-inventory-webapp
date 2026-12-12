import { describe, expect, it } from "vitest";
import { parseCasheaWeeklyReportWorkbook, type SpreadsheetSheetData } from "./parse-cashea-weekly-report";

function createRealFormatWorkbookSheets(): SpreadsheetSheetData[] {
  const realOrders: Array<[string, number, number, [number, number, number]]> = [
    ["23/11/2026", 252095274, 40, [5.33, 5.33, 5.34]],
    ["23/11/2026", 252241702, 59, [7.86, 7.86, 7.88]],
    ["23/11/2026", 252377926, 72, [12, 12, 12]],
    ["24/11/2026", 252609274, 78, [15.6, 15.6, 15.6]],
    ["24/11/2026", 252881771, 30, [5, 5, 5]],
    ["25/11/2026", 253067395, 45, [9, 9, 9]],
    ["25/11/2026", 253411102, 89, [17.8, 17.8, 17.8]],
    ["25/11/2026", 253416543, 55, [11, 11, 11]],
    ["26/11/2026", 253638487, 40, [8, 8, 8]],
    ["27/11/2026", 254190308, 70, [14, 14, 14]],
    ["28/11/2026", 254773775, 70, [14, 14, 14]],
    ["28/11/2026", 254930992, 28, [3.73, 3.73, 3.74]],
    ["28/11/2026", 254944303, 25, [5, 5, 5]],
    ["28/11/2026", 255035673, 29, [5.8, 5.8, 5.8]],
    ["28/11/2026", 255466592, 83, [16.6, 16.6, 16.6]],
    ["28/11/2026", 255482830, 47, [6.26, 6.26, 6.28]],
    ["29/11/2026", 255686843, 40, [8, 8, 8]],
    ["29/11/2026", 255739262, 37, [7.4, 7.4, 7.4]],
  ];

  return [
    {
      sheetName: "Reporte Semanal",
      rows: [
        [null, null, "Grupo Cashea VE, C.A"],
        [null, null, "Reporte Factoring Casa de Bolsa"],
        [null, null, "INVERSIONES FULL CALZADO, C.A."],
        [null, "Período: Del 23/11/2026 Hasta 29/11/2026"],
        [null, "Expresado en USD"],
        [null, "VENTAS"],
        [null, "Ventas Totales (incluye IVA)", null, 937],
        [null, "(-) Monto Pagado en Caja", null, 415.8],
        [null, "Monto Financiado", null, 517.2],
        [null, "Porcentaje Financiado", null, 0.551974386339381],
        [null, "SERVICIOS TECNOLÓGICOS"],
        [null, "Servicios Prestados", null, 37.48],
        [null, "(+) IVA 16%", null, 6],
        [null, "(-) IVA retenido por aliado (75%)", null, 0],
        [null, "IVA a pagar a CASHEA", null, 6],
        [null, "(-) ISLR retenido por aliado", null, 0.75],
        [null, "(-) Total Servicios Tecnológicos", null, 42.73],
        [null, "OPERACIONES SUJETAS A CERTIFICADO BURSÁTIL"],
        [null, "Compra de Ordenes del periodo", null, 517.2],
        [null, "Monto financiado a desembolsar", null, 517.2],
        [null, "(-) Descuento sobre Monto financiado a desembolsar", null, 20.69],
        [null, "(+) Total a desembolsar de ordenes compradas", null, 496.51],
        [null, "AJUSTES PERIODOS ANTERIORES"],
        [null, "(-) Monto Financiado Ordenes Canceladas", null, 0],
        [null, "(+) Ajuste de Descuento", null, 0],
        [null, "(-) Sub-Total Ajustes por Cancelaciones", null, 0],
        [null, "(+) Ordenes Canceladas", null, 0],
        [null, "(-) Total Ajustes por cancelaciones", null, 0],
        [null, "CUPONES"],
        [null, "(+) Pago de cupon por cuota inicial", null, 4],
        [null, "(-) Reverso de cupon por cuota inicial", null, 0],
        [null, "Total a pagar Cashea a INVERSIONES FULL CALZADO, C.A.", null, 457.78],
      ],
    },
    {
      sheetName: "Servicios Prestados",
      rows: [
        [null, "Tienda", 0.04, 37.48],
        [null, "Total Comisiones", null, 37.48],
        [null, "Devolución de Usuarios (aplicado por Cashea)", null, 0],
        [null, "Total Incidencias", null, 0],
      ],
    },
    {
      sheetName: "Órdenes_FCB",
      rows: [
        [null, null, "Grupo Cashea VE, C.A"],
        [null, "Período: Del 23/11/2026 Hasta 29/11/2026"],
        [
          "Fecha de Compra",
          "Cédula de usuario",
          "Aliado",
          "Número de orden",
          "Monto total de la orden",
          "Monto Financiado",
        ],
        ...realOrders.flatMap(([date, orderNumber, total, installments]) =>
          installments.map((installment) => [
            date,
            "11380615",
            "INVERSIONES FULL CALZADO, C.A.",
            orderNumber,
            total,
            installment,
          ]),
        ),
      ],
    },
    {
      sheetName: "Ajustes",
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
      ],
    },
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
      ],
    },
  ];
}

describe("parseCasheaWeeklyReportWorkbook", () => {
  it("extrae el resumen financiero y agrupa las 54 cuotas en 18 órdenes únicas exactas", () => {
    const parsed = parseCasheaWeeklyReportWorkbook(createRealFormatWorkbookSheets());

    expect(parsed.allyName).toBe("INVERSIONES FULL CALZADO, C.A.");
    expect(parsed.periodFrom).toBe("2026-11-23");
    expect(parsed.periodTo).toBe("2026-11-29");
    expect(parsed.orders).toHaveLength(18);
    expect(parsed.orders[0]).toEqual({
      orderNumber: "252095274",
      purchaseDate: "2026-11-23",
      totalUsd: 40,
      financedUsd: 16,
      installmentCount: 3,
    });
    expect(parsed.orders[1]).toEqual({
      orderNumber: "252241702",
      purchaseDate: "2026-11-23",
      totalUsd: 59,
      financedUsd: 23.6,
      installmentCount: 3,
    });
    expect(parsed.summary.totalSalesUsd).toBe(937);
    expect(parsed.summary.paidInStoreUsd).toBe(415.8);
    expect(parsed.summary.financedUsd).toBe(517.2);
    expect(parsed.summary.totalTechnologicalServicesUsd).toBe(42.73);
    expect(parsed.summary.advanceDiscountUsd).toBe(20.69);
    expect(parsed.summary.initialCouponPaymentUsd).toBe(4);
    expect(parsed.summary.totalPayableUsd).toBe(457.78);
    expect(parsed.serviceDetails.storeCommissionPct).toBe(4);
    expect(parsed.alerts.hasAnyAlert).toBe(false);
  });

  it("detecta alertas cuando existen ajustes, cancelaciones, errores bancarios, reverso de cupón o retención de IVA", () => {
    const sheets = createRealFormatWorkbookSheets();
    const summarySheet = sheets[0];
    sheets[0] = {
      ...summarySheet,
      rows: [
        ...summarySheet.rows.slice(0, -1).map((row) => {
          if (row[1] === "(-) IVA retenido por aliado (75%)") return [null, row[1], null, 4.5];
          if (row[1] === "(-) Total Ajustes por cancelaciones") return [null, row[1], null, 20];
          if (row[1] === "(-) Reverso de cupon por cuota inicial") return [null, row[1], null, 3];
          return row;
        }),
        [null, "AJUSTES POR ERRORES BANCARIOS"],
        [null, "(-) Errores Bancarios", null, 15],
        summarySheet.rows[summarySheet.rows.length - 1],
      ],
    };
    sheets[3] = {
      ...sheets[3],
      rows: [
        ...sheets[3].rows,
        ["251000001", "11111111", "J-1", "ALIADO", "15/11/2026", 50, 20, "1", "Tienda", "Cancelada", "24/11/2026"],
      ],
    };
    sheets[4] = {
      ...sheets[4],
      rows: [
        ...sheets[4].rows,
        ["252999999", "22222222", "J-1", "ALIADO", "25/11/2026", 45, 25, "1", "Tienda", "Cancelada", "25/11/2026"],
      ],
    };

    const parsed = parseCasheaWeeklyReportWorkbook(sheets);

    expect(parsed.summary.ivaWithheldUsd).toBe(4.5);
    expect(parsed.summary.bankErrorsAdjustmentUsd).toBe(15);
    expect(parsed.summary.initialCouponReversalUsd).toBe(3);
    expect(parsed.priorPeriodAdjustmentOrders).toHaveLength(1);
    expect(parsed.samePeriodCanceledOrders).toHaveLength(1);
    expect(parsed.alerts).toMatchObject({
      hasPriorPeriodAdjustments: true,
      hasSamePeriodCanceledOrders: true,
      hasBankErrorsAdjustment: true,
      hasInitialCouponReversal: true,
      hasIvaWithholding: true,
      hasAnyAlert: true,
    });
  });

  it("acepta fechas tipo Date en Órdenes_FCB y rechaza archivos sin hojas obligatorias", () => {
    const sheets = createRealFormatWorkbookSheets();
    sheets[2] = {
      ...sheets[2],
      rows: [sheets[2].rows[2], [new Date(Date.UTC(2026, 10, 23)), "11380615", "ALIADO", "#252095274", 40, 16]],
    };

    const parsed = parseCasheaWeeklyReportWorkbook(sheets);
    expect(parsed.orders[0].purchaseDate).toBe("2026-11-23");
    expect(parsed.orders[0].orderNumber).toBe("252095274");
    expect(parsed.alerts.hasInternalOrdersTotalMismatch).toBe(true);

    expect(() => parseCasheaWeeklyReportWorkbook([{ sheetName: "Hoja1", rows: [["hola"]] }])).toThrow(
      "Este archivo no corresponde a un Reporte semanal Cashea",
    );
  });

  it("interpreta montos con separador europeo, tolera etiqueta corta de ISLR e ignora filas Total en cancelaciones", () => {
    const sheets = createRealFormatWorkbookSheets();
    sheets[0] = {
      ...sheets[0],
      rows: sheets[0].rows.map((row) => {
        if (row[1] === "Ventas Totales (incluye IVA)") return [null, row[1], null, "1.234,56"];
        if (row[1] === "(-) Monto Pagado en Caja") return [null, row[1], null, "1,000.50"];
        if (row[1] === "(-) ISLR retenido por aliado") return [null, "(-) ISLR retenido", null, "0,75"];
        return row;
      }),
    };
    sheets[3] = {
      ...sheets[3],
      rows: [...sheets[3].rows, ["Total", null, null, null, null, 0, 0]],
    };
    sheets[4] = {
      ...sheets[4],
      rows: [...sheets[4].rows, ["TOTAL GENERAL", null, null, null, null, 0, 0]],
    };

    const parsed = parseCasheaWeeklyReportWorkbook(sheets);

    expect(parsed.summary.totalSalesUsd).toBe(1234.56);
    expect(parsed.summary.paidInStoreUsd).toBe(1000.5);
    expect(parsed.summary.islrWithheldUsd).toBe(0.75);
    expect(parsed.priorPeriodAdjustmentOrders).toHaveLength(0);
    expect(parsed.samePeriodCanceledOrders).toHaveLength(0);
    expect(parsed.alerts.hasPriorPeriodAdjustments).toBe(false);
    expect(parsed.alerts.hasSamePeriodCanceledOrders).toBe(false);
  });
});
