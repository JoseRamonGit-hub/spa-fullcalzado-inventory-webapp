import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/lib/supabase";
import { transactionsService } from "./transactions-service";

const mockFrom = vi.mocked(supabase.from);
const mockRpc = vi.mocked(supabase.rpc);

describe("transactionsService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("filtra getAll por defecto al día en curso de America/Caracas", async () => {
    vi.useFakeTimers();
    // 2026-12-07 02:30 UTC corresponde al 2026-12-06 22:30 en America/Caracas (UTC-4).
    vi.setSystemTime(new Date("2026-12-07T02:30:00Z"));

    const range = vi.fn().mockResolvedValue({ data: [], error: null });
    const eq = vi.fn();
    const order = vi.fn();
    const chain = {
      select: vi.fn(),
      eq,
      gte: vi.fn(),
      lte: vi.fn(),
      order,
      range,
    };
    chain.select.mockReturnValue(chain);
    eq.mockReturnValue(chain);
    chain.gte.mockReturnValue(chain);
    chain.lte.mockReturnValue(chain);
    order.mockReturnValue(chain);
    mockFrom.mockReturnValueOnce(chain as never);

    await transactionsService.getAll("business-1");

    expect(chain.select).toHaveBeenCalledWith(expect.stringContaining("void_reason"));
    expect(eq).toHaveBeenCalledWith("business_id", "business-1");
    expect(eq).toHaveBeenCalledWith("date", "2026-12-06");
    expect(chain.gte).not.toHaveBeenCalled();
    expect(chain.lte).not.toHaveBeenCalled();
  });

  it("invoca get_sales_summary con el rango normalizado y mapea las métricas", async () => {
    mockRpc.mockResolvedValueOnce({
      data: [
        {
          sales_count: 12,
          total_usd: 500,
          total_ves: 45_000,
          total_returns_usd: 54.5,
          total_returns_ves: 4_905,
          cashea_receivable_usd: 150,
          cashea_receivable_ves: 13_500,
          cashea_voided_return_usd: 50,
          cashea_voided_return_ves: 4_500,
          net_usd: 345.5,
          net_ves: 31_095,
        },
      ],
      error: null,
    } as never);

    await expect(
      transactionsService.getSummary("business-1", { from: "2026-12-05", to: "2026-12-01" }),
    ).resolves.toEqual({
      salesCount: 12,
      totalUsd: 500,
      totalVes: 45_000,
      returnsCreditUsd: 54.5,
      returnsCreditVes: 4_905,
      casheaReceivableUsd: 150,
      casheaReceivableVes: 13_500,
      casheaVoidedReturnUsd: 50,
      casheaVoidedReturnVes: 4_500,
      netUsd: 345.5,
      netVes: 31_095,
    });

    expect(mockRpc).toHaveBeenCalledWith("get_sales_summary", {
      p_business_id: "business-1",
      p_from: "2026-12-01",
      p_to: "2026-12-05",
    });
  });
});
