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
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { casheaKeys } from "@/features/cashea/hooks/useCasheaQueries";
import { Route as CashClosesRoute } from "@/routes/_app/cash-closes";
import type { CashCloseSummary, CashCloseWithRelations } from "@/types";
import { cashCloseKeys } from "./hooks/useCashCloseQueries";
import { CashClosesPage } from "./page";

vi.unmock("@tanstack/react-router");
vi.mock("./components/topbar", () => ({ Topbar: () => null }));
vi.mock("./components/day-close-panel", () => ({
  DayClosePanel: () => null,
  DayClosePanelSkeleton: () => null,
}));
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

vi.mock("@/services/cashClosesService", () => ({
  cashClosesService: {
    getAll: async () => [cashClose],
    getSummary: async () => summary,
    getUnclosedDays: async () => [{ date: unclosedDate, summary }],
  },
}));

vi.mock("@/services/casheaService", () => ({
  casheaService: {
    getCollectionStatus: async () => [],
    getOrdersForCashClose: async () => [],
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
const routeTree = rootRoute.addChildren([appRoute.addChildren([cashClosesRoute])]);

let activeQueryClient: QueryClient | null = null;

beforeEach(() => {
  useBusinessStore.setState({ activeBusinessId: cashClose.business_id });
});

afterEach(() => {
  activeQueryClient?.clear();
  activeQueryClient = null;
  act(() => useBusinessStore.getState().clear());
});

async function renderCashCloses(url: string) {
  const history = createMemoryHistory({ initialEntries: [url] });
  const router = createRouter({ routeTree, history });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  activeQueryClient = queryClient;

  const params = new URL(url, "http://localhost").searchParams;
  const from = params.get("from") ?? undefined;
  const to = params.get("to") ?? undefined;
  const singleDate = from && to && from === to ? from : undefined;
  const range = { from, to };

  queryClient.setQueryData(cashCloseKeys.list(cashClose.business_id, range), [cashClose]);
  queryClient.setQueryData(cashCloseKeys.summary(cashClose.business_id, singleDate), summary);
  queryClient.setQueryData(cashCloseKeys.unclosed(cashClose.business_id), [{ date: unclosedDate, summary }]);
  queryClient.setQueryData(casheaKeys.collectionStatus(cashClose.business_id, range), []);
  queryClient.setQueryData(casheaKeys.cashCloseOrders(cashClose.business_id, cashClose.date, cashClose.closed_at), []);
  queryClient.setQueryData(casheaKeys.cashCloseOrders(cashClose.business_id, unclosedDate, undefined), []);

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
  const row = screen.getByRole("row", { name: /^Ver el cierre del/ });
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
  const sheet = screen.getByRole("dialog");
  expect(within(sheet).getByText(text)).toBeInTheDocument();
});
