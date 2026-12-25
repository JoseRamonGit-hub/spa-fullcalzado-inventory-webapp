import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { inventoryMovementsService } from "@/services/inventory-movements-service";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ProductDetailPage } from "./page";
import { useBusinessStore } from "@/features/business";
import type { InventoryMovement, Product, ProductDetail, ProductHistoryEvent } from "@/types";

const navigate = vi.fn();
const goBack = vi.fn();
const canGoBack = vi.fn();
const refetch = vi.fn();
const refetchHistory = vi.fn();
const useProductHistoryMock = vi.fn();
let detail: ProductDetail | null;
let exchangeRate: { rate: number } | null;
let queryState: "success" | "error";
let historyState: "success" | "pending" | "error";
let history: ProductHistoryEvent[] | undefined;
let userRole: "admin" | "employee";
let isMobile: boolean;

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: React.ComponentProps<"a"> & { to?: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => navigate,
  useRouter: () => ({ history: { back: goBack, canGoBack } }),
}));

vi.mock("@/routes/_app/inventory_.$productId", () => ({
  Route: { useParams: () => ({ productId: "product-1" }) },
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

vi.mock("./components/product-stock-chart", () => ({
  ProductStockChart: ({ points, isLoading }: { points: unknown[]; isLoading: boolean }) =>
    isLoading ? null : points.length < 2 ? <div>Sin movimientos de stock en el período.</div> : null,
}));

vi.mock("@/features/inventory", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/inventory")>()),
  useProductDetail: () => ({
    data: detail,
    isPending: false,
    isError: queryState === "error",
    refetch,
  }),
  EditProductModal: ({ open }: { open: boolean }) => (open ? <div role="dialog" aria-label="Editar producto" /> : null),
  AdjustProductStockModal: ({ open }: { open: boolean }) =>
    open ? <div role="dialog" aria-label="Ajustar existencias" /> : null,
  ToggleStatusModal: ({ open, product }: { open: boolean; product: Product }) =>
    open ? <div role="dialog" aria-label={product.active ? "Desactivar producto" : "Reactivar producto"} /> : null,
}));

vi.mock("@/features/exchange-rates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/exchange-rates")>()),
  useExchangeRate: () => ({ data: exchangeRate, isPending: false, isError: false, refetch: vi.fn() }),
}));

vi.mock("@/features/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth")>()),
  useCan: (permission: string) =>
    permission === "operations.use" || (permission === "products.manage" && userRole === "admin"),
}));

vi.mock("@/features/product-detail/hooks/use-product-history", () => ({
  useProductHistory: (...args: unknown[]) => {
    useProductHistoryMock(...args);
    return {
      data: history,
      isPending: historyState === "pending",
      isError: historyState === "error",
      refetch: refetchHistory,
    };
  },
}));

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => isMobile }));

const product: Product = {
  id: "product-1",
  business_id: "business-1",
  code: "FC-101",
  description: "Deportivo clásico",
  price_usd: 25,
  stock: 8,
  active: true,
  created_at: "2026-08-01T12:00:00Z",
  updated_at: "2026-08-01T12:00:00Z",
};

const activity = {
  id: "movement-1",
  business_id: "business-1",
  product_id: "product-1",
  user_id: "user-1",
  type: "deactivation",
  quantity: 0,
  created_at: "2026-08-08T14:30:00Z",
} as InventoryMovement;

const historyEvent = {
  ...activity,
  type: "return",
  quantity: 2,
  stock_before: 6,
  return_id: "return-1",
  user_fullname: "María Pérez",
} as ProductHistoryEvent;

