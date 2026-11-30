import { useState, type ComponentProps, type ReactNode } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardServiceError } from "@/services/dashboardService";
import { useDashboardSalesPeriod, useDashboardTopProducts } from "../hooks/useDashboardMetrics";
import type { DashboardSalesPeriodSelection } from "../sales-period";
import { SalesPeriodSection } from "./sales-period-section";

const navigate = vi.fn();
const viewport = vi.hoisted(() => ({ isMobile: false }));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => viewport.isMobile }));
vi.mock("@/components/ui/overflow-tooltip", () => ({
  OverflowTooltip: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipContent: () => null,
}));
vi.mock("@/components/ui/drawer", () => ({
  Drawer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DrawerTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  DrawerContent: ({ children }: { children: ReactNode }) => <section data-testid="selector-movil">{children}</section>,
  DrawerHeader: ({ children }: { children: ReactNode }) => <header>{children}</header>,
  DrawerTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
  DrawerDescription: ({ children, ...props }: ComponentProps<"p">) => <p {...props}>{children}</p>,
  DrawerFooter: ({ children }: { children: ReactNode }) => <footer>{children}</footer>,
  DrawerClose: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("../hooks/useDashboardMetrics", () => ({
  useDashboardSalesPeriod: vi.fn(),
  useDashboardTopProducts: vi.fn(),
}));
vi.mock("@/components/ui/calendar", () => ({
  Calendar: ({
    onSelect,
    disabled,
    numberOfMonths,
    captionLayout,
    autoFocus,
    showOutsideDays,
  }: {
    onSelect: (range: unknown) => void;
    disabled?: { after?: Date };
    numberOfMonths?: number;
    captionLayout?: string;
    autoFocus?: boolean;
    showOutsideDays?: boolean;
  }) => (
    <div
      data-testid="calendario-personalizado"
      data-future-disabled={disabled?.after instanceof Date}
      data-number-of-months={numberOfMonths}
      data-caption-layout={captionLayout}
      data-auto-focus={autoFocus}
      data-show-outside-days={showOutsideDays}
    >
      <button type="button" onClick={() => onSelect({ from: new Date(2024, 2, 20) })}>
        Elegir fecha de inicio
      </button>
      <button type="button" onClick={() => onSelect({ from: new Date(2024, 2, 20), to: new Date(2024, 2, 27) })}>
        Elegir rango de prueba
      </button>
    </div>
  ),
}));

const emptyCustomPeriod = {
  preset: "custom" as const,
  currentStart: "2024-03-20",
  currentEnd: "2024-03-27",
  comparisonStart: "2024-03-12",
  comparisonEnd: "2024-03-19",
  totalUsd: 0,
  previousTotalUsd: 0,
  operations: 0,
  previousOperations: 0,
  averageTicketUsd: 0,
  previousAverageTicketUsd: 0,
  buckets: [
    {
      index: 0,
      label: "20/03/24–26/03/24",
      startDate: "2024-03-20",
      endDate: "2024-03-26",
      isAvailable: true,
      totalUsd: 0,
      comparisonStartDate: "2024-03-12",
      comparisonEndDate: "2024-03-18",
      comparisonTotalUsd: 0,
    },
  ],
};

const activeCustomPeriod = {
  ...emptyCustomPeriod,
  totalUsd: 75,
  previousTotalUsd: 50,
  operations: 2,
  previousOperations: 1,
  averageTicketUsd: 37.5,
  previousAverageTicketUsd: 50,
  buckets: [
    {
      index: 0,
      label: "20/03/24–26/03/24",
      startDate: "2024-03-20",
      endDate: "2024-03-26",
      isAvailable: true,
      totalUsd: 75,
      comparisonStartDate: "2024-03-12",
      comparisonEndDate: "2024-03-18",
      comparisonTotalUsd: 50,
    },
    {
      index: 1,
      label: "27/03/24",
      startDate: "2024-03-27",
      endDate: "2024-03-27",
      isAvailable: false,
      totalUsd: 0,
      comparisonStartDate: "2024-03-19",
      comparisonEndDate: "2024-03-19",
      comparisonTotalUsd: 0,
    },
  ],
};

const monthlyCustomPeriod = {
  ...activeCustomPeriod,
  currentStart: "2026-05-01",
  currentEnd: "2026-07-31",
  comparisonStart: "2026-01-29",
  comparisonEnd: "2026-04-30",
  totalUsd: 7_203.9,
  previousTotalUsd: 7_263.3,
  buckets: [
    {
      index: 2,
      label: "07/2026",
      startDate: "2026-07-01",
      endDate: "2026-07-31",
      isAvailable: true,
      totalUsd: 7_203.9,
      comparisonStartDate: "2026-04-19",
      comparisonEndDate: "2026-05-19",
      comparisonTotalUsd: 7_263.3,
    },
  ],
};

function StatefulSalesPeriodSection() {
  const [selection, setSelection] = useState<DashboardSalesPeriodSelection>({ preset: "week" });

  return <SalesPeriodSection selection={selection} onSelectionChange={setSelection} />;
}

describe("Ventas por período", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    viewport.isMobile = false;
    vi.mocked(useDashboardTopProducts).mockReturnValue({
      data: [],
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);
  });

  it("mantiene el filtro y los resultados aplicados mientras se construye un rango personalizado", () => {
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: activeCustomPeriod,
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);

    render(<StatefulSalesPeriodSection />);

    fireEvent.click(screen.getByRole("radio", { name: "Personalizado" }));

    expect(useDashboardSalesPeriod).toHaveBeenLastCalledWith({ preset: "week" });
    expect(screen.getByRole("radio", { name: "Personalizado" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Seleccionar fechas" })).toBeInTheDocument();
    expect(screen.queryByText("Período personalizado")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Seleccionar fechas" }));

    expect(screen.getByText("Período personalizado")).toBeInTheDocument();
    expect(screen.getByText("Facturado en el período")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Productos más vendidos" })).toBeInTheDocument();
    expect(screen.queryByText("Elige un rango personalizado para consultar las ventas.")).not.toBeInTheDocument();
  });

  it("descarta el borrador y conserva el filtro aplicado al cancelar", () => {
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: activeCustomPeriod,
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);

    render(<StatefulSalesPeriodSection />);

    fireEvent.click(screen.getByRole("radio", { name: "Personalizado" }));
    fireEvent.click(screen.getByRole("button", { name: "Seleccionar fechas" }));
    fireEvent.click(
      within(screen.getByTestId("calendario-personalizado")).getByRole("button", { name: "Elegir fecha de inicio" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(useDashboardSalesPeriod).toHaveBeenLastCalledWith({ preset: "week" });
    expect(screen.getByRole("radio", { name: "Personalizado" })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByText("Período personalizado")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Seleccionar fechas" })).toBeInTheDocument();
    expect(screen.getByText("Facturado en el período")).toBeInTheDocument();
  });

  it("permite reabrir, editar y limpiar un rango aplicado", () => {
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: activeCustomPeriod,
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);

    render(
      <SalesPeriodSection
        selection={{ preset: "custom", customStartDate: "2024-03-20", customEndDate: "2024-03-27" }}
        onSelectionChange={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /20 mar\. 2024.*27 mar\. 2024/i }));

    expect(screen.queryByText("Revisa el período antes de aplicarlo.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar fecha de inicio: 20 mar. 2024" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Editar fecha de fin: 27 mar. 2024" }));

    expect(screen.queryByText("Ahora elige la fecha de fin.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aplicar rango" })).toBeDisabled();
    expect(screen.getAllByText("Por elegir")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Limpiar fechas" }));

    expect(screen.queryByText("Elige la fecha de inicio.")).not.toBeInTheDocument();
    expect(screen.getAllByText("Por elegir")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Limpiar fechas" })).not.toBeInTheDocument();
  });

  it("valida y aplica el rango antes de consultar", () => {
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({ isPending: true, isFetching: true } as never);
    render(<StatefulSalesPeriodSection />);

    fireEvent.click(screen.getByRole("radio", { name: "Personalizado" }));
    fireEvent.click(screen.getByRole("button", { name: "Seleccionar fechas" }));

    const applyButton = screen.getByRole("button", { name: "Aplicar rango" });
    expect(applyButton).toBeDisabled();
    expect(screen.queryByText("Elige la fecha de inicio.")).not.toBeInTheDocument();
    expect(screen.getAllByText("Por elegir")).toHaveLength(2);
    expect(screen.getByTestId("calendario-personalizado")).toHaveAttribute("data-future-disabled", "true");
    expect(screen.getByTestId("calendario-personalizado")).toHaveAttribute("data-number-of-months", "2");
    expect(screen.getByTestId("calendario-personalizado")).toHaveAttribute("data-caption-layout", "dropdown");
    expect(screen.getByTestId("calendario-personalizado")).not.toHaveAttribute("data-auto-focus");
    expect(screen.getByTestId("calendario-personalizado")).toHaveAttribute("data-show-outside-days", "false");

    fireEvent.click(
      within(screen.getByTestId("calendario-personalizado")).getByRole("button", { name: "Elegir fecha de inicio" }),
    );
    expect(screen.queryByText("Ahora elige la fecha de fin.")).not.toBeInTheDocument();
    expect(screen.getByText("20 mar. 2024")).toBeInTheDocument();
    expect(screen.queryByText("Falta la fecha de fin.")).not.toBeInTheDocument();
    expect(screen.queryByText("Selecciona una fecha de inicio y una fecha de fin.")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Elegir rango de prueba" }));
    expect(applyButton).toBeEnabled();
    expect(screen.queryByText("Revisa el período antes de aplicarlo.")).not.toBeInTheDocument();
    expect(screen.getByText("8 días seleccionados")).toBeInTheDocument();
    expect(screen.getByText("Compararemos con 12 mar. 2024 – 19 mar. 2024.")).toBeInTheDocument();
    fireEvent.click(applyButton);

    expect(useDashboardSalesPeriod).toHaveBeenLastCalledWith({
      preset: "custom",
      startDate: "2024-03-20",
      endDate: "2024-03-27",
    });
  });

  it("usa fechas nativas en el selector móvil", () => {
    viewport.isMobile = true;
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({ isPending: true, isFetching: true } as never);

    render(<StatefulSalesPeriodSection />);

    fireEvent.click(screen.getByRole("radio", { name: "Personalizado" }));
    fireEvent.click(screen.getByRole("button", { name: "Seleccionar fechas" }));

    expect(screen.getByTestId("selector-movil")).toBeInTheDocument();
    expect(screen.getByLabelText("Inicio")).toHaveAttribute("type", "date");
    expect(screen.getByLabelText("Fin")).toHaveAttribute("type", "date");
  });

  it("muestra el rango vacío sin repetir intervalos que no aportan información", () => {
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: emptyCustomPeriod,
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);

    render(
      <SalesPeriodSection
        selection={{ preset: "custom", customStartDate: "2024-03-20", customEndDate: "2024-03-27" }}
        onSelectionChange={vi.fn()}
      />,
    );

    expect(screen.getAllByText("No hubo ventas en ninguno de los dos períodos")).toHaveLength(1);
    expect(screen.queryByRole("region", { name: "Ventas brutas por intervalo" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/20\/03\/24–26\/03\/24: actual/)).not.toBeInTheDocument();
  });

  it("integra tendencia, intervalo e importe en una sola visualización accesible", () => {
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: activeCustomPeriod,
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);

    render(
      <SalesPeriodSection
        selection={{ preset: "custom", customStartDate: "2024-03-20", customEndDate: "2024-03-27" }}
        onSelectionChange={vi.fn()}
      />,
    );

    expect(screen.getByRole("region", { name: "Ventas brutas por intervalo" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Ventas brutas por intervalo" })).toHaveAttribute("tabindex", "0");
    expect(
      screen.getByLabelText("20/03/24–26/03/24: actual $75.00, anterior $50.00, diferencia +$25.00"),
    ).toHaveAttribute("tabindex", "0");
    expect(screen.getByLabelText("27/03/24: aún no disponible porque es una fecha futura")).toHaveAttribute(
      "tabindex",
      "0",
    );
    expect(screen.getAllByText("20/03/24–26/03/24")).toHaveLength(1);
    expect(screen.getAllByText("$75.00")).toHaveLength(2);
    const bars = document.querySelectorAll('[data-slot="sales-interval-bar"]');
    expect(bars).toHaveLength(2);
    expect(bars[0]).toHaveClass("dashboard-chart-bar");
    expect(bars[0]).toHaveStyle({ animationDelay: "0ms" });
    expect(bars[1]).toHaveAttribute("data-series-kind", "current");
  });

  it("muestra una sola serie cuando un rango personalizado se agrupa por meses", () => {
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: monthlyCustomPeriod,
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);

    render(
      <SalesPeriodSection
        selection={{ preset: "custom", customStartDate: "2026-05-01", customEndDate: "2026-07-31" }}
        onSelectionChange={vi.fn()}
      />,
    );

    expect(screen.queryByLabelText("Leyenda")).not.toBeInTheDocument();
    expect(document.querySelectorAll('[data-series-kind="previous"]')).toHaveLength(0);
    expect(screen.getByLabelText("07/2026: ventas $7,203.90 del 01 jul. 2026 al 31 jul. 2026")).toBeInTheDocument();

    const currentBar = document.querySelector('[data-series-kind="current"]');
    expect(currentBar).toHaveClass("w-[52%]");
    expect(currentBar).toHaveStyle({ height: "100%", animationDelay: "0ms" });
  });

  it("evita repetir el valor actual cuando no existen ventas anteriores", () => {
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: {
        ...activeCustomPeriod,
        previousTotalUsd: 0,
        previousOperations: 0,
        previousAverageTicketUsd: 0,
        buckets: activeCustomPeriod.buckets.map((bucket) => ({ ...bucket, comparisonTotalUsd: 0 })),
      },
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);

    render(
      <SalesPeriodSection
        selection={{ preset: "custom", customStartDate: "2024-03-20", customEndDate: "2024-03-27" }}
        onSelectionChange={vi.fn()}
      />,
    );

    expect(screen.getByText("Sin base comparable")).toBeInTheDocument();
    expect(screen.getAllByText("Período anterior: $0.00")).toHaveLength(2);
    expect(screen.getByText("Período anterior: 0")).toBeInTheDocument();
    expect(screen.queryByText("+$75.00 · Período anterior: $0.00")).not.toBeInTheDocument();
    expect(screen.queryByText("+2 · Período anterior: 0")).not.toBeInTheDocument();
    expect(
      screen.getByLabelText("20/03/24–26/03/24: actual $75.00, anterior $0.00, sin base comparable"),
    ).toBeInTheDocument();
  });

  it("reinicia una secuencia breve al cambiar la serie y limita el escalonado", () => {
    const weekPeriod = {
      ...activeCustomPeriod,
      preset: "week" as const,
      currentStart: "2024-03-25",
      currentEnd: "2024-03-31",
      buckets: [
        { ...activeCustomPeriod.buckets[0], index: 0, label: "25/03/24", totalUsd: 25 },
        { ...activeCustomPeriod.buckets[0], index: 1, label: "26/03/24", totalUsd: 50 },
        { ...activeCustomPeriod.buckets[0], index: 2, label: "27/03/24", totalUsd: 75 },
      ],
    };
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: weekPeriod,
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);

    const { rerender } = render(<SalesPeriodSection selection={{ preset: "week" }} onSelectionChange={vi.fn()} />);

    const initialSeries = document.querySelector('[data-series="week-2024-03-25-2024-03-31"]');
    const initialBars = document.querySelectorAll('[data-series-kind="previous"]');
    expect(initialBars[0]).toHaveStyle({ animationDelay: "0ms" });
    expect(initialBars[1]).toHaveStyle({ animationDelay: "90ms" });
    expect(initialBars[2]).toHaveStyle({ animationDelay: "180ms" });

    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: { ...weekPeriod, currentStart: "2024-04-01", currentEnd: "2024-04-07" },
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);
    rerender(<SalesPeriodSection selection={{ preset: "week" }} onSelectionChange={vi.fn()} />);

    expect(document.querySelector('[data-series="week-2024-04-01-2024-04-07"]')).not.toBe(initialSeries);
  });

  it("mantiene visible la advertencia anual durante la carga", () => {
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({ isPending: true, isFetching: true } as never);

    render(
      <SalesPeriodSection
        selection={{ preset: "custom", customStartDate: "2024-02-29", customEndDate: "2025-03-01" }}
        onSelectionChange={vi.fn()}
      />,
    );

    expect(screen.getByText("Rango extenso")).toBeInTheDocument();
    expect(screen.getByLabelText("Cargando ventas por período")).toBeInTheDocument();
  });

  it("conserva los estados breves de carga y error recuperable", () => {
    const refetch = vi.fn();
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({ isPending: true, isFetching: true } as never);
    const { rerender } = render(<SalesPeriodSection selection={{ preset: "week" }} onSelectionChange={vi.fn()} />);
    expect(screen.getByLabelText("Cargando ventas por período")).toBeInTheDocument();

    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      isPending: false,
      isError: true,
      isFetching: false,
      error: new DashboardServiceError("respuesta incompleta", "invalid-response"),
      refetch,
    } as never);
    rerender(<SalesPeriodSection selection={{ preset: "week" }} onSelectionChange={vi.fn()} />);
    expect(screen.getByText("No pudimos validar las ventas del período")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalledOnce();

    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      isPending: false,
      isError: true,
      isFetching: true,
      error: new DashboardServiceError("respuesta incompleta", "invalid-response"),
      refetch,
    } as never);
    rerender(<SalesPeriodSection selection={{ preset: "week" }} onSelectionChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Reintentando…" })).toBeDisabled();
  });

  it("conserva datos anteriores cuando falla una actualización", () => {
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: activeCustomPeriod,
      isPending: false,
      isError: true,
      isFetching: false,
      error: new DashboardServiceError("Failed to fetch", "network"),
      refetch: vi.fn(),
    } as never);

    render(
      <SalesPeriodSection
        selection={{ preset: "custom", customStartDate: "2024-03-20", customEndDate: "2024-03-27" }}
        onSelectionChange={vi.fn()}
      />,
    );

    expect(screen.getByText("No se pudieron actualizar las ventas del período")).toBeInTheDocument();
    expect(
      screen.getByText("Los datos anteriores siguen visibles. Reintenta para obtener la información más reciente."),
    ).toBeInTheDocument();
    expect(screen.getAllByText("$75.00")).toHaveLength(2);
  });

  it("permite que importes extremos crezcan sin desbordar su métrica", () => {
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: { ...activeCustomPeriod, totalUsd: 9_999_999_999.99 },
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);

    render(
      <SalesPeriodSection
        selection={{ preset: "custom", customStartDate: "2024-03-20", customEndDate: "2024-03-27" }}
        onSelectionChange={vi.fn()}
      />,
    );

    expect(screen.getByTitle("$9,999,999,999.99")).toHaveClass("[overflow-wrap:anywhere]");
  });

  it("comparte el período con el Top, cambia el ranking y abre el detalle", () => {
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: emptyCustomPeriod,
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);
    vi.mocked(useDashboardTopProducts).mockReturnValue({
      data: [
        {
          rank: 1,
          productId: "product-1",
          code: "TOP-01",
          description: "Zapato de prueba",
          units: 3,
          grossUsd: 75,
          participationPercentage: 60,
        },
      ],
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);
    const request = { preset: "custom", startDate: "2024-03-20", endDate: "2024-03-27" } as const;

    render(
      <SalesPeriodSection
        selection={{ preset: "custom", customStartDate: request.startDate, customEndDate: request.endDate }}
        onSelectionChange={vi.fn()}
      />,
    );

    expect(useDashboardTopProducts).toHaveBeenLastCalledWith(request, "units");
    expect(screen.getByText("60.0%")).toBeInTheDocument();
    expect(screen.getByText("$75.00")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver detalle de TOP-01: Zapato de prueba" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "USD bruto" }));
    expect(useDashboardTopProducts).toHaveBeenLastCalledWith(request, "gross_usd");
    expect(screen.getByText("Ordenados de mayor a menor por ventas brutas en USD.")).toBeInTheDocument();

    const productRow = screen.getByRole("row", { name: /Ver detalle de TOP-01: Zapato de prueba/ });
    expect(productRow).toHaveClass("focus-visible:ring-2");
    fireEvent.click(productRow);
    expect(navigate).toHaveBeenCalledWith({
      to: "/inventory/$productId",
      params: { productId: "product-1" },
    });
  });

  it("trunca códigos extremos sin cambiar la estructura de la tabla", () => {
    const longCode = "CODIGO-EXTREMADAMENTE-LARGO-1234567890";
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: emptyCustomPeriod,
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);
    vi.mocked(useDashboardTopProducts).mockReturnValue({
      data: [
        {
          rank: 1,
          productId: "product-1",
          code: longCode,
          description: "Descripción extensa ".repeat(20),
          units: 3,
          grossUsd: 75,
          participationPercentage: 60,
        },
      ],
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);

    render(
      <SalesPeriodSection
        selection={{ preset: "custom", customStartDate: "2024-03-20", customEndDate: "2024-03-27" }}
        onSelectionChange={vi.fn()}
      />,
    );

    const code = screen.getByTitle(longCode);
    expect(code).toHaveClass("max-w-40", "overflow-hidden");
    expect(code.querySelector("span")).toHaveClass("truncate");
    expect(code.closest("table")).toHaveClass("min-w-[52rem]");
  });

  it("mantiene productos anteriores cuando su actualización falla", () => {
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: emptyCustomPeriod,
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);
    vi.mocked(useDashboardTopProducts).mockReturnValue({
      data: [
        {
          rank: 1,
          productId: "product-1",
          code: "TOP-01",
          description: "Zapato de prueba",
          units: 3,
          grossUsd: 75,
          participationPercentage: 60,
        },
      ],
      isPending: false,
      isError: true,
      isFetching: false,
      error: new DashboardServiceError("Failed to fetch", "network"),
      refetch: vi.fn(),
    } as never);

    render(
      <SalesPeriodSection
        selection={{ preset: "custom", customStartDate: "2024-03-20", customEndDate: "2024-03-27" }}
        onSelectionChange={vi.fn()}
      />,
    );

    expect(screen.getByText("No se pudieron actualizar los productos más vendidos")).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /Ver detalle de TOP-01: Zapato de prueba/ })).toBeInTheDocument();
  });

  it("presenta un vacío legítimo cuando no hay Productos en el Top", () => {
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: emptyCustomPeriod,
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);

    render(
      <SalesPeriodSection
        selection={{ preset: "custom", customStartDate: "2024-03-20", customEndDate: "2024-03-27" }}
        onSelectionChange={vi.fn()}
      />,
    );

    expect(screen.getByText("No se vendieron productos en este período.")).toBeInTheDocument();
  });

  it("presenta el análisis como una sección plana con contexto de período", () => {
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: {
        ...emptyCustomPeriod,
        preset: "week",
        currentStart: "2024-03-25",
        currentEnd: "2024-03-27",
        comparisonStart: "2024-03-18",
        comparisonEnd: "2024-03-20",
      },
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);

    render(<SalesPeriodSection selection={{ preset: "week" }} onSelectionChange={vi.fn()} />);

    const title = screen.getByRole("heading", { name: "Ventas por período" });
    expect(title.closest('[data-slot="card"]')).toBeNull();
    expect(title).toHaveClass("text-base", "leading-tight");
    const revenueLabel = screen.getByText("Facturado en el período");
    expect(revenueLabel).toHaveClass("operational-label");
    expect(revenueLabel.nextElementSibling).toHaveClass("text-2xl");
    expect(screen.getAllByText("Período anterior: $0.00")).toHaveLength(2);
    expect(screen.getByText("Referencia: los mismos días de la semana anterior")).toBeInTheDocument();
    expect(screen.getByText("Período actual")).toBeInTheDocument();
    expect(screen.getByText("25 mar. 2024 al 27 mar. 2024")).toBeInTheDocument();
    expect(screen.getByText("Período anterior")).toBeInTheDocument();
    expect(screen.getByText("18 mar. 2024 al 20 mar. 2024")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Productos más vendidos" })).toHaveClass("text-base", "leading-tight");
    expect(screen.getByText("Ordenados de mayor a menor por unidades vendidas.")).toBeInTheDocument();
  });

  it("mantiene el análisis visible mientras el ranking carga de forma independiente", () => {
    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: { ...emptyCustomPeriod, preset: "week" },
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);
    const { rerender } = render(<SalesPeriodSection selection={{ preset: "week" }} onSelectionChange={vi.fn()} />);

    vi.mocked(useDashboardSalesPeriod).mockReturnValue({
      data: { ...emptyCustomPeriod, preset: "month" },
      isPending: false,
      isError: false,
      isFetching: false,
    } as never);
    vi.mocked(useDashboardTopProducts).mockReturnValue({
      isPending: true,
      isError: false,
      isFetching: true,
    } as never);
    rerender(<SalesPeriodSection selection={{ preset: "month" }} onSelectionChange={vi.fn()} />);

    expect(screen.queryByLabelText("Cargando ventas por período")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Productos más vendidos" })).toBeInTheDocument();
    expect(screen.getByText("No hubo ventas en ninguno de los dos períodos")).toBeInTheDocument();
  });
});
