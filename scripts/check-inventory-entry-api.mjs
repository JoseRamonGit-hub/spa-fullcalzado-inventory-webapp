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

async function callEntryRpc(token, rpc, params, expectedStatus) {
  const response = await fetch(`${API_URL}/rest/v1/rpc/${rpc}`, {
    method: "POST",
    headers: {
      ...headers,
      ...(token && { Authorization: `Bearer ${token}` }),
      "Content-Type": "application/json",
      "Content-Profile": "api",
    },
    body: JSON.stringify(params),
  });
  const data = await response.json();
  assert.equal(response.status, expectedStatus, JSON.stringify(data));
  return data;
}

function confirmEntry(token, requestId, lines, expectedStatus = 200, businessId = fullCalzado) {
  return callEntryRpc(
    token,
    "confirm_inventory_entry",
    {
      p_business_id: businessId,
      p_request_id: requestId,
      p_lines: lines,
    },
    expectedStatus,
  );
}

function readEntry(token, businessId, movementId, expectedStatus = 200) {
  return callEntryRpc(
    token,
    "get_inventory_entry",
    {
      p_business_id: businessId,
      p_movement_id: movementId,
    },
    expectedStatus,
  );
}

const requestId = crypto.randomUUID();
const code = `TEST-${requestId.slice(0, 12)}`;
const initial = [{ code, description: "Recepción de prueba", price_usd: 12.5, quantity: 1 }];
await confirmEntry(null, requestId, initial, 401);
await confirmEntry(inactive, requestId, initial, 400);
await confirmEntry(operator, requestId, initial, 400, estilos);
const [[receipt], replay] = await Promise.all([
  confirmEntry(operator, requestId, initial),
  confirmEntry(operator, requestId, initial),
]);
assert.deepEqual(replay, [receipt]);
const productId = receipt.lines[0].product_id;
const restock = [{ product_id: productId, quantity: 2 }];
const mixedCode = `MIX-${requestId.slice(0, 12)}`;
const mixed = [...restock, { ...initial[0], code: mixedCode }];
const mixedRequestId = crypto.randomUUID();
const conflict = await confirmEntry(operator, mixedRequestId, [...mixed, initial[0]], 400);
assert.match(conflict.message, /Renglón 3/);
const afterConflict = await readProducts(operator, "api", fullCalzado);
assert.equal(
  afterConflict.some((item) => item.code === mixedCode),
  false,
);
assert.equal(afterConflict.find((item) => item.id === productId).stock, 1);

const [[mixedReceipt], mixedReplay] = await Promise.all([
  confirmEntry(operator, mixedRequestId, mixed),
  confirmEntry(operator, mixedRequestId, mixed),
]);
assert.deepEqual(mixedReplay, [mixedReceipt]);
assert.deepEqual(
  mixedReceipt.lines.map((line) => [line.code, line.quantity, line.price_usd]),
  [
    [code, 2, 12.5],
    [mixedCode, 1, 12.5],
  ],
);
await confirmEntry(operator, mixedRequestId, restock, 400);

const [otherReceipt] = await confirmEntry(bothStores, crypto.randomUUID(), initial, 200, estilos);
for (const [businessId, document, author] of [
  [fullCalzado, mixedReceipt, "Carlos Perez"],
  [estilos, otherReceipt, "Ana Morales"],
]) {
  for (const line of document.lines) {
    assert.deepEqual(await readEntry(bothStores, businessId, line.movement_id), [
      {
        business_id: businessId,
        entry_id: document.entry_id,
        created_at: document.created_at,
        author_name: author,
        lines: document.lines,
      },
    ]);
  }
}
const foreignMovement = otherReceipt.lines[0].movement_id;
assert.deepEqual(await readEntry(bothStores, fullCalzado, foreignMovement), []);
assert.deepEqual(await readEntry(operator, fullCalzado, foreignMovement), []);
await readEntry(operator, estilos, foreignMovement, 400);
await readEntry(inactive, fullCalzado, mixedReceipt.lines[0].movement_id, 400);
await readEntry(null, fullCalzado, mixedReceipt.lines[0].movement_id, 401);

const nextRequestId = crypto.randomUUID();
const [[second], [third], repeated] = await Promise.all([
  confirmEntry(operator, nextRequestId, restock),
  confirmEntry(operator, crypto.randomUUID(), restock),
  confirmEntry(operator, nextRequestId, restock),
]);
assert.deepEqual(repeated, [second]);
assert.notEqual(second.entry_id, third.entry_id);
const product = (await readProducts(operator, "api", fullCalzado)).find(({ id }) => id === productId);
assert.equal(product.stock, 7);

const movements = await fetch(
  `${API_URL}/rest/v1/inventory_movements?business_id=eq.${fullCalzado}&product_id=eq.${productId}&select=id,stock_before,quantity&order=stock_before`,
  { headers: { ...headers, Authorization: `Bearer ${operator}` } },
);
assert.ok(movements.ok);
const history = await movements.json();
assert.deepEqual(
  history.map(({ stock_before, quantity }) => [stock_before, quantity]),
  [
    [0, 1],
    [1, 2],
    [3, 2],
    [5, 2],
  ],
);
assert.deepEqual(
  new Set(history.map(({ id }) => id)),
  new Set([receipt, mixedReceipt, second, third].map(({ lines }) => lines[0].movement_id)),
);

const administrator = await signIn("maria@tienda.com");
function readProductHistory() {
  return callEntryRpc(
    administrator,
    "get_product_history",
    {
      p_business_id: fullCalzado,
      p_product_id: productId,
      p_show_all: true,
    },
    200,
  );
}
const editRequestId = crypto.randomUUID();
const edit = [{ ...restock[0], catalog_edit: { description: "Bota de cuero", price_usd: 20 } }];
const denied = await confirmEntry(operator, editRequestId, edit, 400);
assert.match(denied.message, /Renglón 1: Solo un administrador/);
assert.equal((await readProductHistory()).length, history.length);
const [[edited], retried] = await Promise.all([
  confirmEntry(administrator, editRequestId, edit),
  confirmEntry(administrator, editRequestId, edit),
]);
assert.deepEqual(retried, [edited]);
const editedHistory = await readProductHistory();
assert.equal(editedHistory.length, history.length + 2);
assert.deepEqual(
  editedHistory
    .filter((movement) => movement.type === "edit")
    .map((movement) => [
      movement.user_id,
      movement.quantity,
      movement.price_usd_before,
      movement.price_usd,
      movement.description_before,
      movement.description_after,
    ]),
  [[edited.user_id, 0, 12.5, 20, "Recepción de prueba", "Bota de cuero"]],
);
assert.ok(editedHistory.some((movement) => movement.id === edited.lines[0].movement_id && movement.type === "entry"));
assert.deepEqual(edited.lines[0], {
  movement_id: editedHistory.find((movement) => movement.type === "entry" && movement.stock_before === 7).id,
  product_id: productId,
  code,
  description: "Bota de cuero",
  price_usd: 20,
  quantity: 2,
});
const [ordinary] = await confirmEntry(operator, crypto.randomUUID(), restock);
assert.equal(ordinary.lines[0].price_usd, 20);
assert.equal(ordinary.lines[0].description, "Bota de cuero");
const updated = (await readProducts(operator, "api", fullCalzado)).find(({ id }) => id === productId);
assert.equal(updated.stock, 11);
assert.equal(updated.price_usd, 20);
assert.equal(updated.description, "Bota de cuero");
