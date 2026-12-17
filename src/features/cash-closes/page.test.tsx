import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuthStore } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import { Route as CashClosesRoute } from "@/routes/_app/cash-closes";
import { cashClosesService } from "@/services/cash-closes-service";
import { casheaService } from "@/services/cashea-service";
import type { CashCloseSummary, CashCloseWithRelations, CasheaCashCloseOrder, UnclosedCashCloseDay } from "@/types";
import { formatCurrencyUSD, formatCurrencyVES, formatDateForBackend } from "@/utils/formatters";
import { CashClosesPage } from "./page";

vi.unmock("@tanstack/react-router");
vi.mock("./components/topbar", () => ({ Topbar: () => null }));
vi.mock("./components/cash-close-modal", () => ({ CashCloseModal: () => null }));

const date = "2026-03-16";
const unclosedDate = "2026-03-15";
const cashClose = {
  id: "10000000-0000-4000-8000-000000000001",
  business_id: "business-1",
  date,
  closed_at: `${date}T17:00:00Z`,
  closed_by: "user-1",
  exchange_rate: 35,
  total_billed_operations: 1,
  total_transactions: 1,
  total_units_sold: 2,
  total_usd: 50,
  total_ves: 1750,
  total_returns: 0,
  total_returns_usd: 0,
  total_returns_ves: 0,
  cashea_receivable_usd: null,
  cashea_receivable_ves: null,
  cashea_voided_return_usd: null,
  cashea_voided_return_ves: null,
  users: { fullname: "Admin" },
} satisfies CashCloseWithRelations;

const summary = {
  billedOperations: 1,
  units: 2,
  totalUsd: 50,
  totalVes: 1750,
  returnsCount: 0,
  returnsCreditUsd: 0,
  returnsCreditVes: 0,
  netUsd: 50,
  netVes: 1750,
  casheaReceivableUsd: 0,
  casheaReceivableVes: 0,
  casheaVoidedReturnUsd: 0,
  casheaVoidedReturnVes: 0,
} satisfies CashCloseSummary;

vi.mock("@/services/cash-closes-service", () => ({
  cashClosesService: {
    getAll: vi.fn(),
    getSummary: vi.fn(),
    getUnclosedDays: vi.fn(),
    getLedgerReturns: vi.fn(),
    generateDailyCashClose: vi.fn(),
  },
}));

vi.mock("@/services/cashea-service", () => ({
  casheaService: {
    getCollectionStatus: vi.fn(),
    getOrdersForCashClose: vi.fn(),
  },
}));

const rootRoute = createRootRoute();
const appRoute = createRoute({ getParentRoute: () => rootRoute, id: "_app" });
const cashClosesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/cash-closes",
  validateSearch: CashClosesRoute.options.validateSearch,
  component: CashClosesPage,
});
const transactionsRoute = createRoute({ getParentRoute: () => appRoute, path: "/transactions", component: () => null });
const returnsRoute = createRoute({ getParentRoute: () => appRoute, path: "/returns", component: () => null });
const casheaRoute = createRoute({ getParentRoute: () => appRoute, path: "/receivables/cashea", component: () => null });
const routeTree = rootRoute.addChildren([
  appRoute.addChildren([cashClosesRoute, transactionsRoute, returnsRoute, casheaRoute]),
]);

let activeQueryClient: QueryClient | null = null;

beforeEach(() => {
  vi.clearAllMocks();
  useBusinessStore.setState({ activeBusinessId: cashClose.business_id });
  useAuthStore.setState({
    user: { id: "user-1", email: "admin@test.com", fullname: "Admin", role: "admin" } as never,
  });
  vi.mocked(cashClosesService.getAll).mockResolvedValue([cashClose]);
  vi.mocked(cashClosesService.getSummary).mockResolvedValue(summary);
  vi.mocked(cashClosesService.getUnclosedDays).mockResolvedValue([{ date: unclosedDate, summary }]);
  vi.mocked(cashClosesService.getLedgerReturns).mockResolvedValue([]);
  vi.mocked(casheaService.getCollectionStatus).mockResolvedValue([]);
  vi.mocked(casheaService.getOrdersForCashClose).mockResolvedValue([]);
});

afterEach(() => {
  activeQueryClient?.clear();
  activeQueryClient = null;
  act(() => {
    useBusinessStore.getState().clear();
    useAuthStore.setState({ user: null });
  });
});

async function renderCashCloses(url: string) {
  const history = createMemoryHistory({ initialEntries: [url] });
  const router = createRouter({ routeTree, history });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  activeQueryClient = queryClient;

  await router.load();

  await act(async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </QueryClientProvider>,
    );
  });

  return { history, router };
}

