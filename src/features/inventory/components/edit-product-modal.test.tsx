import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EditProductModal } from "./edit-product-modal";
import type { Product } from "@/types";

vi.mock("sonner", () => ({
  toast: {
    info: vi.fn(),
    promise: vi.fn(),
  },
}));

vi.mock("@/features/inventory/hooks/use-product-mutations", () => ({
  useUpdateProductCatalog: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));

vi.mock("@/components/ui/overflow-tooltip", () => ({
  OverflowTooltip: ({ children, ...props }: React.ComponentProps<"span">) => <span {...props}>{children}</span>,
}));

vi.mock("@/components/modals/shared/responsive-modal", () => ({
  ResponsiveModal: ({
    open,
    title,
    children,
    footer,
  }: {
    open: boolean;
    title: string;
    children: React.ReactNode;
    footer: React.ReactNode;
  }) =>
    open ? (
      <section aria-label={title}>
        {children}
        {footer}
      </section>
    ) : null,
}));

vi.mock("@/components/modals/shared/modal-ui", () => ({
  ConfirmDialogSummarySection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
}));

vi.mock("@/components/modals/shared/confirmation-modal", () => ({
  ConfirmationProductIdentity: ({ code, description }: { code: string; description: string }) => (
    <span>
      {description} — {code}
    </span>
  ),
  ConfirmationModal: ({
    open,
    title,
    description,
    confirmLabel,
    cancelLabel,
    children,
  }: {
    open: boolean;
    title: string;
    description: React.ReactNode;
    confirmLabel: string;
    cancelLabel?: string;
    children: React.ReactNode;
  }) =>
    open ? (
      <section aria-label={title}>
        <p>{description}</p>
        {children}
        <button type="button">{cancelLabel ?? "Volver a editar"}</button>
        <button type="button">{confirmLabel}</button>
      </section>
    ) : null,
}));

const product: Product = {
  id: "product-1",
  business_id: "business-1",
  code: "FC-101",
  description: "Deportivo clásico para caballero",
  price_usd: 25,
  stock: 8,
  active: true,
  created_at: "2026-08-01T12:00:00Z",
  updated_at: "2026-08-01T12:00:00Z",
};

describe("EditProductModal", () => {
  it("formats thousands with comma and decimals with dot in Precio USD", async () => {
    render(<EditProductModal open onOpenChange={vi.fn()} product={product} />);

    const priceInput = screen.getByLabelText("Precio USD");
    fireEvent.change(priceInput, { target: { value: "10000.81" } });
    expect(priceInput).toHaveValue("10,000.81");

    const reviewButton = screen.getByRole("button", { name: "Revisar cambios" });
    await waitFor(() => expect(reviewButton).toBeEnabled());
    fireEvent.click(reviewButton);

    const confirmation = await screen.findByLabelText("Confirmar cambios del producto");
    expect(confirmation).toHaveTextContent("$10,000.81");
  });
});
