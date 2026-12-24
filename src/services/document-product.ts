import type { Product, Transaction } from "@/types";

type ProductLine = Pick<Transaction, "product_code" | "product_description"> & {
  products: Pick<Product, "code" | "description">;
};

export function withDocumentProduct<Line extends ProductLine>({
  product_code: code,
  product_description: description,
  products,
  ...line
}: Line) {
  return {
    ...line,
    products: code != null && description != null ? { code, description } : { ...products, currentReference: true },
  };
}
