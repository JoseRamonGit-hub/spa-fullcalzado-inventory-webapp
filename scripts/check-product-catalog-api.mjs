import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const { API_URL, PUBLISHABLE_KEY } = JSON.parse(
  execSync("npx --no-install supabase status -o json", { encoding: "utf8" }),
);
const fullCalzado = "10000000-0000-0000-0000-000000000001";
const estilos = "10000000-0000-0000-0000-000000000002";

async function signIn(email) {
  const client = createClient(API_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password: "password123" });
  assert.ifError(error);
  return client;
}

const admin = await signIn("maria@tienda.com");
const employee = await signIn("carlos@tienda.com");
const catalog = admin.schema("api");
const suffix = crypto.randomUUID().slice(0, 10);
const entry = {
  p_business_id: fullCalzado,
  p_request_id: crypto.randomUUID(),
  p_lines: ["A", "B"].map((prefix) => ({
    code: prefix + suffix,
    description: "Original",
    price_usd: 15,
    quantity: 1,
  })),
};
const { data: receipt } = await catalog.rpc("confirm_inventory_entry", entry).single().throwOnError();
const target = { p_business_id: fullCalzado, p_product_id: receipt.lines[0].product_id };
const edit = { ...target, p_code: "C" + suffix, p_description: "Deportivo", p_price_usd: 22 };
const deactivate = { ...target, p_active: false };
for (const [command, args] of [
  ["edit_product", edit],
  ["set_product_active", deactivate],
]) {
  const denied = await employee.schema("api").rpc(command, args);
  assert.equal(denied.error?.code, "P0001");
  const crossed = await catalog.rpc(command, { ...args, p_business_id: estilos });
  assert.equal(crossed.error?.message, "Producto no encontrado");
}

const attempts = await Promise.all(
  receipt.lines.map(({ product_id }) => catalog.rpc("edit_product", { ...edit, p_product_id: product_id })),
);
assert.deepEqual(attempts.map(({ status }) => status).sort(), [204, 409]);
assert.equal(attempts.find(({ error }) => error).error.code, "23505");
for (const [index, { product_id, code }] of receipt.lines.entries()) {
  const { data } = await catalog
    .rpc("get_product_history", { ...target, p_product_id: product_id })
    .eq("type", "edit")
    .select("code_before,code_after")
    .throwOnError();
  assert.deepEqual(data, attempts[index].error ? [] : [{ code_before: code, code_after: edit.p_code }]);
}
const { data: replay } = await catalog.rpc("confirm_inventory_entry", entry).single().throwOnError();
assert.deepEqual(replay, receipt);
await catalog
  .rpc("confirm_inventory_entry", {
    ...entry,
    p_business_id: estilos,
    p_lines: [{ ...entry.p_lines[0], code: edit.p_code }],
  })
  .throwOnError();

async function lowStock() {
  const { data } = await admin
    .rpc("get_product_stock_alerts", {
      p_business_id: fullCalzado,
      p_alert_type: "low_stock",
      p_limit: null,
    })
    .eq("product_id", target.p_product_id)
    .throwOnError();
  return data.length;
}

await catalog.rpc("set_product_active", deactivate).throwOnError();
assert.equal(await lowStock(), 0);
const restock = {
  ...entry,
  p_request_id: crypto.randomUUID(),
  p_lines: [{ product_id: target.p_product_id, quantity: 1 }],
};
assert.match((await catalog.rpc("confirm_inventory_entry", restock)).error.message, /inactivo/);
const items = [{ product_id: target.p_product_id, price_usd: 12, price_ves: 1080, quantity: 1 }];
await employee.rpc("create_sale", { p_business_id: fullCalzado, p_items: items, p_exchange_rate: 90 }).throwOnError();
await admin
  .rpc("process_return", {
    p_business_id: fullCalzado,
    p_type: "refund",
    p_returned_items: items,
    p_exchange_rate: 90,
  })
  .throwOnError();
await catalog.rpc("set_product_active", { ...target, p_active: true }).throwOnError();
assert.equal(await lowStock(), 1);
await catalog.rpc("confirm_inventory_entry", restock).throwOnError();
const { data: product } = await admin
  .from("products")
  .select("code,description,stock,active")
  .eq("business_id", fullCalzado)
  .eq("id", target.p_product_id)
  .single()
  .throwOnError();
assert.equal(product.stock, 2);
assert.equal(product.active, true);
await admin
  .rpc("edit_product", { ...target, p_code: "D" + suffix, p_description: "Nuevo", p_price_usd: 35 })
  .throwOnError();
for (const table of ["transactions", "return_items"]) {
  const { data } = await admin
    .from(table)
    .select("product_code,product_description,price_usd")
    .eq("business_id", fullCalzado)
    .eq("product_id", target.p_product_id)
    .single()
    .throwOnError();
  assert.deepEqual(data, { product_code: product.code, product_description: product.description, price_usd: 12 });
}