it("sincroniza el detalle con el historial de navegación y conserva la fecha al cerrarlo", async () => {
  const listUrl = `/cash-closes?from=${date}&to=${date}`;
  const { history, router } = await renderCashCloses(listUrl);
  const row = await screen.findByRole("row", { name: /^Ver el cierre del/ });
  await act(async () => {
    fireEvent.click(within(row).getByRole("cell", { name: "Admin" }));
    await router.load();
  });

  expect(screen.getByRole("dialog")).toBeInTheDocument();
  expect(history.location.href).toBe(`${listUrl}&cashCloseId=${cashClose.id}`);

  await act(async () => {
    history.back();
    await router.load();
  });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(history.location.href).toBe(listUrl);

  await act(async () => {
    history.forward();
    await router.load();
  });
  const detail = screen.getByRole("dialog");
  await act(async () => {
    fireEvent.click(within(detail).getByRole("button", { name: "Cerrar" }));
    await router.load();
  });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(history.location.href).toBe(listUrl);
});

it.each([
  { id: cashClose.id, text: "Actividad del cierre" },
  { id: `unclosed-${unclosedDate}`, text: "Caja del día" },
])("abre el detalle al entrar directamente desde el enlace $id", async ({ id, text }) => {
  await renderCashCloses(`/cash-closes?cashCloseId=${id}`);
  const sheet = await screen.findByRole("dialog");
  expect(within(sheet).getByText(text)).toBeInTheDocument();
});

it("reconcilia el desglose Cashea en devolución del mismo día y detecta cierre desactualizado con el mismo total", async () => {
  const todayKey = formatDateForBackend(new Date());
  const sameDaySummary: CashCloseSummary = {
    billedOperations: 1,
    units: 1,
    totalUsd: 100,
    totalVes: 4000,
    returnsCount: 1,
    returnsCreditUsd: 100,
    returnsCreditVes: 5000,
    netUsd: 0,
    netVes: -360,
    casheaReceivableUsd: 64,
    casheaReceivableVes: 2560,
    casheaVoidedReturnUsd: 64,
    casheaVoidedReturnVes: 3200,
  };
  const savedTodayClose: CashCloseWithRelations = {
    ...cashClose,
    id: "10000000-0000-4000-8000-000000000099",
    date: todayKey,
    closed_at: `${todayKey}T15:00:00Z`,
    exchange_rate: 50,
    total_billed_operations: 1,
    total_transactions: 1,
    total_units_sold: 1,
    total_usd: 0,
    total_ves: -360,
    total_returns: 1,
    total_returns_usd: 100,
    total_returns_ves: 5000,
    cashea_receivable_usd: 60,
    cashea_receivable_ves: 2400,
    cashea_voided_return_usd: 60,
    cashea_voided_return_ves: 3040,
  };
  const sameDayVoidedOrder: CasheaCashCloseOrder = {
    id: "order-same-day",
    business_id: cashClose.business_id,
    sale_id: "sale-same-day",
    sale_date: todayKey,
    exchange_rate: 40,
    order_number: "900100",
    invoice_number: "F-901",
    total_usd: 100,
    paid_today_usd: 36,
    financed_usd: 60,
    coupon_usd: 10,
    initial_coupon_usd: 4,
    service_fee_pct: 4,
    advance_fee_pct: 4,
    advance_discount_usd: 2.4,
    iva_pct: 16,
    islr_pct: 2,
    expected_net_usd: 57.76,
    status: "voided",
    deposit_id: null,
    collected_at: null,
    voided_at: `${todayKey}T16:30:00Z`,
    voided_by: "user-1",
    void_reason: "customer_return",
    void_note: "Devolución el mismo día",
    void_exchange_rate: 50,
    created_at: `${todayKey}T14:00:00Z`,
    created_by: "user-1",
    attached_at: null,
    sale: { transactions: [{ quantity: 1, total_usd: 100, total_ves: 4000 }] },
  };

  vi.mocked(cashClosesService.getAll).mockResolvedValue([savedTodayClose]);
  vi.mocked(cashClosesService.getSummary).mockResolvedValue(sameDaySummary);
  vi.mocked(cashClosesService.getUnclosedDays).mockResolvedValue([]);
  vi.mocked(cashClosesService.getLedgerReturns).mockResolvedValue([
    { type: "refund", credit_usd: 100, credit_ves: 5000, transactions: [] },
  ]);
  vi.mocked(casheaService.getOrdersForCashClose).mockResolvedValue([sameDayVoidedOrder]);

  await renderCashCloses("/cash-closes");

  const panel = await screen.findByRole("region", { name: /^Cuadre del día: Hoy/ });
  const producedRow = within(panel).getByRole("row", { name: /^Total producido/ });
  expect(producedRow).toHaveTextContent(formatCurrencyUSD(0));
  expect(producedRow).toHaveTextContent(formatCurrencyVES(-360));

  const casheaToggle = within(panel).getByRole("button", { name: /^Cashea/ });
  fireEvent.click(casheaToggle);

  expect(within(panel).queryByText("Desglose de iniciales no disponible")).not.toBeInTheDocument();
  expect(within(panel).getByRole("row", { name: /^Iniciales cobradas en caja/ })).toHaveTextContent(
    `+${formatCurrencyUSD(36)}`,
  );
  expect(within(panel).getByRole("row", { name: /^Monto financiado · fuera del total/ })).toHaveTextContent(
    formatCurrencyUSD(64),
  );
  const voidedRow = within(panel).getByRole("row", { name: /^Cashea anulado por devolución/ });
  expect(voidedRow).toHaveTextContent(`+${formatCurrencyUSD(64)}`);
  expect(voidedRow).toHaveTextContent(`+${formatCurrencyVES(3200)}`);

  expect(within(panel).getAllByText("Cambió tras el cierre").length).toBeGreaterThan(0);
  expect(within(panel).getByText("Cambió el cuadre con el mismo total.")).toBeInTheDocument();
  expect(within(panel).getByRole("button", { name: "Actualizar cierre" })).toBeEnabled();
});

