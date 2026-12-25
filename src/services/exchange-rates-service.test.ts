import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/lib/supabase";
import { ServiceError } from "@/lib/errors";
import { exchangeRatesService } from "./exchange-rates-service";

const mockSchema = vi.mocked(supabase.schema);
const mockRpc = vi.mocked(supabase.rpc);
const mockFrom = vi.mocked(supabase.from);

const BUSINESS_ID = "10000000-0000-0000-0000-000000000001";
const rateRow = {
  id: "rate-1",
  business_id: BUSINESS_ID,
  rate: 91.2345,
  source: "manual" as const,
  updated_by: "user-1",
  updated_at: "2026-12-25T12:00:00Z",
};

describe("exchangeRatesService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSchema.mockReturnThis();
  });

  it("consulta la tasa vigente mediante api.get_current_exchange_rate", async () => {
    const maybeSingle = vi.fn().mockResolvedValueOnce({ data: rateRow, error: null });
    mockRpc.mockReturnValueOnce({ maybeSingle } as never);

    const current = await exchangeRatesService.getCurrent(BUSINESS_ID);

    expect(mockSchema).toHaveBeenCalledWith("api");
    expect(mockRpc).toHaveBeenCalledWith("get_current_exchange_rate", { p_business_id: BUSINESS_ID });
    expect(current).toEqual(rateRow);
  });

  it("registra una tasa mediante api.record_exchange_rate sin enviar updated_by", async () => {
    const single = vi.fn().mockResolvedValueOnce({ data: rateRow, error: null });
    mockRpc.mockReturnValueOnce({ single } as never);

    const created = await exchangeRatesService.create(BUSINESS_ID, { rate: 91.2345, source: "manual" });

    expect(mockSchema).toHaveBeenCalledWith("api");
    expect(mockRpc).toHaveBeenCalledWith("record_exchange_rate", {
      p_business_id: BUSINESS_ID,
      p_rate: 91.2345,
      p_source: "manual",
    });
    expect(created).toEqual(rateRow);
  });

  it("consulta el historial desde api.exchange_rates con desempate determinista por id", async () => {
    const limit = vi.fn().mockResolvedValueOnce({ data: [rateRow], error: null });
    const orderById = vi.fn().mockReturnValueOnce({ limit });
    const orderByDate = vi.fn().mockReturnValueOnce({ order: orderById });
    const eq = vi.fn().mockReturnValueOnce({ order: orderByDate });
    const select = vi.fn().mockReturnValueOnce({ eq });
    mockFrom.mockReturnValueOnce({ select } as never);

    const history = await exchangeRatesService.getHistory(BUSINESS_ID, 10);

    expect(mockSchema).toHaveBeenCalledWith("api");
    expect(mockFrom).toHaveBeenCalledWith("exchange_rates");
    expect(select).toHaveBeenCalledWith("id, business_id, rate, source, updated_by, updated_at");
    expect(eq).toHaveBeenCalledWith("business_id", BUSINESS_ID);
    expect(orderByDate).toHaveBeenCalledWith("updated_at", { ascending: false });
    expect(orderById).toHaveBeenCalledWith("id", { ascending: false });
    expect(limit).toHaveBeenCalledWith(10);
    expect(history).toEqual([rateRow]);
  });

  it("traduce errores de PostgreSQL a ServiceError", async () => {
    const single = vi.fn().mockResolvedValueOnce({
      data: null,
      error: { message: "Rol sin permisos operativos", code: "P0001" },
    });
    mockRpc.mockReturnValueOnce({ single } as never);

    await expect(exchangeRatesService.create(BUSINESS_ID, { rate: 91.2345 })).rejects.toThrow(ServiceError);
  });
});
