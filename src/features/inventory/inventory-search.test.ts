import { expect, it } from "vitest";
import { searchInventoryProducts } from "./inventory-search";

it("muestra primero el código exacto y conserva el orden de las demás coincidencias", () => {
  const products = [
    { code: "JORDAN2", description: "Mete pie" },
    { code: "BJ23", description: "Botín Jordan" },
    { code: "JORDAN", description: "Mete pie Jordan" },
  ];

  expect(searchInventoryProducts(products, " jordan ").map((product) => product.code)).toEqual([
    "JORDAN",
    "JORDAN2",
    "BJ23",
  ]);
});
