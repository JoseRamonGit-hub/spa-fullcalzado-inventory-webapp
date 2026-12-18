import { useState, type ReactNode } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardServiceError } from "@/services/dashboard-service";
import { useDashboardSalesPeriod, useDashboardTopProducts } from "../hooks/use-dashboard-metrics";
import type { DashboardSalesPeriodSelection } from "../sales-period";
import { SalesPeriodSection } from "./sales-period-section";

const navigate = vi.fn();

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/components/ui/overflow-tooltip", () => ({
  OverflowTooltip: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipContent: () => null,
}));
vi.mock("../hooks/use-dashboard-metrics", () => ({
  useDashboardSalesPeriod: vi.fn(),
  useDashboardTopProducts: vi.fn(),
}));
vi.mock("@/components/ui/calendar", () => ({
  Calendar: ({ onSelect }: { onSelect: (range: unknown) => void }) => (
    <div data-testid="calendario-personalizado">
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

function StatefulSalesPeriodSection() {
  const [selection, setSelection] = useState<DashboardSalesPeriodSelection>({ preset: "week" });

  return <SalesPeriodSection selection={selection} onSelectionChange={setSelection} />;
}

describe("Ventas por período", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    expect(screen.getByText("8 días seleccionados")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aplicar rango" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Limpiar fechas" }));

    expect(screen.queryByText("Elige la fecha de inicio.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aplicar rango" })).toBeDisabled();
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

    fireEvent.click(
      within(screen.getByTestId("calendario-personalizado")).getByRole("button", { name: "Elegir fecha de inicio" }),
    );
    expect(screen.queryByText("Ahora elige la fecha de fin.")).not.toBeInTheDocument();
    expect(applyButton).toBeEnabled();
    expect(screen.getByText("1 día seleccionado")).toBeInTheDocument();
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
    fireEvent.click(productRow);
    expect(navigate).toHaveBeenCalledWith({
      to: "/inventory/$productId",
      params: { productId: "product-1" },
    });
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
});
