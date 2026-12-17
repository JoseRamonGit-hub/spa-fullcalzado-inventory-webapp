import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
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
  useCan: (permission: string) => permission === "products.manage" && userRole === "admin",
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
      lastActivity: activity,
      lastSale: { ...activity, id: "sale-1", type: "exit", quantity: 1, created_at: new Date().toISOString() },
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

  it("shows the product identity, stock, active-rate price and latest sale", () => {
    render(<ProductDetailPage />);

    expect(screen.getByRole("heading", { name: "Historial de movimientos" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Deportivo clásico" })).toBeInTheDocument();
    const summary = screen.getByRole("region", { name: "Resumen del producto" });

    expect(within(summary).getByText("FC-101")).toBeInTheDocument();
    expect(within(summary).getByText("Activo")).toBeInTheDocument();
    expect(within(summary).getByText("8")).toBeInTheDocument();
    expect(within(summary).getByText("En existencia")).toBeInTheDocument();
    expect(within(summary).getByText("$25.00")).toBeInTheDocument();
    expect(within(summary).getByText("2.250,00 Bs.")).toBeInTheDocument();
    expect(within(summary).getByText("Hoy")).toBeInTheDocument();
    expect(screen.queryByText("Descripción")).not.toBeInTheDocument();
  });

  it("flags low and empty stock", () => {
    detail = { ...detail!, product: { ...product, stock: 0 } };
    render(<ProductDetailPage />);

    expect(screen.getByText("Agotado")).toBeInTheDocument();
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

  it("offers reactivation when the product is inactive", () => {
    detail = { ...detail!, product: { ...product, active: false } };
    render(<ProductDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Abrir acciones del producto FC-101" }));
    fireEvent.click(screen.getByRole("button", { name: "Reactivar producto" }));
    expect(screen.getByRole("dialog", { name: "Reactivar producto", hidden: true })).toBeInTheDocument();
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

  it("keeps the complete paginated movement table available on mobile", () => {
    history = [
      historyEvent,
      {
        ...historyEvent,
        id: "movement-2",
        type: "edit",
        quantity: 0,
        return_id: null,
        description_before: "Descripción anterior",
        price_usd_before: 20,
        price_usd: 25,
      },
    ];
    render(<ProductDetailPage />);

    for (const heading of ["Movimiento", "Fecha y hora", "Cantidad", "Stock", "Usuario"]) {
      expect(screen.getByRole("columnheader", { name: heading })).toBeInTheDocument();
    }
    expect(screen.getByTitle("Entrada por devolución")).toBeInTheDocument();
    expect(screen.getAllByText("María Pérez")).toHaveLength(2);
    expect(screen.getByText("Descripción")).toBeInTheDocument();
    expect(screen.getByText("$20.00 → $25.00")).toBeInTheDocument();
    expect(screen.queryByText("Pág. 1/1")).not.toBeInTheDocument();

    const dateHeader = screen.getByRole("columnheader", { name: "Fecha y hora" });
    expect(dateHeader).toHaveAttribute("aria-sort", "none");
    fireEvent.click(within(dateHeader).getByRole("button"));
    expect(dateHeader).toHaveAttribute("aria-sort", "ascending");
  });

  it("shows the reason recorded for a manual stock adjustment", () => {
    history = [
      {
        ...historyEvent,
        id: "movement-adjustment",
        type: "edit",
        quantity: -2,
        stock_before: 10,
        adjustment_reason: "Corrección por conteo físico",
      },
    ];

    render(<ProductDetailPage />);

    expect(screen.getByText("Existencias")).toBeInTheDocument();
    expect(screen.getByText("Corrección por conteo físico")).toBeInTheDocument();
  });

  it("paginates the history in the client without changing the product summary", () => {
    history = Array.from({ length: 21 }, (_, index) => ({
      ...historyEvent,
      id: `movement-${index + 1}`,
      user_fullname: `Usuario ${index + 1}`,
    }));
    render(<ProductDetailPage />);

    expect(screen.getByText("FC-101")).toBeInTheDocument();
    expect(screen.queryByText("Usuario 21")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));

    expect(screen.getByText("FC-101")).toBeInTheDocument();
    expect(screen.getByText("Usuario 21")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "Período del historial" }), { target: { value: "all" } });

    expect(screen.getByText("FC-101")).toBeInTheDocument();
    expect(screen.queryByText("Usuario 21")).not.toBeInTheDocument();
  });

  it("offers the four accessible history periods and requests the selected all-history range", () => {
    render(<ProductDetailPage />);

    const period = screen.getByRole("combobox", { name: "Período del historial" });
    expect(
      within(period)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Últimos 30 días", "Últimos 90 días", "Todo el historial", "Rango personalizado"]);

    fireEvent.change(period, { target: { value: "all" } });

    expect(useProductHistoryMock).toHaveBeenLastCalledWith("product-1", {
      startDate: undefined,
      endDate: undefined,
      showAll: true,
    });
  });

  it("shows the legitimate empty history state", () => {
    history = [];
    render(<ProductDetailPage />);

    expect(screen.getByText("No hay movimientos en el período seleccionado.")).toBeInTheDocument();
  });

  it("offers a retry when product history fails", () => {
    historyState = "error";
    history = undefined;
    render(<ProductDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Reintentar historial" }));
    expect(refetchHistory).toHaveBeenCalledOnce();
  });

  it("uses explicit empty values when the rate and activity do not exist", () => {
    detail = { product, lastActivity: null, lastSale: null, stagnantSince: null, stagnantDays: null };
    exchangeRate = null;
    history = [];
    render(<ProductDetailPage />);

    expect(screen.getByText("Tasa no disponible")).toBeInTheDocument();
    expect(screen.getByText("Sin ventas")).toBeInTheDocument();
    expect(screen.getByText("Sin movimientos registrados")).toBeInTheDocument();
    expect(screen.getByText("Sin movimientos de stock en el período.")).toBeInTheDocument();
  });

  it("offers retry when the product query fails", () => {
    queryState = "error";
    detail = null;
    render(<ProductDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Reintentar carga" }));
    expect(refetch).toHaveBeenCalledOnce();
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
