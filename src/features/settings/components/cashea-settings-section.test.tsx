import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CasheaSettingsSection } from "./cashea-settings-section";

const { mutate } = vi.hoisted(() => ({ mutate: vi.fn() }));
vi.mock("@/features/cashea", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/cashea")>()),
  useCasheaSettings: () => ({ data: { serviceFeePct: 4, advanceFeePct: 4, ivaPct: 16, islrPct: 2 } }),
  useUpdateCasheaSettings: () => ({ mutate, isPending: false }),
}));

describe("CasheaSettingsSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("bloquea IVA e ISLR y guarda los porcentajes editados al abrir el candado", async () => {
    render(
      <TooltipProvider>
        <CasheaSettingsSection />
      </TooltipProvider>,
    );
    expect(screen.getByText("16 %")).toBeVisible();
    expect(screen.getByText("2 %")).toBeVisible();
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Desbloquear para editar" }));
    fireEvent.change(screen.getByLabelText("IVA sobre servicios prestados"), { target: { value: "12.5" } });
    fireEvent.change(screen.getByLabelText("ISLR retenido por el aliado"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        { serviceFeePct: 4, advanceFeePct: 4, ivaPct: 12.5, islrPct: 3, applyToPending: true },
        expect.any(Object),
      ),
    );
  });

  it("guarda cambios por defecto con applyToPending en false para no recalcular órdenes existentes", async () => {
    render(
      <TooltipProvider>
        <CasheaSettingsSection />
      </TooltipProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Desbloquear para editar" }));
    fireEvent.change(screen.getByLabelText("Servicios prestados"), { target: { value: "5" } });
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        { serviceFeePct: 5, advanceFeePct: 4, ivaPct: 16, islrPct: 2, applyToPending: false },
        expect.any(Object),
      ),
    );
  });
});
