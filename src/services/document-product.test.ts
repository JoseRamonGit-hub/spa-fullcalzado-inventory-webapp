import { expect, it } from "vitest";
import { formatDocumentProductDescription } from "@/utils/document-product";
import { withDocumentProduct } from "./document-product";

it("mantiene el producto vendido y distingue las referencias actuales sin datos históricos", () => {
  const products = { code: "ACT", description: "Actual" };
  const recorded = withDocumentProduct({
    products,
    product_code: "ANT",
    product_description: "Original",
    price_usd: 15,
  });
  const legacy = withDocumentProduct({ products, product_code: null, product_description: null, price_usd: 12 });

  expect(recorded.products.code).toBe("ANT");
  expect(formatDocumentProductDescription(recorded.products)).toBe("Original");
  expect(recorded.price_usd).toBe(15);
  expect(legacy.products.code).toBe("ACT");
  expect(formatDocumentProductDescription(legacy.products)).toBe("Catálogo actual · Actual");
  expect(legacy.price_usd).toBe(12);
});
