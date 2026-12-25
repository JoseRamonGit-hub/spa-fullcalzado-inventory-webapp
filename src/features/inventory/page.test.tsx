import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render as renderWithProviders, screen } from "@testing-library/react";
import { InventoryPage } from "./page";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuthStore } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import type { InventoryProduct, User } from "@/types";

const navigate = vi.fn();
let isMobile = false;
let inventoryStatus: "low_stock" | "stagnant" | undefined;
let inventoryFrom: string | undefined;
let inventoryTo: string | undefined;
let inventoryRows: InventoryProduct[];
let productsQueryError = false;
let productsQueryHasStaleData = false;
let productsQueryLoading = false;

function render(ui: React.ReactElement) {
  const result = renderWithProviders(<TooltipProvider>{ui}</TooltipProvider>);

  return {
    ...result,
    rerender: (nextUi: React.ReactElement) => result.rerender(<TooltipProvider>{nextUi}</TooltipProvider>),
  };
}

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
}));

vi.mock("@/routes/_app/inventory", () => ({
  Route: { useSearch: () => ({ from: inventoryFrom, to: inventoryTo, status: inventoryStatus }) },
}));

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => isMobile,
}));

vi.mock("./hooks/use-product-queries", () => ({
  useProducts: () => ({
    data: productsQueryLoading || (productsQueryError && !productsQueryHasStaleData) ? undefined : inventoryRows,
    isLoading: productsQueryLoading,
    isError: productsQueryError,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/features/exchange-rates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/exchange-rates")>()),
  useExchangeRate: () => ({ data: { rate: 90 }, isLoading: false }),
}));

vi.mock("@/features/business", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/business")>()),
  BusinessModuleTitle: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

vi.mock("@/components/ui/overflow-tooltip", () => ({
  OverflowTooltip: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));

vi.mock("@/components/ui/calendar", () => ({
  Calendar: () => null,
}));

vi.mock("./components/edit-product-modal", () => ({
  EditProductModal: ({ product }: { product: InventoryProduct }) => <div>Editando {product.code}</div>,
}));

vi.mock("./components/adjust-product-stock-modal", () => ({
  AdjustProductStockModal: ({ product }: { product: InventoryProduct }) => (
    <div>Ajustando existencias de {product.code}</div>
  ),
}));

const product: InventoryProduct = {
  id: "product-1",
  business_id: "business-1",
  code: "FC-101",
  description: "Deportivo clásico",
  price_usd: 25,
  stock: 8,
  active: true,
  created_at: "2026-08-01T12:00:00Z",
  updated_at: "2026-08-01T12:00:00Z",
  stagnantSince: "2026-07-02",
  stagnantDays: 40,
};

function setRole(role: User["role"]) {
  useAuthStore.setState({
    user: {
      id: "user-1",
      default_business_id: "business-1",
      email: "persona@example.com",
      fullname: "Persona",
      is_active: true,
      permissions: role === "admin" ? ["operations.use", "products.manage"] : ["operations.use"],
      businessIds: ["business-1"],
      role,
      created_at: null,
      updated_at: null,
    },
  });
}

describe("InventoryPage product navigation", () => {
  beforeEach(() => {
    navigate.mockClear();
    isMobile = false;
    inventoryStatus = undefined;
    inventoryFrom = undefined;
    inventoryTo = undefined;
    inventoryRows = [product];
    productsQueryError = false;
    productsQueryHasStaleData = false;
    productsQueryLoading = false;
    setRole("admin");
  });

  afterEach(() => {
    act(() => useAuthStore.getState().clearAuth());
  });

  it("permite consultar ambos criterios antes de filtrar en móvil", () => {
    isMobile = true;
    render(<InventoryPage />);
    fireEvent.click(screen.getByRole("button", { name: "Ver criterios de alertas" }));
    expect(screen.getByText(/activos con 0 a 3 unidades/)).toBeInTheDocument();
    expect(screen.getByText(/30 días completos/)).toBeInTheDocument();
  });

  it("recalcula el total y conserva la búsqueda al salir un estancado de otra página", () => {
    inventoryStatus = "stagnant";
    const others = Array.from({ length: 100 }, (_, index) => ({
      ...product,
      id: String(index),
      code: `OT-${index}`,
      description: "Bota",
    }));
    inventoryRows = [...others, product];
    const { rerender } = render(<InventoryPage />);
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar productos por código o descripción" }), {
      target: { value: product.code },
    });
    expect(screen.getByText("1 coincidencia de 101 productos por revisar")).toBeInTheDocument();
    expect(screen.getByText("40 días")).toBeInTheDocument();
    inventoryRows = others;
    rerender(<InventoryPage />);
    expect(screen.getByText("0 coincidencias de 100 productos por revisar")).toBeInTheDocument();
    expect(screen.queryByText(product.description)).not.toBeInTheDocument();
  });

  it("tolera espacios y diferencias de acentuación en la búsqueda", () => {
    inventoryStatus = "low_stock";
    render(<InventoryPage />);

    fireEvent.change(screen.getByRole("textbox", { name: "Buscar productos por código o descripción" }), {
      target: { value: "  clasico  " },
    });

    expect(screen.getByText("Deportivo clásico")).toBeInTheDocument();
    expect(screen.getByText("1 producto por revisar")).toBeInTheDocument();
  });

  it("conserva los datos disponibles si falla una actualización en segundo plano", () => {
    inventoryStatus = "low_stock";
    productsQueryError = true;
    productsQueryHasStaleData = true;
    render(<InventoryPage />);

    expect(screen.getByText("1 producto por revisar")).toBeInTheDocument();
    expect(screen.getByText("Deportivo clásico")).toBeInTheDocument();
    expect(screen.queryByText("No se pudo calcular el total por revisar")).not.toBeInTheDocument();
    expect(screen.queryByText("No pudimos cargar el inventario")).not.toBeInTheDocument();
  });

  it("elimina una fecha previa al activar una alerta y deshabilita el filtro de fecha", () => {
    inventoryFrom = "2026-08-01";
    inventoryTo = "2026-08-05";
    const { rerender } = render(<InventoryPage />);

    expect(screen.getByRole("button", { name: /Fecha de creación|ago/i })).toBeEnabled();

    fireEvent.change(screen.getByRole("combobox", { name: "Estado de inventario" }), {
      target: { value: "low_stock" },
    });

    const navigation = navigate.mock.calls.at(-1)?.[0] as {
      search: (previous: { from?: string; to?: string; status?: "low_stock" | "stagnant" }) => {
        from?: string;
        to?: string;
        status?: "low_stock" | "stagnant";
      };
    };

    expect(navigation.search({ from: inventoryFrom, to: inventoryTo })).toEqual({
      from: undefined,
      to: undefined,
      status: "low_stock",
    });

    inventoryStatus = "low_stock";
    rerender(<InventoryPage />);
    expect(screen.getByRole("button", { name: /no está disponible mientras revisas alertas/i })).toBeDisabled();
  });

  it("discards a catalog draft when switching stores", () => {
    useBusinessStore.setState({ activeBusinessId: "business-1" });
    render(<InventoryPage />);
    fireEvent.click(screen.getByRole("button", { name: "Editar datos del producto FC-101" }));
    expect(screen.getByText("Editando FC-101")).toBeInTheDocument();
    act(() => useBusinessStore.setState({ activeBusinessId: "business-2" }));
    expect(screen.queryByText("Editando FC-101")).not.toBeInTheDocument();
  });

  it("keeps desktop administrative actions independent from row navigation", () => {
    render(<InventoryPage />);

    fireEvent.click(screen.getByRole("button", { name: "Editar datos del producto FC-101" }));

    expect(screen.getByText("Editando FC-101")).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Ajustar existencias de FC-101" }));
    expect(screen.getByText("Ajustando existencias de FC-101")).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("keeps the mobile drawer for employees and only offers product detail", () => {
    isMobile = true;
    setRole("employee");
    render(<InventoryPage />);

    fireEvent.click(screen.getByRole("row", { name: "Abrir producto FC-101" }));

    expect(screen.getByRole("button", { name: "Ver detalle del producto" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Editar Producto/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ajustar existencias/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Desactivar Producto/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ver detalle del producto" }));
    expect(navigate).toHaveBeenCalledWith({ to: "/inventory/$productId", params: { productId: "product-1" } });
  });

  it("keeps permitted management actions in the mobile admin drawer", () => {
    isMobile = true;
    render(<InventoryPage />);

    fireEvent.click(screen.getByRole("row", { name: "Abrir producto FC-101" }));

    expect(screen.getByRole("button", { name: "Ver detalle del producto" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar datos del producto" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ajustar existencias" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desactivar producto" })).toBeInTheDocument();
  });
});
