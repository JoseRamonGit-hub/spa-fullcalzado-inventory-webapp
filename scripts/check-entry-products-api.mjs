import assert from "node:assert/strict";
import { execSync } from "node:child_process";

const { API_URL, PUBLISHABLE_KEY } = JSON.parse(
  execSync("npx --no-install supabase status -o json", { encoding: "utf8" }),
);
const fullCalzado = "10000000-0000-0000-0000-000000000001";
const estilos = "10000000-0000-0000-0000-000000000002";
const headers = { apikey: PUBLISHABLE_KEY };

async function signIn(email) {
  const response = await fetch(`${API_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "password123" }),
  });
  assert.ok(response.ok, `Seed login failed for ${email} (${response.status})`);
  return (await response.json()).access_token;
}

async function readProducts(token, schema, businessId) {
  const isLegacy = schema === "public";
  const url = new URL(`/rest/v1/${isLegacy ? "products" : "entry_products"}`, API_URL);
  if (isLegacy) url.searchParams.set("select", "business_id,id,code,description,price_usd,stock,active,created_at");
  if (businessId) url.searchParams.set("business_id", `eq.${businessId}`);
  url.searchParams.set("order", "created_at.desc,id.desc");
  const pageSize = 20;
  url.searchParams.set("limit", String(pageSize));
  const products = [];
  for (;;) {
    url.searchParams.set("offset", String(products.length));
    const response = await fetch(url, {
      headers: { ...headers, Authorization: `Bearer ${token}`, "Accept-Profile": schema },
    });
    assert.ok(response.ok, `${schema} product read failed (${response.status})`);
    const page = await response.json();
    products.push(...page);
    if (page.length < pageSize) return products;
  }
}

const anonymous = await fetch(`${API_URL}/rest/v1/entry_products`, {
  headers: { ...headers, "Accept-Profile": "api" },
});
assert.equal(anonymous.status, 401);

const operator = await signIn("carlos@tienda.com");
assert.deepEqual(await readProducts(operator, "api", estilos), []);
const inactive = await signIn("pedro@tienda.com");
assert.deepEqual(await readProducts(inactive, "api"), []);

const bothStores = await signIn("ana@tienda.com");
const ids = new Set();
for (const businessId of [fullCalzado, estilos]) {
  const legacy = await readProducts(bothStores, "public", businessId);
  const entries = await readProducts(bothStores, "api", businessId);
  assert.deepEqual(entries, legacy);
  const sharedCode = entries.find((product) => product.code === "NK-39");
  assert.equal(sharedCode?.business_id, businessId);
  ids.add(sharedCode.id);
}
assert.equal(ids.size, 2, "The same code must identify distinct products in different businesses");
