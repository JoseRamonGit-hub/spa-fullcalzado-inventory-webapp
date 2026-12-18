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
import type { CashCloseSummary, CashCloseWithRelations } from "@/types";
import { formatCurrencyUSD, formatCurrencyVES } from "@/utils/formatters";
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
  vi.spyOn(cashClosesService, "getAll").mockResolvedValue([cashClose]);
  vi.spyOn(cashClosesService, "getSummary").mockResolvedValue(summary);
  vi.spyOn(cashClosesService, "getUnclosedDays").mockResolvedValue([{ date: unclosedDate, summary }]);
  vi.spyOn(cashClosesService, "getLedgerReturns").mockResolvedValue([]);
  vi.spyOn(cashClosesService, "generateDailyCashClose").mockResolvedValue(cashClose);
  vi.spyOn(casheaService, "getCollectionStatus").mockResolvedValue([]);
  vi.spyOn(casheaService, "getOrdersForCashClose").mockResolvedValue([]);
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