it("muestra estado y mensaje precisos en un día pasado sin cierre con solo devoluciones", async () => {
  const returnsOnlyDate = "2026-03-14";
  const returnsOnlySummary: CashCloseSummary = {
    billedOperations: 0,
    units: 0,
    totalUsd: 0,
    totalVes: 0,
    returnsCount: 1,
    returnsCreditUsd: 40,
    returnsCreditVes: 3600,
    netUsd: -40,
    netVes: -3600,
    casheaReceivableUsd: 0,
    casheaReceivableVes: 0,
    casheaVoidedReturnUsd: 0,
    casheaVoidedReturnVes: 0,
  };
  const unclosedReturnsDay: UnclosedCashCloseDay = {
    date: returnsOnlyDate,
    summary: returnsOnlySummary,
  };

  vi.mocked(cashClosesService.getAll).mockResolvedValue([]);
  vi.mocked(cashClosesService.getSummary).mockResolvedValue(returnsOnlySummary);
  vi.mocked(cashClosesService.getUnclosedDays).mockResolvedValue([unclosedReturnsDay]);
  vi.mocked(cashClosesService.getLedgerReturns).mockResolvedValue([
    { type: "refund", credit_usd: 40, credit_ves: 3600, transactions: [] },
  ]);

  await renderCashCloses(`/cash-closes?from=${returnsOnlyDate}&to=${returnsOnlyDate}`);

  const panel = await screen.findByRole("region", { name: /^Cuadre del día:/ });
  expect(within(panel).getByText("Tuvo devoluciones y no se cerró.")).toBeInTheDocument();
  expect(within(panel).queryByText("Sin ventas ni cierre.")).not.toBeInTheDocument();

  const historyRow = screen.getByRole("row", { name: /día sin cierre$/ });
  expect(historyRow).toHaveTextContent("Sin cierre");
  expect(historyRow).toHaveTextContent(formatCurrencyUSD(-40));
});

it("muestra estado y mensaje precisos en un día pasado sin cierre con solo anulaciones Cashea", async () => {
  const casheaOnlyDate = "2026-03-13";
  const casheaOnlySummary: CashCloseSummary = {
    billedOperations: 0,
    units: 0,
    totalUsd: 0,
    totalVes: 0,
    returnsCount: 0,
    returnsCreditUsd: 0,
    returnsCreditVes: 0,
    netUsd: 57.4,
    netVes: 5740,
    casheaReceivableUsd: 0,
    casheaReceivableVes: 0,
    casheaVoidedReturnUsd: 57.4,
    casheaVoidedReturnVes: 5740,
  };

  vi.mocked(cashClosesService.getAll).mockResolvedValue([]);
  vi.mocked(cashClosesService.getSummary).mockResolvedValue(casheaOnlySummary);
  vi.mocked(cashClosesService.getUnclosedDays).mockResolvedValue([
    { date: casheaOnlyDate, summary: casheaOnlySummary },
  ]);

  await renderCashCloses(`/cash-closes?from=${casheaOnlyDate}&to=${casheaOnlyDate}`);

  const panel = await screen.findByRole("region", { name: /^Cuadre del día:/ });
  expect(within(panel).getByText("Tuvo anulaciones Cashea y no se cerró.")).toBeInTheDocument();
  expect(within(panel).queryByText("Sin ventas ni cierre.")).not.toBeInTheDocument();
});

it("muestra el cierre guardado en el panel superior para un día pasado ya cerrado aunque Cashea haya cambiado después", async () => {
  vi.mocked(cashClosesService.getSummary).mockResolvedValue({
    ...summary,
    netUsd: 20,
    netVes: 700,
    casheaReceivableUsd: 30,
    casheaReceivableVes: 1050,
  });

  await renderCashCloses(`/cash-closes?from=${date}&to=${date}`);

  const panel = await screen.findByRole("region", { name: /^Cuadre del día:/ });
  const producedRow = within(panel).getByRole("row", { name: /^Total producido/ });
  expect(producedRow).toHaveTextContent(formatCurrencyUSD(50));
  expect(producedRow).toHaveTextContent(formatCurrencyVES(1750));
  expect(producedRow).not.toHaveTextContent(formatCurrencyUSD(20));
});
