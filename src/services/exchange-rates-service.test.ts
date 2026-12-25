import { beforeEach, describe, expect, it, vi } from "vitest";
import { ServiceError } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import { exchangeRatesService } from "./exchange-rates-service";

const mockSchema = vi.mocked(supabase.schema);
const mockRpc = vi.mocked(supabase.rpc);
const mockFrom = vi.mocked(supabase.from);

const BUSINESS_ID = "10000000-0000-0000-0000-000000000001";

function mockHistoryResult(data: unknown, error: unknown = null) {
  const limit = vi.fn().mockResolvedValueOnce({ data, error });
  const orderById = vi.fn().mockReturnValueOnce({ limit });
  const orderByDate = vi.fn().mockReturnValueOnce({ order: orderById });
  const eq = vi.fn().mockReturnValueOnce({ order: orderByDate });
  const select = vi.fn().mockReturnValueOnce({ eq });
  mockFrom.mockReturnValueOnce({ select } as never);
}

describe("exchangeRatesService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSchema.mockReturnThis();
  });

  it("devuelve null cuando el negocio aún no tiene una tasa vigente registrada", async () => {
    mockRpc.mockReturnValueOnce({
      maybeSingle: vi.fn().mockResolvedValueOnce({ data: null, error: null }),
    } as never);

    await expect(exchangeRatesService.getCurrent(BUSINESS_ID)).resolves.toBeNull();
  });

  it("acepta filas del historial con updated_by nulo y rechaza filas malformadas de la vista", async () => {
    mockHistoryResult([
      {
        id: "rate-1",
        business_id: BUSINESS_ID,
        rate: 91.2345,
        source: "bcv",
        updated_by: null,
        updated_at: "2026-12-25T12:00:00Z",
      },
    ]);

    await expect(exchangeRatesService.getHistory(BUSINESS_ID)).resolves.toEqual([
      {
        id: "rate-1",
        business_id: BUSINESS_ID,
        rate: 91.2345,
        source: "bcv",
        updated_by: null,
        updated_at: "2026-12-25T12:00:00Z",
      },
    ]);

    mockHistoryResult([
      {
        id: "rate-bad",
        business_id: BUSINESS_ID,
        rate: null,
        source: "manual",
        updated_by: "user-1",
        updated_at: "2026-12-25T12:00:00Z",
      },
    ]);

    await expect(exchangeRatesService.getHistory(BUSINESS_ID)).rejects.toThrow("Respuesta inválida de tasa de cambio");
  });

  it("traduce errores de permiso o validación de PostgreSQL a ServiceError", async () => {
    mockRpc.mockReturnValueOnce({
      single: vi.fn().mockResolvedValueOnce({
        data: null,
        error: { message: "Rol sin permisos operativos", code: "P0001" },
      }),
    } as never);

    await expect(exchangeRatesService.create(BUSINESS_ID, { rate: 91.2345 })).rejects.toMatchObject({
      name: ServiceError.name,
      code: "P0001",
      message: "Rol sin permisos operativos",
    });
  });
});
