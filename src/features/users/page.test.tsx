import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { can, useAuthStore } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import { queryClient } from "@/lib/query-client";
import { Route as UsersRoute } from "@/routes/_app/users";
import { authService } from "@/services/auth-service";
import { businessesService } from "@/services/businesses-service";
import { usersService } from "@/services/users-service";
import type { Business, ManagedUser, SessionUser } from "@/types";
import { UsersPage } from "./page";

const FULL_BUSINESS_ID = "10000000-0000-0000-0000-000000000001";
const ESTILOS_BUSINESS_ID = "10000000-0000-0000-0000-000000000002";

const businesses: Business[] = [
  {
    id: FULL_BUSINESS_ID,
    name: "Full Calzado C.A.",
    slug: "full-calzado",
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: ESTILOS_BUSINESS_ID,
    name: "Zapatería Estilos C.A.",
    slug: "zapateria-estilos",
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

const adminSession: SessionUser = {
  id: "a0000000-0000-0000-0000-000000000001",
  email: "maria@tienda.com",
  fullname: "Maria Admin",
  role: "admin",
  is_active: true,
  default_business_id: FULL_BUSINESS_ID,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  permissions: [
    "operations.use",
    "businesses.all",
    "users.manage",
    "products.manage",
    "returns.refund",
    "cashea.manage",
    "cashea.configure",
    "cashea.attach_past",
  ],
  businessIds: [FULL_BUSINESS_ID, ESTILOS_BUSINESS_ID],
};

const employeeSession: SessionUser = {
  id: "a0000000-0000-0000-0000-000000000002",
  email: "carlos@tienda.com",
  fullname: "Carlos Perez",
  role: "employee",
  is_active: true,
  default_business_id: FULL_BUSINESS_ID,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  permissions: ["operations.use"],
  businessIds: [FULL_BUSINESS_ID],
};

const initialDirectory: ManagedUser[] = [
  {
    id: adminSession.id,
    email: adminSession.email,
    fullname: adminSession.fullname,
    role: "admin",
    is_active: true,
    default_business_id: FULL_BUSINESS_ID,
    business_ids: [FULL_BUSINESS_ID],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: employeeSession.id,
    email: employeeSession.email,
    fullname: employeeSession.fullname,
    role: "employee",
    is_active: true,
    default_business_id: FULL_BUSINESS_ID,
    business_ids: [FULL_BUSINESS_ID],
    created_at: "2026-01-02T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
  },
];

async function renderUsersRoute(session: SessionUser) {
  useAuthStore.getState().setAuth(session);
  useBusinessStore.getState().syncBusinessContext(session, session.businessIds);

  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const appRoute = createRoute({ getParentRoute: () => rootRoute, id: "/_app", component: () => <Outlet /> });
  const inventoryRoute = createRoute({
    getParentRoute: () => appRoute,
    path: "/inventory",
    component: () => <div>Inventario</div>,
  });
  const usersRoute = createRoute({
    getParentRoute: () => appRoute,
    path: "/users",
    beforeLoad: () => (UsersRoute.options.beforeLoad as () => void)(),
    loader: () => (UsersRoute.options.loader as () => void)(),
    component: UsersPage,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([appRoute.addChildren([inventoryRoute, usersRoute])]),
    history: createMemoryHistory({ initialEntries: ["/users"] }),
  });

  await act(async () => {
    await router.load();
    render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </QueryClientProvider>,
    );
  });

  return router;
}

describe("UsersPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient.clear();
    vi.spyOn(businessesService, "getAccessible").mockResolvedValue(businesses);
    vi.spyOn(usersService, "getManagedUsers").mockResolvedValue(initialDirectory);
  });

  afterEach(() => {
    queryClient.clear();
  });

  it("bloquea el acceso de un empleado al directorio sin consultar usuarios", async () => {
    const router = await renderUsersRoute(employeeSession);

    expect(router.state.location.pathname).toBe("/inventory");
    expect(screen.getByText("Inventario")).toBeInTheDocument();
    expect(usersService.getManagedUsers).not.toHaveBeenCalled();
  });

  it("permite crear, editar y desactivar usuarios refrescando el directorio", async () => {
    let directory = [...initialDirectory];
    vi.mocked(usersService.getManagedUsers).mockImplementation(async () => directory);
    const createSpy = vi.spyOn(usersService, "createUser").mockImplementation(async (input) => {
      const created: ManagedUser = {
        id: "a0000000-0000-0000-0000-000000000099",
        email: input.email,
        fullname: input.fullname,
        role: input.role,
        is_active: true,
        default_business_id: input.default_business_id,
        business_ids: input.business_ids,
        created_at: "2026-06-01T00:00:00Z",
        updated_at: "2026-06-01T00:00:00Z",
      };
      directory = [created, ...directory];
      return created;
    });
    const updateSpy = vi.spyOn(usersService, "updateUser").mockImplementation(async (input) => {
      const updated = directory.find((item) => item.id === input.id)!;
      const next: ManagedUser = {
        ...updated,
        fullname: input.fullname,
        role: input.role,
        is_active: input.is_active,
        business_ids: input.business_ids,
        default_business_id: input.default_business_id,
      };
      directory = directory.map((item) => (item.id === input.id ? next : item));
      return next;
    });

    await renderUsersRoute(adminSession);

    expect(await screen.findByText("Carlos Perez")).toBeInTheDocument();
    expect(screen.getByText("Todos los negocios")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Nuevo usuario/i }));
    const createDialog = await screen.findByRole("dialog");
    fireEvent.change(within(createDialog).getByLabelText("Nombre"), { target: { value: "Sofía Ventas" } });
    fireEvent.change(within(createDialog).getByLabelText("Correo electrónico"), {
      target: { value: "sofia@tienda.com" },
    });
    fireEvent.change(within(createDialog).getByLabelText("Contraseña temporal"), {
      target: { value: "secret123" },
    });
    fireEvent.click(within(createDialog).getByRole("button", { name: /Zapatería Estilos C\.A\./i }));
    fireEvent.click(within(createDialog).getByRole("button", { name: "Guardar usuario" }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        fullname: "Sofía Ventas",
        email: "sofia@tienda.com",
        password: "secret123",
        role: "employee",
        business_ids: [ESTILOS_BUSINESS_ID],
        default_business_id: ESTILOS_BUSINESS_ID,
      });
    });
    expect(await screen.findByText("Sofía Ventas")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Editar a Carlos Perez" }));
    const editDialog = await screen.findByRole("dialog");
    fireEvent.change(within(editDialog).getByLabelText("Nombre"), { target: { value: "Carlos Inactivo" } });
    fireEvent.change(within(editDialog).getByLabelText("Estado"), { target: { value: "inactive" } });
    fireEvent.click(within(editDialog).getByRole("button", { name: "Guardar usuario" }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({
        id: employeeSession.id,
        fullname: "Carlos Inactivo",
        role: "employee",
        is_active: false,
        business_ids: [FULL_BUSINESS_ID],
        default_business_id: FULL_BUSINESS_ID,
      });
    });
    expect(await screen.findByText("Carlos Inactivo")).toBeInTheDocument();
    expect(screen.getByText("Inactivo")).toBeInTheDocument();
  });

  it("actualiza permisos, selección de negocio y sale del directorio al degradar la propia cuenta", async () => {
    const demotedSelf: ManagedUser = {
      ...initialDirectory[0],
      role: "employee",
      business_ids: [ESTILOS_BUSINESS_ID],
      default_business_id: ESTILOS_BUSINESS_ID,
    };
    const demotedProfile: SessionUser = {
      ...adminSession,
      role: "employee",
      default_business_id: ESTILOS_BUSINESS_ID,
      permissions: ["operations.use"],
      businessIds: [ESTILOS_BUSINESS_ID],
    };

    vi.spyOn(usersService, "updateUser").mockResolvedValueOnce(demotedSelf);
    vi.spyOn(authService, "getProfile").mockResolvedValueOnce(demotedProfile);

    const router = await renderUsersRoute(adminSession);
    expect(await screen.findByText("Maria Admin")).toBeInTheDocument();
    const initialDirectoryCalls = vi.mocked(usersService.getManagedUsers).mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: "Editar a Maria Admin" }));
    const editDialog = await screen.findByRole("dialog");
    fireEvent.change(within(editDialog).getByLabelText("Rol"), { target: { value: "employee" } });
    fireEvent.click(within(editDialog).getByRole("button", { name: /Zapatería Estilos C\.A\./i }));
    fireEvent.click(within(editDialog).getByRole("button", { name: /Full Calzado C\.A\./i }));
    fireEvent.click(within(editDialog).getByRole("button", { name: "Guardar usuario" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/inventory");
    });

    expect(can(useAuthStore.getState().user, "users.manage")).toBe(false);
    expect(useBusinessStore.getState().activeBusinessId).toBe(ESTILOS_BUSINESS_ID);
    expect(vi.mocked(usersService.getManagedUsers).mock.calls.length).toBe(initialDirectoryCalls);
    expect(toast.success).toHaveBeenCalledWith("Usuario actualizado correctamente.");
  });

  it("muestra el error del servidor y conserva el borrador si se revocó permiso con el modal abierto", async () => {
    vi.spyOn(usersService, "updateUser").mockRejectedValueOnce(
      new Error("Solo un administrador puede actualizar usuarios"),
    );

    await renderUsersRoute(adminSession);
    expect(await screen.findByText("Carlos Perez")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Editar a Carlos Perez" }));
    const editDialog = await screen.findByRole("dialog");
    const nameInput = within(editDialog).getByLabelText<HTMLInputElement>("Nombre");
    fireEvent.change(nameInput, { target: { value: "Carlos Bloqueado" } });
    fireEvent.click(within(editDialog).getByRole("button", { name: "Guardar usuario" }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Solo un administrador puede actualizar usuarios");
    });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(nameInput.value).toBe("Carlos Bloqueado");
  });
});
