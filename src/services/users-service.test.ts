import { beforeEach, describe, expect, it, vi } from "vitest";
import { ServiceError } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import { usersService } from "./users-service";
import type { ManagedUser } from "@/types";

const mockFrom = vi.mocked(supabase.from);
const mockSchema = vi.mocked(supabase.schema);
const mockRpc = vi.mocked(supabase.rpc);
const mockInvoke = vi.mocked(supabase.functions.invoke);

const fullBusinessId = "10000000-0000-0000-0000-000000000001";
const estilosBusinessId = "10000000-0000-0000-0000-000000000002";

function managedUserRow(overrides: Partial<ManagedUser> = {}): ManagedUser {
  return {
    id: "user-1",
    email: "ana@tienda.com",
    fullname: "Ana Morales",
    role: "employee",
    is_active: true,
    default_business_id: fullBusinessId,
    business_ids: [fullBusinessId],
    created_at: "2026-06-01T00:00:00Z",
    updated_at: "2026-06-01T00:00:00Z",
    ...overrides,
  };
}

describe("usersService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("consulta el directorio gestionable con asignaciones desde api.list_managed_users sin leer tablas internas", async () => {
    mockRpc.mockResolvedValueOnce({
      data: [managedUserRow({ business_ids: [fullBusinessId, estilosBusinessId] })],
      error: null,
    } as never);

    await expect(usersService.getManagedUsers()).resolves.toEqual([
      expect.objectContaining({
        id: "user-1",
        is_active: true,
        business_ids: [fullBusinessId, estilosBusinessId],
      }),
    ]);

    expect(mockSchema).toHaveBeenCalledWith("api");
    expect(mockRpc).toHaveBeenCalledWith("list_managed_users");
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("oculta la cuenta técnica del programador en la lista gestionable", async () => {
    mockRpc.mockResolvedValueOnce({
      data: [
        managedUserRow({
          id: "technical-admin",
          email: "AndersonEgoistisch@gmail.com",
          fullname: "Anderson R. Roman",
        }),
        managedUserRow({ id: "store-user", email: "ana@tienda.com", fullname: "Ana Morales" }),
      ],
      error: null,
    } as never);

    await expect(usersService.getManagedUsers()).resolves.toEqual([
      expect.objectContaining({
        id: "store-user",
        email: "ana@tienda.com",
      }),
    ]);
  });

  it("traduce a ServiceError un rechazo de Postgres en api.update_user", async () => {
    const single = vi.fn().mockResolvedValueOnce({
      data: null,
      error: { code: "P0001", message: "Solo un administrador puede actualizar usuarios" },
    });
    mockRpc.mockReturnValueOnce({ single } as never);

    await expect(
      usersService.updateUser({
        id: "user-1",
        fullname: "Ana Actualizada",
        role: "employee",
        is_active: false,
        business_ids: [],
        default_business_id: fullBusinessId,
      }),
    ).rejects.toThrow(ServiceError);
  });

  it("muestra el mensaje JSON devuelto por la Edge Function cuando la creación falla", async () => {
    const error = new Error("Edge Function returned a non-2xx status code") as Error & {
      context: Response;
    };
    error.context = new Response(JSON.stringify({ message: "An unexpected error occurred" }), { status: 500 });

    mockInvoke.mockResolvedValueOnce({
      data: null,
      error,
    } as never);

    await expect(
      usersService.createUser({
        email: "nuevo@tienda.com",
        password: "password123",
        fullname: "Nuevo Usuario",
        role: "employee",
        business_ids: [fullBusinessId],
        default_business_id: fullBusinessId,
      }),
    ).rejects.toThrow("An unexpected error occurred");
  });
});
