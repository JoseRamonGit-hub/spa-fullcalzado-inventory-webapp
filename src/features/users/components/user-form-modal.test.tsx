import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Business, ManagedUser } from "@/types";
import { UserFormModal } from "./user-form-modal";

const ACTIVE_BUSINESS_ID = "10000000-0000-0000-0000-000000000001";
const INACTIVE_BUSINESS_ID = "10000000-0000-0000-0000-000000000002";

const activeBusinesses: Business[] = [
  {
    id: ACTIVE_BUSINESS_ID,
    name: "Full Calzado C.A.",
    slug: "full-calzado",
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "10000000-0000-0000-0000-000000000003",
    name: "Zapatería Estilos C.A.",
    slug: "zapateria-estilos",
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

const SECOND_ACTIVE_BUSINESS_ID = "10000000-0000-0000-0000-000000000003";

describe("UserFormModal", () => {
  it("retira negocios inactivos al editar o desactivar una cuenta existente", async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();

    const managedUser: ManagedUser = {
      id: "a0000000-0000-0000-0000-000000000002",
      fullname: "Ana Pérez",
      email: "ana@tienda.com",
      role: "employee",
      is_active: true,
      default_business_id: INACTIVE_BUSINESS_ID,
      business_ids: [ACTIVE_BUSINESS_ID, INACTIVE_BUSINESS_ID],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: null,
    };

    render(
      <UserFormModal
        open
        onOpenChange={onOpenChange}
        businesses={activeBusinesses}
        user={managedUser}
        onCreate={vi.fn()}
        onUpdate={onUpdate}
        isPending={false}
      />,
    );

    fireEvent.change(screen.getByLabelText("Estado"), { target: { value: "inactive" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar usuario" }));

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith({
        id: managedUser.id,
        fullname: "Ana Pérez",
        role: "employee",
        is_active: false,
        business_ids: [ACTIVE_BUSINESS_ID],
        default_business_id: ACTIVE_BUSINESS_ID,
      });
    });

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("permite guardar un administrador que tenía asignaciones a negocios inactivos", async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);

    const managedAdmin: ManagedUser = {
      id: "a0000000-0000-0000-0000-000000000001",
      fullname: "Carlos Admin",
      email: "carlos@tienda.com",
      role: "admin",
      is_active: true,
      default_business_id: ACTIVE_BUSINESS_ID,
      business_ids: [INACTIVE_BUSINESS_ID],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: null,
    };

    render(
      <UserFormModal
        open
        onOpenChange={vi.fn()}
        businesses={activeBusinesses}
        user={managedAdmin}
        onCreate={vi.fn()}
        onUpdate={onUpdate}
        isPending={false}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Guardar usuario" }));

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith({
        id: managedAdmin.id,
        fullname: "Carlos Admin",
        role: "admin",
        is_active: true,
        business_ids: [],
        default_business_id: ACTIVE_BUSINESS_ID,
      });
    });
  });

  it("conserva el negocio predeterminado de un administrador al quitar su asignación explícita", async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);

    const managedAdmin: ManagedUser = {
      id: "a0000000-0000-0000-0000-000000000001",
      fullname: "Maria Admin",
      email: "maria@tienda.com",
      role: "admin",
      is_active: true,
      default_business_id: ACTIVE_BUSINESS_ID,
      business_ids: [ACTIVE_BUSINESS_ID],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: null,
    };

    render(
      <UserFormModal
        open
        onOpenChange={vi.fn()}
        businesses={activeBusinesses}
        user={managedAdmin}
        onCreate={vi.fn()}
        onUpdate={onUpdate}
        isPending={false}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Full Calzado C\.A\./i }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar usuario" }));

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith({
        id: managedAdmin.id,
        fullname: "Maria Admin",
        role: "admin",
        is_active: true,
        business_ids: [],
        default_business_id: ACTIVE_BUSINESS_ID,
      });
    });
  });

  it("sincroniza el negocio predeterminado al cambiar un administrador sin asignaciones a empleado", async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);

    const managedAdmin: ManagedUser = {
      id: "a0000000-0000-0000-0000-000000000001",
      fullname: "Maria Admin",
      email: "maria@tienda.com",
      role: "admin",
      is_active: true,
      default_business_id: ACTIVE_BUSINESS_ID,
      business_ids: [],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: null,
    };

    render(
      <UserFormModal
        open
        onOpenChange={vi.fn()}
        businesses={activeBusinesses}
        user={managedAdmin}
        onCreate={vi.fn()}
        onUpdate={onUpdate}
        isPending={false}
      />,
    );

    fireEvent.change(screen.getByLabelText("Rol"), { target: { value: "employee" } });
    expect(screen.getByLabelText<HTMLSelectElement>("Negocio al iniciar").value).toBe("");

    fireEvent.click(screen.getByRole("button", { name: /Zapatería Estilos C\.A\./i }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar usuario" }));

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith({
        id: managedAdmin.id,
        fullname: "Maria Admin",
        role: "employee",
        is_active: true,
        business_ids: [SECOND_ACTIVE_BUSINESS_ID],
        default_business_id: SECOND_ACTIVE_BUSINESS_ID,
      });
    });
  });

  it("permite desactivar un empleado cuyas asignaciones previas quedaron inactivas", async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();

    const managedUser: ManagedUser = {
      id: "a0000000-0000-0000-0000-000000000002",
      fullname: "Ana Pérez",
      email: "ana@tienda.com",
      role: "employee",
      is_active: true,
      default_business_id: INACTIVE_BUSINESS_ID,
      business_ids: [INACTIVE_BUSINESS_ID],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: null,
    };

    render(
      <UserFormModal
        open
        onOpenChange={onOpenChange}
        businesses={activeBusinesses}
        user={managedUser}
        onCreate={vi.fn()}
        onUpdate={onUpdate}
        isPending={false}
      />,
    );

    fireEvent.change(screen.getByLabelText("Estado"), { target: { value: "inactive" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar usuario" }));

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith({
        id: managedUser.id,
        fullname: "Ana Pérez",
        role: "employee",
        is_active: false,
        business_ids: [],
        default_business_id: ACTIVE_BUSINESS_ID,
      });
    });

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
