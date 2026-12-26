import { Button } from "@/components/ui/button";
import { useSaleLines } from "@/features/transactions";
import type { SaleProductLine } from "@/types";
import { formatCurrencyUSD, formatInteger } from "@/utils/formatters";
import { formatDocumentProductDescription } from "@/utils/document-product";
import { fromCents, toCents } from "@/utils/money";

type CasheaOrderProductsLine = Pick<SaleProductLine, "id" | "quantity" | "products"> & {
  price_usd?: number;
};

type CasheaOrderProductsProps = {
  saleId: string;
  businessId?: string;
  isOpen: boolean;
  preloadedLines?: readonly CasheaOrderProductsLine[];
  showLineTotals?: boolean;
};

export function CasheaOrderProducts({
  saleId,
  businessId,
  isOpen,
  preloadedLines,
  showLineTotals = false,
}: CasheaOrderProductsProps) {
  const query = useSaleLines(saleId, { enabled: isOpen && preloadedLines === undefined, businessId });
  const lines: readonly CasheaOrderProductsLine[] | undefined = preloadedLines ?? query.data;

  return (
    <section>
      <h3 className="operational-label text-muted-foreground bg-muted/50 flex min-h-8 items-center justify-between gap-3 border-y px-4 @sm:px-6">
        Productos de la venta
        {Boolean(lines?.length) && <span aria-hidden="true">{showLineTotals ? "Importe" : "Cantidad"}</span>}
      </h3>
      {lines?.length ? (
        <ul aria-label="Productos" className="bg-card text-xs">
          {lines.map(({ id, products, quantity, price_usd: linePriceUsd }) => {
            return (
              <li
                key={id}
                className="border-border/40 flex min-h-8 items-center justify-between gap-3 border-b px-4 @sm:px-6"
              >
                <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 [overflow-wrap:anywhere]">
                  {products?.code && <span className="product-code min-w-0 uppercase">{products.code}</span>}
                  <span className="min-w-0">{formatDocumentProductDescription(products)}</span>
                  {showLineTotals && quantity > 1 && (
                    <span className="tabular-value text-muted-foreground shrink-0">× {formatInteger(quantity)}</span>
                  )}
                </p>
                <span className="data-value shrink-0 text-right">
                  {showLineTotals && linePriceUsd !== undefined ? (
                    formatCurrencyUSD(fromCents(toCents(linePriceUsd) * quantity))
                  ) : (
                    <>
                      <span className="sr-only">Cantidad: </span>
                      {formatInteger(quantity)}
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-xs @sm:px-6">
          <p role="status">
            {query.isPending
              ? "Cargando productos…"
              : query.isError
                ? "No pudimos cargar los productos de la venta."
                : "Esta venta no tiene productos registrados."}
          </p>
          {query.isError && (
            <Button variant="outline" size="xs" disabled={query.isFetching} onClick={() => void query.refetch()}>
              Reintentar
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
