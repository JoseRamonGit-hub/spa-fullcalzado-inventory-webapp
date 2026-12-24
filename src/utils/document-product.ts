import type { DocumentProduct } from "@/types";

export function formatDocumentProductDescription(product: DocumentProduct) {
  const description = product.description || "Producto sin descripción";
  return product.currentReference ? `Catálogo actual · ${description}` : description;
}
