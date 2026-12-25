import { beforeEach, describe, expect, it, vi } from "vitest";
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

  it("consulta el directorio gestionable con asignaciones desde api.list_managed_users", async () => {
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

  it("actualiza el usuario mediante api.update_user y devuelve las asignaciones persistidas", async () => {
    const persistedUser = managedUserRow({
      fullname: "Ana Actualizada",
      is_active: false,
      business_ids: [fullBusinessId, estilosBusinessId],
      default_business_id: estilosBusinessId,
    });
    const single = vi.fn().mockResolvedValueOnce({ data: persistedUser, error: null });
    mockRpc.mockReturnValueOnce({ single } as never);

    const updated = await usersService.updateUser({
      id: "user-1",
      fullname: "Ana Actualizada",
      role: "employee",
      is_active: false,
      business_ids: [estilosBusinessId, fullBusinessId, estilosBusinessId],
      default_business_id: estilosBusinessId,
    });

    expect(updated).toEqual(persistedUser);
    expect(mockSchema).toHaveBeenCalledWith("api");
    expect(mockRpc).toHaveBeenCalledWith("update_user", {
      p_user_id: "user-1",
      p_fullname: "Ana Actualizada",
      p_role: "employee",
      p_is_active: false,
      p_business_ids: [estilosBusinessId, fullBusinessId, estilosBusinessId],
      p_default_business_id: estilosBusinessId,
    });
  });

  it("crea usuarios mediante admin-create-user y conserva el usuario devuelto por la Edge Function", async () => {
    const createdUser = managedUserRow({
      id: "user-2",
      email: "nuevo@tienda.com",
      fullname: "Nuevo Usuario",
      business_ids: [fullBusinessId, estilosBusinessId],
      default_business_id: estilosBusinessId,
    });
    mockInvoke.mockResolvedValueOnce({
      data: createdUser,
      error: null,
    } as never);

    await expect(
      usersService.createUser({
        email: "nuevo@tienda.com",
        password: "password123",
        fullname: "Nuevo Usuario",
        role: "employee",
        business_ids: [estilosBusinessId, fullBusinessId],
        default_business_id: estilosBusinessId,
      }),
    ).resolves.toEqual(createdUser);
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
