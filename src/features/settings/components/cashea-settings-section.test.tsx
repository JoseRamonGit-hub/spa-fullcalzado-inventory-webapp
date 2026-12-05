import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CasheaSettingsSection } from "./cashea-settings-section";

const { mutate } = vi.hoisted(() => ({ mutate: vi.fn() }));
vi.mock("@/features/cashea/hooks/useCasheaQueries", () => ({
  useCasheaSettings: () => ({ data: { serviceFeePct: 4, advanceFeePct: 4, ivaPct: 16, islrPct: 2 } }),
}));
vi.mock("@/features/cashea/hooks/useCasheaMutations", () => ({
  useUpdateCasheaSettings: () => ({ mutate, isPending: false }),
}));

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
  fireEvent.change(screen.getByLabelText("IVA sobre servicios prestados"), { target: { value: "12,5" } });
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
