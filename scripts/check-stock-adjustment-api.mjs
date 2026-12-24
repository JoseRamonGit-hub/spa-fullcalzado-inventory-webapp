import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const { API_URL, PUBLISHABLE_KEY } = JSON.parse(
  execSync("npx --no-install supabase status -o json", { encoding: "utf8" }),
);
const client = createClient(API_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const { error } = await client.auth.signInWithPassword({ email: "maria@tienda.com", password: "password123" });
assert.ifError(error);

const api = client.schema("api");
const businessId = "10000000-0000-0000-0000-000000000001";
const sharedRequestIdAcrossOperations = crypto.randomUUID();
const { data: entry } = await api
  .rpc("confirm_inventory_entry", {
    p_business_id: businessId,
    p_request_id: sharedRequestIdAcrossOperations,
    p_lines: [
      {
        code: `ADJ-${sharedRequestIdAcrossOperations.slice(0, 12)}`,
        description: "Conteo",
        quantity: 8,
        price_usd: 10,
      },
      ...["A", "B"].map((suffix) => ({
        code: `KEY-${sharedRequestIdAcrossOperations.slice(0, 12)}-${suffix}`,
        description: "Conflicto de clave",
        quantity: 8,
        price_usd: 10,
      })),
    ],
  })
  .single()
  .throwOnError();
const productId = entry.lines[0].product_id;
const adjustment = {
  p_business_id: businessId,
  p_request_id: sharedRequestIdAcrossOperations,
  p_product_id: productId,
  p_expected_stock: 8,
  p_new_stock: 5,
  p_reason: "Conteo de cierre",
};
const confirm = () => api.rpc("adjust_product_stock", adjustment).single().throwOnError();
const [first, repeated] = await Promise.all([confirm(), confirm()]);
assert.deepEqual(repeated.data, first.data);
assert.equal(first.data.quantity, -3);

const [sale, concurrentAdjustment] = await Promise.all([
  client
    .rpc("create_sale", {
      p_business_id: businessId,
      p_exchange_rate: 40,
      p_items: [{ product_id: productId, quantity: 2, price_usd: 10, price_ves: 400 }],
    })
    .throwOnError(),
  api
    .rpc("adjust_product_stock", {
      ...adjustment,
      p_request_id: crypto.randomUUID(),
      p_expected_stock: 5,
      p_new_stock: 4,
    })
    .single(),
]);
if (concurrentAdjustment.error) assert.equal(concurrentAdjustment.error.code, "40001");
assert.deepEqual((await confirm()).data, first.data);

const { data: history } = await api
  .rpc("get_product_history", { p_business_id: businessId, p_product_id: productId, p_show_all: true })
  .throwOnError();
assert.equal(history[0].sale_id, sale.data);
assert.deepEqual(
  history.map(({ type, stock_before, quantity }) => [type, stock_before, quantity]),
  [
    ["exit", concurrentAdjustment.error ? 5 : 4, 2],
    ...(concurrentAdjustment.error ? [] : [["edit", 5, -1]]),
    ["edit", 8, -3],
    ["entry", 0, 8],
  ],
);
const { data: product } = await api
  .from("entry_products")
  .select("stock")
  .eq("business_id", businessId)
  .eq("id", productId)
  .single()
  .throwOnError();
assert.equal(product.stock, concurrentAdjustment.error ? 3 : 2);

const conflictingRequestId = crypto.randomUUID();
const conflictingProducts = entry.lines.slice(1).map((line) => line.product_id);
const attempts = await Promise.all(
  conflictingProducts.map((id) =>
    api.rpc("adjust_product_stock", { ...adjustment, p_request_id: conflictingRequestId, p_product_id: id }).single(),
  ),
);
const accepted = attempts.find((attempt) => !attempt.error);
const rejected = attempts.find((attempt) => attempt.error);
assert.ok(accepted);
assert.equal(rejected?.error.code, "P0001");
assert.equal(rejected.error.message, "La clave de confirmación ya se usó con otro ajuste.");
const { data: balances } = await api
  .from("entry_products")
  .select("id,stock")
  .eq("business_id", businessId)
  .in("id", conflictingProducts)
  .throwOnError();
assert.equal(balances.length, 2);
for (const balance of balances) assert.equal(balance.stock, balance.id === accepted.data.product_id ? 5 : 8);
