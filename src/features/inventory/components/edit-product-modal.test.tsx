import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useBusinessStore } from "@/features/business";
import { productsService } from "@/services/products-service";
import { ServiceError } from "@/lib/errors";
import { EditProductModal } from "./edit-product-modal";
import type { Product } from "@/types";

vi.mock("sonner", () => vi.importActual("sonner"));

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

function renderEditor() {
  const close = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <Toaster />
        <EditProductModal open onOpenChange={close} product={product} />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  return close;
}

describe("EditProductModal", () => {
  beforeEach(() => useBusinessStore.setState({ activeBusinessId: product.business_id }));

  it("keeps the draft editable when another product claims the code and saves the correction", async () => {
    const save = vi
      .spyOn(productsService, "updateCatalog")
      .mockRejectedValueOnce(new ServiceError("El código ya existe en este negocio.", "23505"))
      .mockResolvedValueOnce(undefined);
    const close = renderEditor();
    const code = screen.getByLabelText("Código");
    fireEvent.change(code, { target: { value: "FC-202" } });
    fireEvent.change(screen.getByLabelText("Descripción"), { target: { value: "Bota" } });
    fireEvent.change(screen.getByLabelText("Precio USD"), { target: { value: "32.50" } });

    async function confirm() {
      const review = screen.getByRole("button", { name: "Revisar cambios" });
      await waitFor(() => expect(review).toBeEnabled());
      fireEvent.click(review);
      fireEvent.click(await screen.findByRole("button", { name: "Guardar cambios" }));
    }

    await confirm();
    expect(await screen.findByText("El código ya existe en este negocio.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(close).not.toHaveBeenCalled();
    expect(code).toHaveValue("FC-202");
    expect(code).toBeInvalid();
    fireEvent.change(code, { target: { value: "FC-303" } });
    await confirm();
    await waitFor(() => expect(close).toHaveBeenCalledWith(false));
    expect(save.mock.lastCall?.[0]).toEqual({
      p_business_id: product.business_id,
      p_product_id: product.id,
      p_code: "FC-303",
      p_description: "Bota",
      p_price_usd: 32.5,
    });
  });

  it("formats thousands with comma and decimals with dot in Precio USD", async () => {
    renderEditor();

    const priceInput = screen.getByLabelText("Precio USD");
    fireEvent.change(priceInput, { target: { value: "10000.81" } });
    expect(priceInput).toHaveValue("10,000.81");

    const reviewButton = screen.getByRole("button", { name: "Revisar cambios" });
    await waitFor(() => expect(reviewButton).toBeEnabled());
    fireEvent.click(reviewButton);

    const confirmation = await screen.findByRole("alertdialog");
    expect(confirmation).toHaveTextContent("$10,000.81");
  });
});
