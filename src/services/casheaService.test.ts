import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/lib/supabase";
import { casheaService } from "./casheaService";

const mockFrom = vi.mocked(supabase.from);

function createOrdersChain() {
  const range = vi.fn().mockResolvedValue({ data: [], error: null });
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    or: vi.fn(),
    lte: vi.fn(),
    order: vi.fn(),
    range,
  };
  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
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
