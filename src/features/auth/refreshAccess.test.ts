import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useModalStore } from "@/components/modals/store/useModalStore";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { queryClient } from "@/lib/queryClient";
import { authService } from "@/services/authService";
import type { SessionUser } from "@/types";
import { can } from "./permissions";
import { refreshAccess } from "./refreshAccess";
import { useAuthStore } from "./store/useAuthStore";

vi.mock("@/services/authService", () => ({
  authService: { getProfile: vi.fn(), logout: vi.fn() },
}));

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

describe("autorización de sesión", () => {
  beforeEach(() => {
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
});
