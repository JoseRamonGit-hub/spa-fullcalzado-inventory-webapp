import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useBusinessStore } from "@/features/business";
import { productsService } from "@/services/products-service";
import type { EntryProduct } from "@/types";
import { UnifiedEntryForm } from "./unified-entry-form";

it("conserva la selección y agrega el producto del negocio activo cuando llega tarde el catálogo anterior", async () => {
  const product = { id: "b-1", code: "NK-39", description: "Bota", price_usd: 48, stock: 0, active: true };
  let resolvePrevious!: (products: EntryProduct[]) => void;
  const previous = new Promise<EntryProduct[]>((resolve) => {
    resolvePrevious = resolve;
  });
  vi.spyOn(productsService, "getEntryProducts").mockImplementation(async (businessId) =>
    businessId === "a" ? previous : [product],
  );
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const addItem = vi.fn();
  useBusinessStore.setState({ activeBusinessId: "a" });
  render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <UnifiedEntryForm canEditCatalog={false} pendingBatchItems={[]} onAddPendingBatchItem={addItem} />
      </TooltipProvider>
    </QueryClientProvider>,
  );

  act(() => useBusinessStore.setState({ activeBusinessId: "b" }));
  fireEvent.change(screen.getByPlaceholderText("Buscar por código o descripción…"), { target: { value: "nk-39" } });
  fireEvent.click(await screen.findByText("Bota"));
  expect(screen.getByDisplayValue("Bota")).toBeDisabled();
  expect(queryClient.isFetching()).toBe(1);

  resolvePrevious([{ ...product, id: "a-1", description: "Sandalia", stock: 7 }]);
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  expect(screen.getByText("Bota")).toBeInTheDocument();
  fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: "Agregar item al lote" }));
  await waitFor(() =>
    expect(addItem).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "existing", productId: "b-1", currentStock: 0, addedQuantity: 2 }),
    ),
  );
});
