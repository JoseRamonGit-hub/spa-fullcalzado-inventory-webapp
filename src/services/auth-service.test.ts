import { describe, it, expect, vi, beforeEach } from "vitest";
import { authService } from "@/services/auth-service";
import { supabase } from "@/lib/supabase";
import type { SessionUser } from "@/types";

const mockSignIn = vi.mocked(supabase.auth.signInWithPassword);
const mockSignOut = vi.mocked(supabase.auth.signOut);
const mockGetUser = vi.mocked(supabase.auth.getUser);
const mockGetSession = vi.mocked(supabase.auth.getSession);
const mockRpc = vi.mocked(supabase.rpc);

const fakeUser: SessionUser = {
  id: "user-123",
  is_active: true,
  permissions: ["operations.use"],
  businessIds: [],
  email: "test@test.com",
  fullname: "Test User",
  role: "admin",
  created_at: "2026-01-01T00:00:00Z",
  default_business_id: "business",
  updated_at: null,
};

function mockProfileQuery(profile: SessionUser | null, error: unknown = null) {
  const mockMaybeSingle = vi.fn().mockResolvedValue({
    data: profile && { profile, permissions: profile.permissions, business_ids: profile.businessIds },
    error,
  });

  mockRpc.mockReturnValue({ maybeSingle: mockMaybeSingle } as never);
}

