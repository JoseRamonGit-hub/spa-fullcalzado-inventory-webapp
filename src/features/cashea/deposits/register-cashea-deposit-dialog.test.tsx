import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useBusinessStore } from "@/features/business";
import { casheaService } from "@/services/cashea-service";
import type { CasheaDepositReceipt, CasheaOrder } from "@/types";
import { RegisterCasheaDepositDialog } from "./register-cashea-deposit-dialog";

const BUSINESS_ID = "business-1";

function makeOrder(overrides: Partial<CasheaOrder>): CasheaOrder {
  return {
    id: overrides.id ?? "order-1",
    business_id: BUSINESS_ID,
    sale_id: overrides.sale_id ?? "sale-1",
    sale_date: overrides.sale_date ?? "2026-11-24",
    exchange_rate: 40,
    order_number: overrides.order_number ?? "255000001",
    invoice_number: overrides.invoice_number ?? "F-101",
    total_usd: overrides.total_usd ?? 89,
    paid_today_usd: overrides.paid_today_usd ?? 31.6,
    financed_usd: overrides.financed_usd ?? 53.4,
    coupon_usd: overrides.coupon_usd ?? 10,
    initial_coupon_usd: overrides.initial_coupon_usd ?? 4,
    service_fee_pct: 4,
    advance_fee_pct: 4,
    iva_pct: 16,
    islr_pct: 2,
    advance_discount_usd: overrides.advance_discount_usd ?? 2.14,
    expected_net_usd: overrides.expected_net_usd ?? 51.2,
    status: "pending",
    deposit_id: null,
    collected_at: null,
    voided_at: null,
    voided_by: null,
    void_reason: null,
    void_note: null,
    void_exchange_rate: null,
    attached_at: null,
    created_by: "admin-1",
    created_at: "2026-11-24T14:00:00Z",
  };
}

const benchmarkOrders: CasheaOrder[] = [
  makeOrder({
    id: "order-1",
    order_number: "255000001",
    total_usd: 89,
    paid_today_usd: 31.6,
    financed_usd: 53.4,
    coupon_usd: 10,
    initial_coupon_usd: 4,
    advance_discount_usd: 2.14,
    expected_net_usd: 51.2,
  }),
  makeOrder({
    id: "order-2",
    order_number: "255000002",
    invoice_number: "F-102",
    total_usd: 28,
    paid_today_usd: 16.8,
    financed_usd: 11.2,
    coupon_usd: 0,
    initial_coupon_usd: 0,
    advance_discount_usd: 0.45,
    expected_net_usd: 9.47,
  }),
];

const receipt: CasheaDepositReceipt = {
  deposit_id: "dep-6068",
  business_id: BUSINESS_ID,
  deposit_date: "2026-11-24",
  received_ves: 2427.2,
  applied_rate: 40,
  original_net_usd: null,
  expected_net_usd: 60.68,
  implied_rate: 40,
  difference_usd: 0,
  reference: "REF-6068",
  report_business_id: null,
  report_adjustments: null,
  adjustment_note: null,
  created_by: "admin-1",
  created_at: "2026-11-24T18:00:00Z",
  order_ids: ["order-1", "order-2"],
};

afterEach(() => {
  vi.restoreAllMocks();
  useBusinessStore.getState().clear();
});

describe("RegisterCasheaDepositDialog", () => {
  it("reutiliza la misma clave requestId al reintentar el caso de $60,68 / Bs 2.427,20 y cambia al editar el borrador", async () => {
    useBusinessStore.setState({ activeBusinessId: BUSINESS_ID });
    const registerSpy = vi
      .spyOn(casheaService, "registerDeposit")
      .mockRejectedValueOnce(new Error("Network error"))
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce(receipt);
    const onRegistered = vi.fn();
    const onOpenChange = vi.fn();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    await act(async () => {
      render(
        <QueryClientProvider client={queryClient}>
          <RegisterCasheaDepositDialog
            isOpen
            onOpenChange={onOpenChange}
            orders={benchmarkOrders}
            onRegistered={onRegistered}
          />
        </QueryClientProvider>,
      );
    });

    expect(screen.getByText("$60.68")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Bolívares recibidos"), { target: { value: "2427.20" } });
    fireEvent.change(screen.getByLabelText("Tasa aplicada"), { target: { value: "40" } });
    fireEvent.change(screen.getByLabelText("Referencia"), { target: { value: "REF-6068" } });

    expect(screen.getByText("$0.00")).toBeInTheDocument();

    const submitButton = screen.getByRole("button", { name: "Registrar depósito" });
    await waitFor(() => expect(submitButton).toBeEnabled());

    fireEvent.click(submitButton);
    await waitFor(() => expect(registerSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/No se pudo registrar el Depósito Cashea/)).toBeInTheDocument();

    // Retry with identical draft must reuse the same requestId
    fireEvent.click(submitButton);
    await waitFor(() => expect(registerSpy).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(submitButton).toBeEnabled());

    const firstPayload = registerSpy.mock.calls[0][1];
    const secondPayload = registerSpy.mock.calls[1][1];
    expect(firstPayload.requestId).toBeTruthy();
    expect(secondPayload.requestId).toBe(firstPayload.requestId);
    expect(firstPayload.expectedOriginalNetUsd).toBe(60.68);
    expect(firstPayload.receivedVes).toBe(2427.2);
    expect(firstPayload.appliedRate).toBe(40);

    // Changing the draft generates a new requestId
    fireEvent.change(screen.getByLabelText("Referencia"), { target: { value: "REF-6068-B" } });
    fireEvent.click(submitButton);
    await waitFor(() => expect(registerSpy).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));

    const thirdPayload = registerSpy.mock.calls[2][1];
    expect(thirdPayload.requestId).not.toBe(firstPayload.requestId);
    expect(thirdPayload.reference).toBe("REF-6068-B");
    expect(onRegistered).toHaveBeenCalledWith(["order-1", "order-2"]);
  });
});
