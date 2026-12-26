import type {
  DocumentProduct,
  ReturnDeliveryOrigin,
  SaleLine,
  SaleLinkedCasheaOrder,
  SaleLinkedReturn,
  SaleRecord,
} from "@/types";
import { fromCents, toCents } from "@/utils/money";

export type SaleTableRow = {
  id: string;
  sale_id: string | null;
  legacy_transaction_id?: string | null;
  date: string;
  created_at: string | null;
  products: DocumentProduct;
  quantity: number | null;
  price_usd: number | null;
  total_usd: number;
  total_ves: number;
  surcharge_usd?: number;
  is_surcharge?: boolean;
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
    const hasSurcharge = sale.surcharge_usd > 0;

    if (sale.lines.length === 1 && !hasSurcharge) {
      const [line] = sale.lines;
      return {
        id: sale.id,
        sale_id: sale.sale_id,
        legacy_transaction_id: sale.sale_id === null ? line.id : null,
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
    const isSingleProductWithSurcharge = sale.lines.length === 1 && hasSurcharge;
    const summaryProducts: DocumentProduct = isSingleProductWithSurcharge
      ? detail[0].products
      : {
          code: codes.size === 1 ? [...codes][0] : "Varios",
          description: `${sale.quantity} ${sale.quantity === 1 ? "unidad" : "unidades"}`,
          ...(hasCurrentReference ? { currentReference: true } : {}),
        };

    const subRows: SaleTableRow[] = detail.map((line) => ({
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
    }));

    if (hasSurcharge) {
      subRows.push({
        id: `${sale.id}:surcharge`,
        sale_id: sale.sale_id,
        date: sale.date,
        created_at: sale.created_at,
        products: { code: "Recargo", description: "Recargo comercial" },
        quantity: null,
        price_usd: null,
        total_usd: sale.surcharge_usd,
        total_ves: sale.surcharge_ves,
        is_surcharge: true,
        exchange_rate: sale.exchange_rate,
        seller_fullname: sale.seller_fullname,
        cashea_order: null,
        linked_return: null,
      });
    }

    return {
      id: sale.id,
      sale_id: sale.sale_id,
      date: sale.date,
      created_at: sale.created_at,
      products: summaryProducts,
      quantity: sale.quantity,
      price_usd: null,
      total_usd: sale.total_usd,
      total_ves: sale.total_ves,
      ...(hasSurcharge ? { surcharge_usd: sale.surcharge_usd } : {}),
      exchange_rate: sale.exchange_rate,
      seller_fullname: sale.seller_fullname,
      cashea_order: sale.cashea_order,
      linked_return: sale.linked_return,
      lines: subRows,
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

export function getSaleReturnOrigin(
  sale: Pick<SaleTableRow, "sale_id" | "legacy_transaction_id" | "date" | "cashea_order">,
): ReturnDeliveryOrigin | null {
  if (
    sale.cashea_order?.status === "pending" ||
    (sale.cashea_order?.status === "voided" && sale.cashea_order.void_reason === "customer_return")
  ) {
    return null;
  }
  if (sale.sale_id) return { kind: "sale", saleId: sale.sale_id, date: sale.date };
  if (sale.legacy_transaction_id) {
    return { kind: "legacy_sale", transactionId: sale.legacy_transaction_id, date: sale.date };
  }
  return null;
}