describe("Auth Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("solo admite el perfil activo del usuario solicitado con acceso operativo", async () => {
    mockProfileQuery(fakeUser);
    expect(await authService.getProfile("another-id")).toBeNull();
    mockProfileQuery({ ...fakeUser, is_active: false });
    expect(await authService.getProfile(fakeUser.id)).toBeNull();
    mockProfileQuery({ ...fakeUser, permissions: [] });
    expect(await authService.getProfile(fakeUser.id)).toBeNull();
    expect(mockRpc).toHaveBeenCalledWith("my_access");
  });

  describe("login()", () => {
    it("retorna el usuario cuando las credenciales son válidas", async () => {
      mockSignIn.mockResolvedValueOnce({
        data: {
          user: { id: "user-123" } as never,
          session: {} as never,
        },
        error: null,
      });

      mockProfileQuery(fakeUser);

      const result = await authService.login("test@test.com", "password123");

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.user.id).toBe("user-123");
        expect(result.user.email).toBe("test@test.com");
      }

      expect(mockSignIn).toHaveBeenCalledWith({
        email: "test@test.com",
        password: "password123",
      });
    });

    it("retorna error cuando las credenciales son inválidas", async () => {
      mockSignIn.mockResolvedValueOnce({
        data: { user: null, session: null },
        error: { message: "Invalid login credentials" } as never,
      });

      const result = await authService.login("bad@test.com", "wrongpass");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Correo o contraseña incorrectos. Revisa los datos e inténtalo de nuevo.");
      }
    });

    it("traduce errores por código y de red", async () => {
      mockSignIn.mockResolvedValueOnce({
        data: { user: null, session: null },
        error: { code: "over_request_rate_limit", message: "Request rate limit reached" } as never,
      });
      const rateLimited = await authService.login("a@test.com", "x");
      expect(!rateLimited.success && rateLimited.error).toBe(
        "Demasiados intentos seguidos. Espera un minuto antes de volver a intentarlo.",
      );

      mockSignIn.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      const offline = await authService.login("a@test.com", "x");
      expect(!offline.success && offline.error).toBe(
        "No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.",
      );
    });

    it("hace signOut y retorna error si el perfil de usuario no existe", async () => {
      mockSignIn.mockResolvedValueOnce({
        data: {
          user: { id: "user-999" } as never,
          session: {} as never,
        },
        error: null,
      });

      mockProfileQuery(null);
      mockSignOut.mockResolvedValueOnce({ error: null });

      const result = await authService.login("ghost@test.com", "pass");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Tu usuario no tiene un perfil activo. Habla con el administrador.");
      }

      expect(mockSignOut).toHaveBeenCalledWith({ scope: "local" });
    });
  });

  describe("logout()", () => {
    it("llama a signOut con scope local", async () => {
      mockSignOut.mockResolvedValueOnce({ error: null });

      await authService.logout();

      expect(mockSignOut).toHaveBeenCalledWith({ scope: "local" });
    });

    it("NUNCA lanza error, incluso si signOut falla", async () => {
      mockSignOut.mockRejectedValueOnce(new Error("Network error"));

      await expect(authService.logout()).resolves.toBeUndefined();
    });
  });

  describe("getAuthenticatedProfile()", () => {
    it("consulta una vez el perfil de la sesión verificada", async () => {
      mockGetSession.mockResolvedValueOnce({
        data: { session: { user: { id: "user-123" } } as never },
        error: null,
      });
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "user-123" } as never },
        error: null,
      });
      mockProfileQuery(fakeUser);

      const profile = await authService.getAuthenticatedProfile();

      expect(profile).toEqual(fakeUser);
      expect(mockGetUser).toHaveBeenCalledTimes(1);
      expect(mockRpc).toHaveBeenCalledTimes(1);
    });

    it("no reintenta la consulta de un perfil ausente", async () => {
      mockGetSession.mockResolvedValueOnce({
        data: { session: { user: { id: "user-123" } } as never },
        error: null,
      });
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "user-123" } as never },
        error: null,
      });
      mockProfileQuery(null);

      const profile = await authService.getAuthenticatedProfile();

      expect(profile).toBeNull();
      expect(mockGetUser).toHaveBeenCalledTimes(1);
      expect(mockRpc).toHaveBeenCalledTimes(1);
    });

    it("propaga el error de red o servidor al leer el profile para no cerrar la sesión offline", async () => {
      mockGetSession.mockResolvedValueOnce({
        data: { session: { user: { id: "user-123" } } as never },
        error: null,
      });
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "user-123" } as never },
        error: null,
      });
      mockProfileQuery(null, { message: "TypeError: Failed to fetch", code: "" });

      await expect(authService.getAuthenticatedProfile()).rejects.toEqual({
        message: "TypeError: Failed to fetch",
        code: "",
      });
    });

    it("usa la identidad verificada aunque el usuario local haya cambiado", async () => {
      mockGetSession.mockResolvedValueOnce({
        data: { session: { user: { id: "other-user" } } as never },
        error: null,
      });
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "user-123" } as never },
        error: null,
      });
      mockProfileQuery(fakeUser);

      const profile = await authService.getAuthenticatedProfile();

      expect(profile).toEqual(fakeUser);
      expect(mockGetUser).toHaveBeenCalledTimes(1);
    });

    it("retorna null cuando no hay sesión local", async () => {
      mockGetSession.mockResolvedValueOnce({
        data: { session: null },
        error: null,
      });

      const profile = await authService.getAuthenticatedProfile();

      expect(profile).toBeNull();
      expect(mockGetUser).not.toHaveBeenCalled();
    });

    it("retorna null cuando la sesión local ya no es válida", async () => {
      mockGetSession.mockResolvedValueOnce({
        data: { session: {} as never },
        error: null,
      });
      mockGetUser.mockResolvedValueOnce({
        data: { user: null },
        error: { message: "Not authenticated" } as never,
      });

      const profile = await authService.getAuthenticatedProfile();

      expect(profile).toBeNull();
    });

    it("retorna null cuando el JWT expiró durante la validación", async () => {
      mockGetSession.mockResolvedValueOnce({
        data: { session: {} as never },
        error: null,
      });

      mockGetUser.mockResolvedValueOnce({
        data: { user: null },
        error: { message: "JWT expired" } as never,
      });

      const profile = await authService.getAuthenticatedProfile();

      expect(profile).toBeNull();
    });
  });
});
