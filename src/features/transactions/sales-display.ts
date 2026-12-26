import type { DocumentProduct, SaleLine, SaleLinkedCasheaOrder, SaleLinkedReturn, SaleRecord } from "@/types";
import { fromCents, toCents } from "@/utils/money";

export type SaleTableRow = {
  id: string;
  sale_id: string | null;
  date: string;
  created_at: string | null;
  products: DocumentProduct;
  quantity: number;
  price_usd: number | null;
  total_usd: number;
  total_ves: number;
  exchange_rate: number;
  seller_fullname: string | null;
  cashea_order: SaleLinkedCasheaOrder | null;
  linked_return: SaleLinkedReturn | null;
  lines?: SaleTableRow[];
};

function combineSaleLines(lines: readonly SaleLine[]): SaleLine[] {
  const combined = new Map<string, SaleLine>();
  for (const line of lines) {
    const key = JSON.stringify([
      line.product_id,
      line.products.code,
      line.products.description,
      Boolean(line.products.currentReference),
      line.price_usd,
      line.price_ves,
    ]);
    const previous = combined.get(key);
    if (!previous) {
      combined.set(key, { ...line });
      continue;
    }
    previous.total_usd = fromCents(toCents(previous.total_usd) + toCents(line.total_usd));
    previous.total_ves = fromCents(toCents(previous.total_ves) + toCents(line.total_ves));
    previous.quantity += line.quantity;
  }
  return [...combined.values()];
}

export function toSaleTableRows(sales: readonly SaleRecord[]): SaleTableRow[] {
  return sales.map((sale) => {
    if (sale.lines.length === 1) {
      const [line] = sale.lines;
      return {
        id: sale.id,
        sale_id: sale.sale_id,
        date: sale.date,
        created_at: sale.created_at,
        products: line.products,
        quantity: line.quantity,
        price_usd: line.price_usd,
        total_usd: sale.total_usd,
        total_ves: sale.total_ves,
        exchange_rate: sale.exchange_rate,
        seller_fullname: sale.seller_fullname,
        cashea_order: sale.cashea_order,
        linked_return: sale.linked_return,
      };
    }

    const detail = combineSaleLines(sale.lines);
    const codes = new Set(detail.map((line) => line.products.code).filter(Boolean));
    const hasCurrentReference = codes.size === 1 && detail.some((line) => line.products.currentReference);
    return {
      id: sale.id,
      sale_id: sale.sale_id,
      date: sale.date,
      created_at: sale.created_at,
      products: {
        code: codes.size === 1 ? [...codes][0] : "Varios",
        description: `${sale.quantity} ${sale.quantity === 1 ? "unidad" : "unidades"}`,
        ...(hasCurrentReference ? { currentReference: true } : {}),
      },
      quantity: sale.quantity,
      price_usd: null,
      total_usd: sale.total_usd,
      total_ves: sale.total_ves,
      exchange_rate: sale.exchange_rate,
      seller_fullname: sale.seller_fullname,
      cashea_order: sale.cashea_order,
      linked_return: sale.linked_return,
      lines: detail.map((line) => ({
        id: `${sale.id}:line:${line.id}`,
        sale_id: sale.sale_id,
        date: sale.date,
        created_at: sale.created_at,
        products: line.products,
        quantity: line.quantity,
        price_usd: line.price_usd,
        total_usd: line.total_usd,
        total_ves: line.total_ves,
        exchange_rate: sale.exchange_rate,
        seller_fullname: sale.seller_fullname,
        cashea_order: null,
        linked_return: null,
      })),
    };
  });
}

type AttachCasheaOrderSource = Pick<SaleRecord, "sale_id" | "date" | "cashea_order">;

export function canAttachCasheaOrder(
  sale: AttachCasheaOrderSource,
  { canAttachPast, today }: { canAttachPast: boolean; today: string },
) {
  if (sale.sale_id === null || sale.cashea_order !== null) return false;
  return canAttachPast || sale.date === today;
}
