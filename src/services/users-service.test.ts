import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/lib/supabase";
import { usersService } from "./users-service";
import type { User } from "@/types";

const mockFrom = vi.mocked(supabase.from);
const mockRpc = vi.mocked(supabase.rpc);
const mockInvoke = vi.mocked(supabase.functions.invoke);

const fullBusinessId = "10000000-0000-0000-0000-000000000001";
const estilosBusinessId = "10000000-0000-0000-0000-000000000002";

function userRow(overrides: Partial<User> = {}): User {
  return {
    id: "user-1",
    email: "ana@tienda.com",
    fullname: "Ana Morales",
    role: "employee",
    is_active: true,
    default_business_id: fullBusinessId,
    created_at: "2026-06-01T00:00:00Z",
    updated_at: "2026-06-01T00:00:00Z",
    ...overrides,
  };
}

function orderedQuery(data: unknown, error: { message: string } | null = null) {
  return {
    select: vi.fn(() => ({
      order: vi.fn().mockResolvedValue({ data, error }),
    })),
  };
}

describe("usersService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("combina usuarios con múltiples negocios asignados", async () => {
    mockRpc.mockResolvedValueOnce({ data: [userRow({ is_active: undefined as never })], error: null } as never);
    mockFrom.mockImplementation(() => {
      return orderedQuery([
        { user_id: "user-1", business_id: fullBusinessId },
        { user_id: "user-1", business_id: estilosBusinessId },
      ]) as never;
    });

    await expect(usersService.getManagedUsers()).resolves.toEqual([
      expect.objectContaining({
        id: "user-1",
        is_active: true,
        business_ids: [fullBusinessId, estilosBusinessId],
      }),
    ]);
  });

  it("oculta la cuenta técnica del programador en la lista gestionable", async () => {
    mockRpc.mockResolvedValueOnce({
      data: [
        userRow({ id: "technical-admin", email: "AndersonEgoistisch@gmail.com", fullname: "Anderson R. Roman" }),
        userRow({ id: "store-user", email: "ana@tienda.com", fullname: "Ana Morales" }),
      ],
      error: null,
    } as never);
    mockFrom.mockImplementation(() => {
      return orderedQuery([
        { user_id: "technical-admin", business_id: fullBusinessId },
        { user_id: "store-user", business_id: fullBusinessId },
      ]) as never;
    });

    await expect(usersService.getManagedUsers()).resolves.toEqual([
      expect.objectContaining({
        id: "store-user",
        email: "ana@tienda.com",
      }),
    ]);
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
