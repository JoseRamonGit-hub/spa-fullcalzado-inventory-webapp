import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/lib/supabase";
import { casheaService } from "./cashea-service";

const mockFrom = vi.mocked(supabase.from);

function createOrdersChain() {
  const range = vi.fn().mockResolvedValue({ data: [], error: null });
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    gte: vi.fn(),
    in: vi.fn(),
    or: vi.fn(),
    lte: vi.fn(),
    order: vi.fn(),
    range,
  };
  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.gte.mockReturnValue(chain);
  chain.in.mockReturnValue(chain);
  chain.or.mockReturnValue(chain);
  chain.lte.mockReturnValue(chain);
  chain.order.mockReturnValue(chain);
  return chain;
}

describe("casheaService.getOrdersForCashClose", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("incluye órdenes del día anuladas por devolución del cliente en un día abierto", async () => {
    const chain = createOrdersChain();
    mockFrom.mockReturnValueOnce(chain as never);

    await casheaService.getOrdersForCashClose("business-1", "2026-11-19");

    expect(chain.eq).toHaveBeenCalledWith("business_id", "business-1");
    expect(chain.or).toHaveBeenCalledTimes(1);
    expect(chain.or).toHaveBeenCalledWith(
      [
        'and(sale_date.eq."2026-11-19",or(status.neq.voided,void_reason.eq.customer_return))',
        'and(sale_date.lt."2026-11-19",status.eq.voided,void_reason.eq.customer_return,voided_at.gte."2026-11-19 00:00:00 America/Caracas",voided_at.lt."2026-11-20 00:00:00 America/Caracas")',
      ].join(","),
    );
    expect(chain.lte).not.toHaveBeenCalled();
  });

  it("respeta el corte closedAt para órdenes del día (incluyendo devoluciones del mismo día) y anulaciones previas", async () => {
    const chain = createOrdersChain();
    mockFrom.mockReturnValueOnce(chain as never);
    const closedAt = "2026-11-19T22:30:00+00:00";

    await casheaService.getOrdersForCashClose("business-1", "2026-11-19", closedAt);

    expect(chain.or).toHaveBeenNthCalledWith(
      1,
      [
        `and(sale_date.eq."2026-11-19",or(status.neq.voided,void_reason.eq.customer_return,voided_at.gt."${closedAt}"))`,
        `and(sale_date.lt."2026-11-19",status.eq.voided,void_reason.eq.customer_return,voided_at.gte."2026-11-19 00:00:00 America/Caracas",voided_at.lt."2026-11-20 00:00:00 America/Caracas",voided_at.lte."${closedAt}")`,
      ].join(","),
    );
    expect(chain.lte).toHaveBeenCalledWith("created_at", closedAt);
    expect(chain.or).toHaveBeenNthCalledWith(2, `attached_at.is.null,attached_at.lte."${closedAt}"`);
  });
});

describe("casheaService.getOrdersForReconciliation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("consulta tanto el número sin prefijo como con prefijo # para no omitir órdenes históricas", async () => {
    const periodChain = createOrdersChain();
    const lookupChain = createOrdersChain();
    mockFrom.mockReturnValueOnce(periodChain as never).mockReturnValueOnce(lookupChain as never);

    await casheaService.getOrdersForReconciliation("business-1", {
      orderNumbers: ["252095274", "#252241702"],
      from: "2026-11-23",
      to: "2026-11-29",
    });

    expect(lookupChain.in).toHaveBeenCalledWith("order_number", ["252095274", "#252095274", "252241702", "#252241702"]);
  });
});

it("envía los ajustes al registro atómico con el neto revisado y la observación", async () => {
  vi.mocked(supabase.rpc).mockResolvedValueOnce({ data: [], error: null } as never);
  await casheaService.registerDepositsAcrossBusinesses({
    reportBusinessId: "b",
    entries: [
      {
        businessId: "b",
        orderIds: ["o"],
        receivedVes: 35372,
        originalNetUsd: 874.8,
        adjustments: { iva_withheld: 9.5 },
      },
    ],
    totalReceivedVes: 35372,
    depositDate: "2026-12-08",
    appliedRate: 40,
    reference: "R",
    adjustments: { iva_withheld: 9.5 },
    adjustmentNote: "Excepción",
  });
  expect(supabase.rpc).toHaveBeenCalledWith("register_adjusted_cashea_deposits", {
    p_report_business_id: "b",
    p_entries: [
      {
        business_id: "b",
        order_ids: ["o"],
        received_ves: 35372,
        original_net_usd: 874.8,
        adjustments: { iva_withheld: 9.5 },
      },
    ],
    p_total_received_ves: 35372,
    p_deposit_date: "2026-12-08",
    p_applied_rate: 40,
    p_reference: "R",
    p_adjustments: { iva_withheld: 9.5 },
    p_note: "Excepción",
  });
});
