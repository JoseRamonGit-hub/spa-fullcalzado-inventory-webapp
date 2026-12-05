import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/lib/supabase";
import { casheaService } from "./casheaService";

function createQueryChain(pages: unknown[][]) {
  const calls: { method: string; args: unknown[] }[] = [];
  let pageIndex = 0;

  const chain = {
    select: vi.fn((...args: unknown[]) => {
      calls.push({ method: "select", args });
      return chain;
    }),
    eq: vi.fn((...args: unknown[]) => {
      calls.push({ method: "eq", args });
      return chain;
    }),
    gte: vi.fn((...args: unknown[]) => {
      calls.push({ method: "gte", args });
      return chain;
    }),
    lte: vi.fn((...args: unknown[]) => {
      calls.push({ method: "lte", args });
      return chain;
    }),
    or: vi.fn((...args: unknown[]) => {
      calls.push({ method: "or", args });
      return chain;
    }),
    order: vi.fn((...args: unknown[]) => {
      calls.push({ method: "order", args });
      return chain;
    }),
    range: vi.fn(async (...args: unknown[]) => {
      calls.push({ method: "range", args });
      return { data: pages[pageIndex++] ?? [], error: null };
    }),
  };

  return { chain, calls };
}

describe("casheaService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ordena getOrders por created_at descendente con desempate por id y pagina todos los resultados", async () => {
    const firstPage = Array.from({ length: 500 }, (_, index) => ({ id: `order-${index}` }));
    const secondPage = [{ id: "order-500" }];
    const { chain, calls } = createQueryChain([firstPage, secondPage]);
    vi.mocked(supabase.from).mockReturnValueOnce(chain as never);

    const rows = await casheaService.getOrders("business-1", {
      status: "pending",
      from: "2026-11-01",
      to: "2026-11-30",
    });

    expect(rows).toHaveLength(501);
    expect(calls.filter((call) => call.method === "order")).toEqual([
      { method: "order", args: ["created_at", { ascending: false }] },
      { method: "order", args: ["id", { ascending: false }] },
    ]);
    expect(calls.filter((call) => call.method === "range")).toEqual([
      { method: "range", args: [0, 499] },
      { method: "range", args: [500, 999] },
    ]);
  });

  it("ordena getOrdersForCashClose por created_at descendente y respeta attached_at en el corte closedAt", async () => {
    const { chain, calls } = createQueryChain([[]]);
    vi.mocked(supabase.from).mockReturnValueOnce(chain as never);

    const closedAt = "2026-11-15T22:00:00+00:00";
    await casheaService.getOrdersForCashClose("business-1", "2026-11-15", closedAt);

    expect(calls.filter((call) => call.method === "order")).toEqual([
      { method: "order", args: ["created_at", { ascending: false }] },
      { method: "order", args: ["id", { ascending: false }] },
    ]);
    expect(calls).toContainEqual({ method: "lte", args: ["created_at", closedAt] });
    expect(calls).toContainEqual({
      method: "or",
      args: [`attached_at.is.null,attached_at.lte.${JSON.stringify(closedAt)}`],
    });
  });
});
