import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { createMemoryHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useModalStore } from "@/components/modals/store/use-modal-store";
import { useBusinessStore } from "@/features/business";
import { queryClient } from "@/lib/query-client";
import { authService } from "@/services/auth-service";
import type { SessionUser } from "@/types";
import { can } from "./permissions";
import { clearSession, ensureSessionLoaded, refreshAccess, startSessionSync } from "./refresh-access";
import { useAuthStore } from "./store/use-auth-store";

const actor: SessionUser = {
  id: "actor",
  email: "actor@example.com",
  fullname: "Actor",
  role: "admin",
  is_active: true,
  created_at: null,
  updated_at: null,
  default_business_id: "a",
  businessIds: ["a", "b"],
  permissions: ["operations.use", "users.manage"],
};

async function createTestRouter(initialPath: string) {
  const rootRoute = createRootRoute();
  const appRoute = createRoute({ getParentRoute: () => rootRoute, id: "/_app" });
  const inventoryRoute = createRoute({ getParentRoute: () => appRoute, path: "/inventory" });
  const loginRoute = createRoute({ getParentRoute: () => rootRoute, path: "/login" });
  const routeTree = rootRoute.addChildren([appRoute.addChildren([inventoryRoute]), loginRoute]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  await router.load();
  return router;
}

describe("autorización de sesión", () => {
  beforeEach(() => {
    vi.spyOn(authService, "getProfile").mockResolvedValue(null);
    vi.spyOn(authService, "getAuthenticatedProfile").mockResolvedValue(null);
    vi.spyOn(authService, "onAuthStateChange").mockReturnValue({ unsubscribe: vi.fn() } as never);
    vi.spyOn(authService, "logout").mockResolvedValue(undefined);
    useAuthStore.getState().setAuth(actor);
    useBusinessStore.getState().syncBusinessContext(actor, actor.businessIds);
    queryClient.setQueryData(["managed"], ["private"]);
  });

  afterEach(() => {
    vi.resetAllMocks();
    useAuthStore.getState().clearAuth();
    useBusinessStore.getState().clear();
    queryClient.clear();
    window.localStorage.clear();
  });

  it("exige un permiso explícito y un perfil activo, incluso para admin", () => {
    expect(can(null, "users.manage")).toBe(false);
    expect(can({ ...actor, is_active: false }, "users.manage")).toBe(false);
    expect(can(actor, "cashea.manage")).toBe(false);
    expect(can(actor, "users.manage")).toBe(true);
    expect(window.localStorage.getItem("auth-storage")).toBeNull();
  });

  it("descarta datos y selección de negocio al revocar acceso sin cambiar de rol", async () => {
    vi.mocked(authService.getProfile).mockResolvedValueOnce({
      ...actor,
      permissions: ["operations.use"],
      businessIds: ["b"],
    });
    expect(await refreshAccess()).toBe(true);
    expect(can(useAuthStore.getState().user, "users.manage")).toBe(false);
    expect(useBusinessStore.getState().activeBusinessId).toBe("b");
    expect(queryClient.getQueryData(["managed"])).toBeUndefined();
  });

  it("cierra la sesión y borra los datos de una cuenta desactivada", async () => {
    vi.mocked(authService.getProfile).mockResolvedValueOnce(null);
    await refreshAccess();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useBusinessStore.getState().activeBusinessId).toBeNull();
    expect(queryClient.getQueryData(["managed"])).toBeUndefined();
    expect(authService.logout).toHaveBeenCalledOnce();
  });

  it("ignora la respuesta de una sesión anterior, incluso para la misma cuenta", async () => {
    vi.mocked(authService.getProfile).mockResolvedValueOnce(actor);
    const pending = refreshAccess();
    useAuthStore.getState().clearAuth();
    useAuthStore.getState().setAuth({ ...actor, permissions: ["operations.use"] });
    await pending;
    expect(can(useAuthStore.getState().user, "users.manage")).toBe(false);
  });

  it("una respuesta anterior no puede restaurar permisos revocados", async () => {
    vi.mocked(authService.getProfile)
      .mockResolvedValueOnce(actor)
      .mockResolvedValueOnce({ ...actor, permissions: ["operations.use"] });
    await Promise.all([refreshAccess(), refreshAccess()]);
    expect(can(useAuthStore.getState().user, "users.manage")).toBe(false);
  });

  it("cambia de cuenta sin mantener datos ni diálogos de la anterior", async () => {
    const next = { ...actor, id: "other", businessIds: ["b"] };
    useModalStore.getState().setOutModalOpen(true);
    vi.mocked(authService.getProfile).mockResolvedValueOnce(next);
    const pending = refreshAccess({ userId: next.id });
    expect(useAuthStore.getState().user).toBeNull();
    expect(queryClient.getQueryData(["managed"])).toBeUndefined();
    expect(useModalStore.getState().isOutModalOpen).toBe(false);
    expect(await pending).toBe(true);
    expect(useAuthStore.getState().user).toEqual(next);
    expect(useBusinessStore.getState().activeBusinessId).toBe("b");
    expect(authService.logout).not.toHaveBeenCalled();
  });

  it("conserva la pantalla si solo cambia el orden de los permisos y negocios", async () => {
    vi.mocked(authService.getProfile).mockResolvedValueOnce({
      ...actor,
      permissions: [...actor.permissions].reverse(),
      businessIds: [...actor.businessIds].reverse(),
    });
    expect(await refreshAccess()).toBe(false);
    expect(queryClient.getQueryData(["managed"])).toEqual(["private"]);
  });

  it("tolera una desconexión salvo que se acabe de editar la propia cuenta", async () => {
    vi.mocked(authService.getProfile).mockRejectedValue(new Error("offline"));
    await refreshAccess();
    expect(useAuthStore.getState().user).toEqual(actor);
    await refreshAccess({ afterAccountEdit: true });
    expect(useAuthStore.getState().user).toBeNull();
  });

  it("descarta la consulta de una cuenta reemplazada en una transición A -> B -> C", async () => {
    const second: SessionUser = { ...actor, id: "user-b", businessIds: ["b"] };
    const third: SessionUser = { ...actor, id: "user-c", businessIds: ["a"] };
    let resolveB!: (value: SessionUser | null) => void;
    let resolveC!: (value: SessionUser | null) => void;

    vi.mocked(authService.getProfile)
      .mockImplementationOnce(() => new Promise((resolve) => (resolveB = resolve)))
      .mockImplementationOnce(() => new Promise((resolve) => (resolveC = resolve)));

    const firstSwitch = refreshAccess({ userId: second.id });
    const secondSwitch = refreshAccess({ userId: third.id });

    resolveB(second);
    expect(await firstSwitch).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();

    resolveC(third);
    expect(await secondSwitch).toBe(true);
    expect(useAuthStore.getState().user).toEqual(third);
    expect(useBusinessStore.getState().activeBusinessId).toBe("a");
  });

  it("reintenta la carga inicial de sesión después de un fallo de red al recuperar foco", async () => {
    clearSession();
    vi.mocked(authService.onAuthStateChange).mockReturnValue({ unsubscribe: vi.fn() } as never);
    vi.mocked(authService.getAuthenticatedProfile)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(actor);

    const router = await createTestRouter("/login");
    const invalidateSpy = vi.spyOn(router, "invalidate");
    const stop = startSessionSync(router);

    try {
      await ensureSessionLoaded();
      expect(useAuthStore.getState().user).toBeNull();

      window.dispatchEvent(new Event("focus"));

      await waitFor(() => {
        expect(useAuthStore.getState().user).toEqual(actor);
      });
      expect(authService.getAuthenticatedProfile).toHaveBeenCalledTimes(2);
      expect(invalidateSpy).toHaveBeenCalledOnce();
    } finally {
      stop();
    }
  });

  it("redirige a /login si SIGNED_OUT llega durante un cambio de cuenta en ruta protegida", async () => {
    let authListener!: (event: AuthChangeEvent, session: Session | null) => void;
    let resolveB!: (value: SessionUser | null) => void;

    vi.mocked(authService.onAuthStateChange).mockImplementation((callback) => {
      authListener = callback;
      return { unsubscribe: vi.fn() } as never;
    });
    vi.mocked(authService.getProfile).mockImplementationOnce(() => new Promise((resolve) => (resolveB = resolve)));

    const router = await createTestRouter("/inventory?tab=low");
    const stop = startSessionSync(router);

    try {
      const pendingSwitch = refreshAccess({ userId: "user-b" });
      expect(useAuthStore.getState().user).toBeNull();

      authListener("SIGNED_OUT", null);

      await waitFor(() => {
        expect(router.state.location.pathname).toBe("/login");
      });
      expect(router.state.location.search).toEqual({
        reason: "expired",
        redirect: "/inventory?tab=low",
      });

      resolveB({ ...actor, id: "user-b" });
      expect(await pendingSwitch).toBe(false);
      expect(useAuthStore.getState().user).toBeNull();
    } finally {
      stop();
    }
  });

  it("omite SIGNED_OUT y SIGNED_IN sin sesión activa cuando ya está en /login", async () => {
    clearSession();
    let authListener!: (event: AuthChangeEvent, session: Session | null) => void;
    vi.mocked(authService.onAuthStateChange).mockImplementation((callback) => {
      authListener = callback;
      return { unsubscribe: vi.fn() } as never;
    });

    const router = await createTestRouter("/login");
    const stop = startSessionSync(router);

    try {
      authListener("SIGNED_OUT", null);
      authListener("SIGNED_IN", { user: { id: actor.id } } as Session);

      expect(router.state.location.pathname).toBe("/login");
      expect(router.state.location.search).toEqual({});
      expect(authService.getProfile).not.toHaveBeenCalled();
    } finally {
      stop();
    }
  });

  it("elimina la clave heredada auth-storage al inicializar el store de autenticación", async () => {
    window.localStorage.setItem("auth-storage", JSON.stringify({ state: { user: { id: "legacy" } } }));

    vi.resetModules();
    await import("./store/use-auth-store");

    expect(window.localStorage.getItem("auth-storage")).toBeNull();
  });
});
