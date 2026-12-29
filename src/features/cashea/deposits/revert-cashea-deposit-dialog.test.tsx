import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useBusinessStore } from "@/features/business";
import { casheaService } from "@/services/cashea-service";
import type { CasheaDepositWithOrders, RevertedCasheaDepositReceipt } from "@/types";
import { RevertCasheaDepositDialog } from "./revert-cashea-deposit-dialog";

const BUSINESS_ID = "business-1";
const DEPOSIT_ID = "dep-1";

const depositDetail: CasheaDepositWithOrders = {
  id: DEPOSIT_ID,
  business_id: BUSINESS_ID,
  deposit_date: "2026-12-08",
  received_ves: 2140.8,
  applied_rate: 40,
  original_net_usd: 53.04,
  expected_net_usd: 53.52,
  implied_rate: 40,
  difference_usd: 0,
  reference: "REF-ADJ",
  report_business_id: null,
  report_adjustments: { iva_withheld: 0.48 },
  adjustment_note: "Retención verificada",
  created_by: "admin-1",
  created_at: "2026-12-08T15:00:00Z",
  reverted_at: null,
  reverted_by: null,
  revert_note: null,
  cashea_orders: [{ order_number: "255000001" }],
};

const revertReceipt: RevertedCasheaDepositReceipt = {
  deposit_id: DEPOSIT_ID,
  business_id: BUSINESS_ID,
  deposit_date: "2026-12-08",
  received_ves: 2140.8,
  applied_rate: 40,
  original_net_usd: 53.04,
  expected_net_usd: 53.52,
  implied_rate: 40,
  difference_usd: 0,
  reference: "REF-ADJ",
  report_business_id: null,
  report_adjustments: { iva_withheld: 0.48 },
  adjustment_note: "Retención verificada",
  created_by: "admin-1",
  created_at: "2026-12-08T15:00:00Z",
  reverted_at: "2026-12-09T10:00:00Z",
  reverted_by: "admin-1",
  revert_note: "Monto corregido",
  reopened_order_ids: ["order-1"],
};

afterEach(() => {
  vi.restoreAllMocks();
  useBusinessStore.getState().clear();
});

describe("RevertCasheaDepositDialog", () => {
  it("muestra neto original y ajustado, exige nota y reutiliza requestId solo mientras la nota no cambie", async () => {
    useBusinessStore.setState({ activeBusinessId: BUSINESS_ID });
    vi.spyOn(casheaService, "getDeposit").mockResolvedValue(depositDetail);
    const revertSpy = vi
      .spyOn(casheaService, "revertDeposit")
      .mockRejectedValueOnce(new Error("Network error"))
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce(revertReceipt);
    const onOpenChange = vi.fn();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    await act(async () => {
      render(
        <QueryClientProvider client={queryClient}>
          <RevertCasheaDepositDialog isOpen onOpenChange={onOpenChange} depositId={DEPOSIT_ID} />
        </QueryClientProvider>,
      );
    });

    expect(await screen.findByText("Neto original")).toBeInTheDocument();
    expect(screen.getByText("$53.04")).toBeInTheDocument();
    expect(screen.getByText("Neto ajustado")).toBeInTheDocument();
    expect(screen.getByText("$53.52")).toBeInTheDocument();

    const submitButton = screen.getByRole("button", { name: "Revertir depósito" });
    expect(submitButton).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "  Error de monto  " } });
    await waitFor(() => expect(submitButton).toBeEnabled());

    fireEvent.click(submitButton);
    await waitFor(() => expect(revertSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/No se pudo revertir el Depósito Cashea/)).toBeInTheDocument();

    // Retry with identical note reuses the exact same requestId
    fireEvent.click(submitButton);
    await waitFor(() => expect(revertSpy).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(submitButton).toBeEnabled());

    const firstPayload = revertSpy.mock.calls[0][1];
    const secondPayload = revertSpy.mock.calls[1][1];
    expect(firstPayload.requestId).toBeTruthy();
    expect(secondPayload.requestId).toBe(firstPayload.requestId);
    expect(firstPayload).toMatchObject({ depositId: DEPOSIT_ID, note: "Error de monto" });

    // Editing the note generates a fresh requestId
    fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "Monto corregido" } });
    fireEvent.click(submitButton);
    await waitFor(() => expect(revertSpy).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));

    const thirdPayload = revertSpy.mock.calls[2][1];
    expect(thirdPayload.requestId).not.toBe(firstPayload.requestId);
    expect(thirdPayload).toMatchObject({ depositId: DEPOSIT_ID, note: "Monto corregido" });
  });
});