describe("ProductDetailPage", () => {
  beforeEach(() => {
    navigate.mockClear();
    goBack.mockClear();
    canGoBack.mockReset();
    canGoBack.mockReturnValue(true);
    refetch.mockClear();
    detail = {
      product,
      hasCommercialExit: true,
      lastSaleAt: "2026-06-28T19:25:00Z",
      isStagnant: true,
      isLowStock: false,
      stagnantSince: "2026-06-29",
      stagnantDays: 40,
    };
    exchangeRate = { rate: 90 };
    queryState = "success";
    historyState = "success";
    history = [historyEvent];
    userRole = "admin";
    isMobile = true;
    refetchHistory.mockClear();
    useProductHistoryMock.mockClear();
    useBusinessStore.setState({ activeBusinessId: "business-1" });
  });

  afterEach(() => {
    act(() => useBusinessStore.getState().clear());
  });

  it("muestra el plazo comercial y ambas alertas hasta agotar el producto", () => {
    detail = { ...detail!, product: { ...product, stock: 2 }, isLowStock: true };
    const { rerender } = render(<ProductDetailPage />);
    expect(screen.getByText("Stock bajo")).toBeInTheDocument();
    expect(screen.getByText("Estancado")).toBeInTheDocument();
    expect(screen.getByText("40 días")).toBeInTheDocument();
    expect(screen.getByText(/Última venta.*03:25/)).toBeInTheDocument();
    expect(screen.getByText(/Última salida/)).toBeInTheDocument();

    detail = { ...detail, product: { ...product, stock: 0 }, isStagnant: false };
    rerender(<ProductDetailPage />);
    expect(screen.getByText("Agotado")).toBeInTheDocument();
    expect(screen.getByText("Stock bajo")).toBeInTheDocument();
    expect(screen.queryByText("Estancado")).not.toBeInTheDocument();
  });

  it("explica el estancamiento de un inactivo sin ventas ni cambios", () => {
    detail = {
      ...detail!,
      product: { ...product, active: false, stock: 1 },
      lastSaleAt: null,
      hasCommercialExit: false,
    };
    render(<ProductDetailPage />);
    expect(screen.getByText("Estancado")).toBeInTheDocument();
    expect(screen.getByText(/Primera existencia/)).toBeInTheDocument();
    expect(screen.queryByText("Stock bajo")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver criterios de alertas" }));
    expect(screen.getByText(/30 días completos/)).toBeInTheDocument();
  });

  it("offers product maintenance actions directly to administrators on desktop", () => {
    isMobile = false;
    render(<ProductDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Editar datos del producto FC-101" }));
    expect(screen.getByRole("dialog", { name: "Editar producto" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ajustar existencias de FC-101" }));
    expect(screen.getByRole("dialog", { name: "Ajustar existencias" })).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("button", { name: "Más acciones del producto FC-101" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Desactivar producto FC-101" }));
    expect(screen.getByRole("dialog", { name: "Desactivar producto" })).toBeInTheDocument();
  });

  it("offers product maintenance actions through a drawer on mobile", () => {
    render(<ProductDetailPage />);

    expect(screen.queryByRole("button", { name: "Editar datos del producto FC-101" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Abrir acciones del producto FC-101" }));
    fireEvent.click(screen.getByRole("button", { name: "Editar datos del producto" }));

    expect(screen.getByRole("dialog", { name: "Editar producto", hidden: true })).toBeInTheDocument();
  });

  it("keeps product maintenance actions hidden from employees", () => {
    userRole = "employee";
    render(<ProductDetailPage />);

    expect(screen.queryByRole("button", { name: "Editar datos del producto FC-101" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ajustar existencias de FC-101" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Más acciones del producto FC-101" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Abrir acciones del producto FC-101" })).not.toBeInTheDocument();
  });

  it("regresa a la pantalla anterior desde la que se abrió el detalle", () => {
    render(<ProductDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Volver a la pantalla anterior" }));

    expect(goBack).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalledWith({ to: "/inventory" });
  });

  it("usa Inventario como respaldo cuando no existe una pantalla anterior", () => {
    canGoBack.mockReturnValue(false);
    render(<ProductDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Volver a la pantalla anterior" }));

    expect(goBack).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith({ to: "/inventory" });
  });

  it("abre la Entrada completa desde una recepción del historial sin requerir permiso de edición", async () => {
    userRole = "employee";
    history = [historyEvent, { ...historyEvent, id: "entry-line", type: "entry", return_id: null }];
    vi.spyOn(inventoryMovementsService, "getEntry").mockImplementation(async (businessId, movementId) => {
      if (businessId !== "business-1" || movementId !== "entry-line") throw new Error("Recepción desconocida");
      return {
        business_id: businessId,
        entry_id: "entry-1",
        created_at: "2026-08-08T14:30:00Z",
        author_name: "María Pérez",
        lines: [
          {
            movement_id: movementId,
            product_id: "product-1",
            code: "FC-001",
            description: "Bota",
            quantity: 2,
            price_usd: 25,
          },
          {
            movement_id: "other-line",
            product_id: "product-2",
            code: "S1",
            description: "Sandalia",
            quantity: 1,
            price_usd: 12,
          },
        ],
      };
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ProductDetailPage />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Ver entrada/ }));
    expect(await screen.findByText(/Entrada entry-1/)).toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("FC-001");
    expect(dialog).toHaveTextContent("Sandalia");
  });

  it("explica un ajuste con sus saldos, diferencia, motivo y responsable en el Historial", () => {
    history = [
      {
        ...historyEvent,
        type: "edit",
        quantity: -2,
        stock_before: 10,
        return_id: null,
        adjustment_reason: "Conteo físico de cierre",
      },
    ];
    render(<ProductDetailPage />);

    const row = screen.getByRole("row", { name: /María Pérez/ });
    expect(row).toHaveTextContent("−2");
    expect(row).toHaveTextContent("10→8");
    expect(row).toHaveTextContent("Conteo físico de cierre");
  });

  it("shows the recorded catalog change even after a later rename", () => {
    history = [
      {
        ...historyEvent,
        type: "edit",
        quantity: 0,
        return_id: null,
        code_before: "FC-001",
        code_after: "FC-002",
        description_before: "Original",
        description_after: "Primera revisión",
      },
    ];
    render(<ProductDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Ver detalle del ajuste" }));
    const detail = screen.getByLabelText("Detalle del ajuste");
    expect(detail).toHaveTextContent("FC-001 → FC-002");
    expect(detail).toHaveTextContent("Original → Primera revisión");
    expect(detail).not.toHaveTextContent("FC-101");
  });

  it("paginates the history in the client without changing the product summary", () => {
    history = Array.from({ length: 101 }, (_, index) => ({
      ...historyEvent,
      id: `movement-${index + 1}`,
      user_fullname: `Usuario ${index + 1}`,
    }));
    render(<ProductDetailPage />);

    expect(screen.getByText("FC-101")).toBeInTheDocument();
    const firstPageSize = screen.getAllByText(/^Usuario \d+$/).length;
    const nextUser = `Usuario ${firstPageSize + 1}`;
    expect(screen.queryByText(nextUser)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));

    expect(screen.getByText("FC-101")).toBeInTheDocument();
    expect(screen.getByText(nextUser)).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "Período del historial" }), { target: { value: "all" } });

    expect(screen.getByText("FC-101")).toBeInTheDocument();
    expect(screen.queryByText(nextUser)).not.toBeInTheDocument();
  });

  it("distinguishes an empty period from a product with no history", () => {
    history = [];
    render(<ProductDetailPage />);

    expect(screen.getByText("No hay movimientos en el período seleccionado.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver todo el historial" }));

    expect(screen.getByRole("combobox", { name: "Período del historial" })).toHaveValue("all");
    expect(screen.getByText("Este producto aún no tiene movimientos registrados.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver todo el historial" })).not.toBeInTheDocument();
  });

  it("leaves the product when the active business changes", () => {
    render(<ProductDetailPage />);

    act(() => useBusinessStore.setState({ activeBusinessId: "business-2" }));

    expect(navigate).toHaveBeenCalledWith({ to: "/", replace: true });
  });

  it("shows Cashea badges and replacement context in product movement history", () => {
    history = [
      {
        ...historyEvent,
        id: "movement-cashea-sale",
        type: "exit",
        quantity: 1,
        stock_before: 10,
        return_id: null,
        sale_id: "sale-cashea-1",
        is_replacement_exit: false,
        cashea_order_id: "order-1",
        cashea_order_number: "6400801",
        cashea_order_status: "pending",
        cashea_order_void_reason: null,
      },
      {
        ...historyEvent,
        id: "movement-cashea-return",
        type: "return",
        quantity: 1,
        stock_before: 9,
        return_id: "return-cashea-1",
        sale_id: null,
        is_replacement_exit: false,
        cashea_order_id: "order-1",
        cashea_order_number: "6400801",
        cashea_order_status: "voided",
        cashea_order_void_reason: "customer_return",
      },
      {
        ...historyEvent,
        id: "movement-cashea-replacement",
        type: "exit",
        quantity: 1,
        stock_before: 10,
        return_id: null,
        sale_id: "sale-cashea-2",
        is_replacement_exit: true,
        cashea_order_id: "order-2",
        cashea_order_number: "6400802",
        cashea_order_status: "pending",
        cashea_order_void_reason: null,
      },
    ];

    render(<ProductDetailPage />);

    expect(screen.getByRole("link", { name: "Ver orden Cashea 6400801" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver orden Cashea 6400801 (Anulada por devolución)" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver orden Cashea 6400802" })).toBeInTheDocument();
    expect(screen.getByTitle("Salida por cambio")).toBeInTheDocument();
    expect(screen.getByText("Cambio")).toBeInTheDocument();
  });

  it("redirects without rendering data when the scoped product does not exist", () => {
    detail = null;
    render(<ProductDetailPage />);

    expect(screen.queryByText("FC-101")).not.toBeInTheDocument();
    expect(navigate).toHaveBeenCalledWith({ to: "/", replace: true });
  });
});
