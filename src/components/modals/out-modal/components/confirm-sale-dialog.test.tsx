import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { Business, CasheaOrderInput, User } from "@/types";
import { formatCurrencyUSD } from "@/utils/formatters";
import type { ModalExchangeRate } from "@/components/modals/shared/use-modal-exchange-rate";
import { businessKeys, useBusinessStore } from "@/features/business";
import { useAuthStore } from "@/features/auth";
import { ConfirmSaleDialog } from "./confirm-sale-dialog";
import type { PendingSaleLine } from "../types";
import { TooltipProvider } from "@/components/ui/tooltip";

const USER_ID = "user-1";
const BUSINESS_ID = "business-1";

const user: User = {
  id: USER_ID,
  email: "cajero@example.com",
  fullname: "Cajero",
  role: "employee",
  is_active: true,
  default_business_id: BUSINESS_ID,
  created_at: "2026-08-08T00:00:00Z",
  updated_at: null,
};

const business: Business = {
  id: BUSINESS_ID,
  name: "Full Calzado",
  slug: "full-calzado",
  is_active: true,
  created_at: "2026-08-08T00:00:00Z",
  updated_at: "2026-08-08T00:00:00Z",
};

const saleLines: PendingSaleLine[] = [
  {
    tempId: "line-1",
    productId: "product-1",
    code: "FC-01",
    description: "Producto 1",
    quantity: 2,
    priceUsd: 20,
    priceVes: 1_800,
    totalUsd: 40,
    totalVes: 3_600,
    availableStock: 5,
  },
  {
    tempId: "line-2",
    productId: "product-2",
    code: "FC-02",
    description: "Producto 2",
    quantity: 1,
    priceUsd: 35,
    priceVes: 3_150,
    totalUsd: 35,
    totalVes: 3_150,
    availableStock: 4,
  },
];

const exchangeRate: ModalExchangeRate = {
  value: 90,
  isReady: true,
  isLoading: false,
  displayValue: "Bs. 90,00",
  statusTitle: "",
  statusMessage: "",
};

const casheaOrder: CasheaOrderInput = {
  order_number: "6400685",
  invoice_number: "551-000738",
  total_usd: 75,
  paid_today_usd: 25,
  financed_usd: 50,
};

function createWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(businessKeys.accessible(USER_ID), [business]);

  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>{children}</TooltipProvider>
      </QueryClientProvider>
    );
  };
}

describe("ConfirmSaleDialog", () => {
  beforeEach(() => {
    useAuthStore.setState({ user: { ...user, permissions: ["operations.use"], businessIds: [BUSINESS_ID] } });
    useBusinessStore.setState({ userId: USER_ID, activeBusinessId: BUSINESS_ID });
  });

  describe("Venta Cashea", () => {
    function renderCasheaDialog(options: { casheaSaleTotalMismatch?: boolean; order?: CasheaOrderInput } = {}) {
      render(
        <ConfirmSaleDialog
          isOpen
          onOpenChange={vi.fn()}
          pendingSaleLines={saleLines}
          exchangeRate={exchangeRate}
          totalAmountUsd={75}
          totalAmountVes={6_750}
          casheaOrder={options.order ?? casheaOrder}
          casheaSaleTotalMismatch={options.casheaSaleTotalMismatch ?? false}
          isSubmissionPending={false}
          onConfirmSubmit={vi.fn()}
        />,
        { wrapper: createWrapper() },
      );
    }

    function getAmountRow(label: string) {
      const row = screen.getByText(label).closest("div");
      if (!row) throw new Error(`Expected row for ${label}`);
      return row;
    }

    it("muestra inicial y monto financiado y permite registrar sin confirmación extra cuando cuadra", () => {
      renderCasheaDialog();

      expect(within(getAmountRow("Inicial")).getByText(formatCurrencyUSD(25))).toBeInTheDocument();
      expect(within(getAmountRow("Monto financiado")).getByText(formatCurrencyUSD(50))).toBeInTheDocument();
      expect(screen.getByText("#6400685")).toBeInTheDocument();
      expect(screen.getByText("Factura 551-000738")).toBeInTheDocument();
      expect(screen.queryByText("Cupón de cuota inicial")).not.toBeInTheDocument();
      expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Registrar venta" })).toBeEnabled();
    });

    it("desglosa el cupón de cuota inicial cuando es mayor que cero y muestra la insignia del cupón en el total", () => {
      renderCasheaDialog({
        order: {
          ...casheaOrder,
          invoice_number: "Sin factura",
          coupon_usd: 10,
          initial_coupon_usd: 4,
          financed_usd: 46,
        },
      });

      expect(within(getAmountRow("Monto financiado")).getByText(formatCurrencyUSD(46))).toBeInTheDocument();
      expect(within(getAmountRow("Cupón de cuota inicial")).getByText(formatCurrencyUSD(4))).toBeInTheDocument();
      expect(
        within(getAmountRow("Total de la orden")).getByText(`Cupón ${formatCurrencyUSD(-10)}`),
      ).toBeInTheDocument();
      expect(screen.getByText("Sin factura")).toBeInTheDocument();
      expect(screen.queryByText("Factura Sin factura")).not.toBeInTheDocument();
    });

    it("exige confirmar la advertencia cuando el total de la orden difiere del total de la venta", () => {
      renderCasheaDialog({
        casheaSaleTotalMismatch: true,
        order: { ...casheaOrder, total_usd: 80, paid_today_usd: 30 },
      });

      expect(screen.getByText(/difiere del total de la venta/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Registrar venta" })).toBeDisabled();

      fireEvent.click(screen.getByRole("checkbox", { name: /Confirmo el total de la Orden Cashea/ }));

      expect(screen.getByRole("button", { name: "Registrar venta" })).toBeEnabled();
    });
  });

  it("muestra $49.20, 4.488,74 Bs. y la tasa con cuatro decimales al confirmar tres pares de $16.40", () => {
    render(
      <ConfirmSaleDialog
        isOpen
        onOpenChange={vi.fn()}
        pendingSaleLines={[
          {
            tempId: "p-1",
            productId: "prod-1",
            code: "PREC-1640",
            description: "Calzado precisión",
            quantity: 3,
            priceUsd: 16.4,
            priceVes: 1496.25,
            totalUsd: 49.2,
            totalVes: 4488.74,
            availableStock: 10,
          },
        ]}
        exchangeRate={{
          value: 91.2345,
          isReady: true,
          isLoading: false,
          displayValue: "91,2345 Bs.",
          statusTitle: "",
          statusMessage: "",
        }}
        totalAmountUsd={49.2}
        totalAmountVes={4488.74}
        isSubmissionPending={false}
        onConfirmSubmit={vi.fn()}
      />,
      { wrapper: createWrapper() },
    );

    expect(screen.getAllByText("$49.20").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("4.488,74 Bs.")).toBeVisible();
    expect(screen.getByText("91,2345 Bs.")).toBeVisible();
  });
});
