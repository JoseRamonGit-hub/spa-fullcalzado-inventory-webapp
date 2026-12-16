import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useAuthStore } from "@/features/auth/store/useAuthStore";
import { accessibleBusinessesQueryOptions } from "@/features/business/hooks/useBusinessQueries";
import { queryClient } from "@/lib/queryClient";
import { Route as AppRoute } from "@/routes/_app";
import { useBusinessStore } from "./useBusinessStore";
import type { Business, SessionUser, User } from "@/types";

const FULL_ID = "10000000-0000-0000-0000-000000000001";
const ESTILOS_ID = "10000000-0000-0000-0000-000000000002";

const businesses: Business[] = [
  {
    id: FULL_ID,
    name: "Full Calzado C.A.",
    slug: "full-calzado",
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: ESTILOS_ID,
    name: "Zapatería Estilos C.A.",
    slug: "zapateria-estilos",
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

const admin = {
  id: "admin-1",
  email: "admin@test.com",
  fullname: "Admin",
  role: "admin",
  default_business_id: FULL_ID,
} as User;

const employee = {
  id: "employee-1",
  email: "employee@test.com",
  fullname: "Employee",
  role: "employee",
  default_business_id: ESTILOS_ID,
} as User;

describe("useBusinessStore", () => {
  beforeEach(() => {
    window.localStorage.clear();
    queryClient.clear();
    useAuthStore.getState().clearAuth();
    useBusinessStore.setState({
      userId: null,
      activeBusinessId: null,
      selectedBusinessByUser: {},
    });
  });

  afterEach(() => {
    queryClient.clear();
    useAuthStore.getState().clearAuth();
  });

  it("inicia una sesión administrativa en Full Calzado por defecto", () => {
    useBusinessStore.getState().syncBusinessContext(admin, [FULL_ID, ESTILOS_ID]);

    expect(useBusinessStore.getState().activeBusinessId).toBe(FULL_ID);
  });

  it("persiste únicamente la selección por usuario mediante Zustand", () => {
    useBusinessStore.getState().syncBusinessContext(admin, [FULL_ID, ESTILOS_ID]);
    useBusinessStore.getState().setActiveBusiness(ESTILOS_ID, businesses);

    const persisted = JSON.parse(window.localStorage.getItem("business-selection") ?? "{}");

    expect(persisted.state).toEqual({
      selectedBusinessByUser: { [admin.id]: ESTILOS_ID },
    });
    expect(persisted.state.businesses).toBeUndefined();
  });

  it("restaura una selección persistida que todavía es accesible", () => {
    useBusinessStore.setState({
      selectedBusinessByUser: { [admin.id]: ESTILOS_ID },
    });

    useBusinessStore.getState().syncBusinessContext(admin, [FULL_ID, ESTILOS_ID]);

    expect(useBusinessStore.getState().activeBusinessId).toBe(ESTILOS_ID);
  });

  it("descarta una selección persistida cuando el usuario perdió acceso", () => {
    useBusinessStore.setState({
      selectedBusinessByUser: { [employee.id]: FULL_ID },
    });

    useBusinessStore.getState().syncBusinessContext(employee, [ESTILOS_ID]);

    expect(useBusinessStore.getState().activeBusinessId).toBe(ESTILOS_ID);
    expect(useBusinessStore.getState().selectedBusinessByUser[employee.id]).toBe(ESTILOS_ID);
  });

  it("rechaza seleccionar un negocio que no está en los accesos cargados", () => {
    useBusinessStore.getState().syncBusinessContext(admin, [FULL_ID]);

    const changed = useBusinessStore.getState().setActiveBusiness(ESTILOS_ID, [businesses[0]]);

    expect(changed).toBe(false);
    expect(useBusinessStore.getState().activeBusinessId).toBe(FULL_ID);
  });

  it("hidrata el negocio preferido persistido o por defecto sin esperar la red", () => {
    useBusinessStore.setState({
      selectedBusinessByUser: { [admin.id]: ESTILOS_ID },
    });

    useBusinessStore.getState().syncBusinessContext(admin, [ESTILOS_ID]);
    expect(useBusinessStore.getState().activeBusinessId).toBe(ESTILOS_ID);

    useBusinessStore.getState().clear();
    useBusinessStore.getState().syncBusinessContext(employee, [ESTILOS_ID]);
    expect(useBusinessStore.getState().activeBusinessId).toBe(ESTILOS_ID);
  });

  it("elimina la selección persistida cuando el usuario pierde acceso a todos los negocios", () => {
    useBusinessStore.setState({
      selectedBusinessByUser: { [employee.id]: FULL_ID, [admin.id]: ESTILOS_ID },
    });

    useBusinessStore.getState().syncBusinessContext(employee, []);

    expect(useBusinessStore.getState().activeBusinessId).toBeNull();
    expect(useBusinessStore.getState().selectedBusinessByUser).toEqual({ [admin.id]: ESTILOS_ID });
  });

  it("limpia el contexto en memoria sin borrar la preferencia persistida", () => {
    useBusinessStore.getState().syncBusinessContext(admin, [FULL_ID, ESTILOS_ID]);
    useBusinessStore.getState().setActiveBusiness(ESTILOS_ID, businesses);

    useBusinessStore.getState().clear();

    expect(useBusinessStore.getState().userId).toBeNull();
    expect(useBusinessStore.getState().activeBusinessId).toBeNull();
    expect(useBusinessStore.getState().selectedBusinessByUser[admin.id]).toBe(ESTILOS_ID);
  });

  it("conserva el negocio seleccionado al navegar cuando la lista de negocios está más actualizada que el perfil", () => {
    const sessionEmployee: SessionUser = {
      ...employee,
      is_active: true,
      created_at: null,
      updated_at: null,
      default_business_id: FULL_ID,
      permissions: ["operations.use"],
      businessIds: [FULL_ID],
    };

    useAuthStore.getState().setAuth(sessionEmployee);
    queryClient.setQueryData(accessibleBusinessesQueryOptions(sessionEmployee.id).queryKey, businesses);

    const beforeLoad = AppRoute.options.beforeLoad!;
    beforeLoad({ location: { pathname: "/dashboard", href: "/dashboard" } } as never);
    expect(useBusinessStore.getState().activeBusinessId).toBe(FULL_ID);

    expect(useBusinessStore.getState().setActiveBusiness(ESTILOS_ID, businesses)).toBe(true);

    beforeLoad({ location: { pathname: "/inventory", href: "/inventory" } } as never);
    expect(useBusinessStore.getState().activeBusinessId).toBe(ESTILOS_ID);
  });
});
