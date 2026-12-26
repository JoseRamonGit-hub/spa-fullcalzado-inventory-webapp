import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const { API_URL, PUBLISHABLE_KEY, SERVICE_ROLE_KEY } = JSON.parse(
  execSync("npx --no-install supabase status -o json", { encoding: "utf8" }),
);
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };
const fixtures = createClient(API_URL, SERVICE_ROLE_KEY, clientOptions);
const anonymousClient = createClient(API_URL, PUBLISHABLE_KEY, clientOptions);
const employeeOneClient = createClient(API_URL, PUBLISHABLE_KEY, clientOptions);
const employeeTwoClient = createClient(API_URL, PUBLISHABLE_KEY, clientOptions);
const adminClient = createClient(API_URL, PUBLISHABLE_KEY, clientOptions);

const suffix = crypto.randomUUID().slice(0, 8);
const storeA = crypto.randomUUID();
const storeB = crypto.randomUUID();
const precisionProductId = crypto.randomUUID();
const storeAProductOneId = crypto.randomUUID();
const storeAProductTwoId = crypto.randomUUID();
const lastUnitProductId = crypto.randomUUID();
const inactiveProductId = crypto.randomUUID();
const storeBProductId = crypto.randomUUID();

const employeeOneCredentials = { email: `sale147-emp1-${suffix}@example.com`, password: crypto.randomUUID() };
const employeeTwoCredentials = { email: `sale147-emp2-${suffix}@example.com`, password: crypto.randomUUID() };

const anonymousApi = anonymousClient.schema("api");
assert.equal(
  (
    await anonymousApi.rpc("confirm_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: precisionProductId, quantity: 1, price_usd: 16.4 }],
      p_exchange_rate: 91.2345,
      p_surcharge_usd: 0,
    })
  ).status,
  401,
  "anon must receive 401 from api.confirm_sale",
);

const { data: employeeOneData, error: employeeOneError } = await fixtures.auth.admin.createUser({
  ...employeeOneCredentials,
  email_confirm: true,
});
assert.ifError(employeeOneError);
const employeeOneId = employeeOneData.user.id;

const { data: employeeTwoData, error: employeeTwoError } = await fixtures.auth.admin.createUser({
  ...employeeTwoCredentials,
  email_confirm: true,
});
assert.ifError(employeeTwoError);
const employeeTwoId = employeeTwoData.user.id;

try {
  await fixtures
    .from("businesses")
    .insert([
      { id: storeA, name: `Venta Ord A ${suffix}`, slug: `venta-ord-a-${suffix}`, is_active: true },
      { id: storeB, name: `Venta Ord B ${suffix}`, slug: `venta-ord-b-${suffix}`, is_active: true },
    ])
    .throwOnError();

  await fixtures
    .from("user_business_access")
    .insert([
      { user_id: employeeOneId, business_id: storeA },
      { user_id: employeeTwoId, business_id: storeA },
    ])
    .throwOnError();

  const { data: employeeOneSession, error: employeeOneSignInError } =
    await employeeOneClient.auth.signInWithPassword(employeeOneCredentials);
  assert.ifError(employeeOneSignInError);
  assert.ifError((await employeeTwoClient.auth.signInWithPassword(employeeTwoCredentials)).error);
  assert.ifError(
    (await adminClient.auth.signInWithPassword({ email: "maria@tienda.com", password: "password123" })).error,
  );

  const employeeOneApi = employeeOneClient.schema("api");
  const employeeTwoApi = employeeTwoClient.schema("api");
  const adminApi = adminClient.schema("api");

  // Internal tables and privileged functions must not be reachable through PostgREST
  const internalTableResponse = await fetch(`${API_URL}/rest/v1/sale_requests`, {
    headers: {
      apikey: PUBLISHABLE_KEY,
      Authorization: `Bearer ${employeeOneSession.session.access_token}`,
      "Accept-Profile": "sales",
    },
  });
  assert.equal(internalTableResponse.status, 406, "internal sales.sale_requests must not be exposed by PostgREST");

  const internalExitResponse = await fetch(`${API_URL}/rest/v1/rpc/apply_commercial_exit`, {
    method: "POST",
    headers: {
      apikey: PUBLISHABLE_KEY,
      Authorization: `Bearer ${employeeOneSession.session.access_token}`,
      "Content-Type": "application/json",
      "Content-Profile": "inventory",
    },
    body: JSON.stringify({}),
  });
  assert.equal(
    internalExitResponse.status,
    406,
    "internal inventory.apply_commercial_exit must not be exposed by PostgREST",
  );

  await adminClient
    .from("products")
    .insert([
      {
        id: precisionProductId,
        business_id: storeA,
        code: `P147-1640-${suffix.slice(0, 4)}`,
        description: "Calzado precisión 16.40",
        stock: 20,
        price_usd: 16.4,
        active: true,
      },
      {
        id: storeAProductOneId,
        business_id: storeA,
        code: `P147-A1-${suffix.slice(0, 4)}`,
        description: "Bota cuero original",
        stock: 10,
        price_usd: 50,
        active: true,
      },
      {
        id: storeAProductTwoId,
        business_id: storeA,
        code: `P147-A2-${suffix.slice(0, 4)}`,
        description: "Sandalia original",
        stock: 10,
        price_usd: 39,
        active: true,
      },
      {
        id: lastUnitProductId,
        business_id: storeA,
        code: `P147-LAST-${suffix.slice(0, 4)}`,
        description: "Último par en stock",
        stock: 1,
        price_usd: 45,
        active: true,
      },
      {
        id: inactiveProductId,
        business_id: storeA,
        code: `P147-INAC-${suffix.slice(0, 4)}`,
        description: "Inactivo en liquidación",
        stock: 2,
        price_usd: 25,
        active: true,
      },
      {
        id: storeBProductId,
        business_id: storeB,
        code: `P147-B1-${suffix.slice(0, 4)}`,
        description: "Producto tienda B",
        stock: 10,
        price_usd: 89,
        active: true,
      },
    ])
    .throwOnError();

  await adminApi
    .rpc("set_product_active", { p_business_id: storeA, p_product_id: inactiveProductId, p_active: false })
    .throwOnError();

  // 1. Cross-business authorization & product ownership checks
  const unauthorizedBusinessResult = await employeeOneApi.rpc("confirm_sale", {
    p_business_id: storeB,
    p_request_id: crypto.randomUUID(),
    p_lines: [{ product_id: storeBProductId, quantity: 1, price_usd: 89 }],
    p_exchange_rate: 91.2345,
    p_surcharge_usd: 0,
  });
  assert.equal(unauthorizedBusinessResult.error?.message, "Negocio inexistente, inactivo o no autorizado");

  const crossStoreProductResult = await employeeOneApi.rpc("confirm_sale", {
    p_business_id: storeA,
    p_request_id: crypto.randomUUID(),
    p_lines: [
      { product_id: storeAProductOneId, quantity: 1, price_usd: 50 },
      { product_id: storeBProductId, quantity: 1, price_usd: 89 },
    ],
    p_exchange_rate: 91.2345,
    p_surcharge_usd: 0,
  });
  assert.equal(crossStoreProductResult.error?.message, "Producto inexistente o perteneciente a otro negocio");

  // 2. Rollback when a later line fails due to insufficient stock
  const rollbackRequestId = crypto.randomUUID();
  const rollbackResult = await employeeOneApi.rpc("confirm_sale", {
    p_business_id: storeA,
    p_request_id: rollbackRequestId,
    p_lines: [
      { product_id: storeAProductOneId, quantity: 2, price_usd: 50 },
      { product_id: storeAProductTwoId, quantity: 99, price_usd: 39 },
    ],
    p_exchange_rate: 91.2345,
    p_surcharge_usd: 1,
  });
  assert.match(rollbackResult.error?.message ?? "", /Existencia insuficiente/);
  const { data: productOneAfterRollback } = await fixtures
    .from("products")
    .select("stock")
    .eq("id", storeAProductOneId)
    .single()
    .throwOnError();
  assert.equal(productOneAfterRollback.stock, 10);

  // 3. $89 in products ($50 + $39) + $1 surcharge at 91.2345 -> $90 billed, $89 products, 8211.11 Bs.
  const surchargeLines = [
    { product_id: storeAProductOneId, quantity: 1, price_usd: 50 },
    { product_id: storeAProductTwoId, quantity: 1, price_usd: 39 },
  ];
  const [surchargeReceipt, surchargeReplay] = await Promise.all([
    employeeOneApi
      .rpc("confirm_sale", {
        p_business_id: storeA,
        p_request_id: rollbackRequestId,
        p_lines: surchargeLines,
        p_exchange_rate: 91.2345,
        p_surcharge_usd: 1,
      })
      .throwOnError(),
    employeeOneApi
      .rpc("confirm_sale", {
        p_business_id: storeA,
        p_request_id: rollbackRequestId,
        p_lines: surchargeLines,
        p_exchange_rate: 91.2345,
        p_surcharge_usd: 1,
      })
      .throwOnError(),
  ]);
  assert.equal(surchargeReceipt.data.length, 1);
  assert.deepEqual(surchargeReplay.data, surchargeReceipt.data);
  const surchargeReceiptRow = surchargeReceipt.data[0];
  assert.equal(surchargeReceiptRow.products_total_usd, 89);
  assert.equal(surchargeReceiptRow.surcharge_usd, 1);
  assert.equal(surchargeReceiptRow.total_usd, 90);
  assert.equal(surchargeReceiptRow.products_total_ves, 8119.88);
  assert.equal(surchargeReceiptRow.surcharge_ves, 91.23);
  assert.equal(surchargeReceiptRow.total_ves, 8211.11);

  // Conflicting payload with same request_id must fail
  const conflictingRetryResult = await employeeOneApi.rpc("confirm_sale", {
    p_business_id: storeA,
    p_request_id: rollbackRequestId,
    p_lines: [{ product_id: storeAProductOneId, quantity: 1, price_usd: 50 }],
    p_exchange_rate: 91.2345,
    p_surcharge_usd: 1,
  });
  assert.equal(conflictingRetryResult.error?.message, "La clave de confirmación ya se usó con otra Venta.");

  // Check Store B isolated surcharge sale for Dashboard average ticket ($90) vs top products ($89)
  const { data: storeBReceiptRows } = await adminApi
    .rpc("confirm_sale", {
      p_business_id: storeB,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: storeBProductId, quantity: 1, price_usd: 89 }],
      p_exchange_rate: 91.2345,
      p_surcharge_usd: 1,
    })
    .throwOnError();
  assert.equal(storeBReceiptRows[0].total_usd, 90);
  assert.equal(storeBReceiptRows[0].products_total_usd, 89);
  assert.equal(storeBReceiptRows[0].total_ves, 8211.11);

  const { data: periodRows } = await adminClient
    .rpc("get_dashboard_sales_period", { p_business_id: storeB, p_period: "today" })
    .throwOnError();
  assert.equal(periodRows[0].current_total_usd, 90);
  assert.equal(periodRows[0].current_operations, 1);
  assert.equal(periodRows[0].average_ticket_usd, 90);

  const { data: topProductRows } = await adminClient
    .rpc("get_dashboard_top_products", { p_business_id: storeB, p_period: "today", p_rank_by: "gross_usd" })
    .throwOnError();
  assert.equal(topProductRows[0].gross_usd, 89);

  // 4. Precision parity: 3 x $16.40 at 91.2345 grouped vs split = $49.20 / 4488.74 Bs.
  const { data: groupedSaleRows } = await employeeOneApi
    .rpc("confirm_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: precisionProductId, quantity: 3, price_usd: 16.4 }],
      p_exchange_rate: 91.2345,
      p_surcharge_usd: 0,
    })
    .throwOnError();
  assert.equal(groupedSaleRows[0].total_usd, 49.2);
  assert.equal(groupedSaleRows[0].total_ves, 4488.74);

  const { data: splitSaleRows } = await employeeOneApi
    .rpc("confirm_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [
        { product_id: precisionProductId, quantity: 1, price_usd: 16.4 },
        { product_id: precisionProductId, quantity: 1, price_usd: 16.4 },
        { product_id: precisionProductId, quantity: 1, price_usd: 16.4 },
      ],
      p_exchange_rate: 91.2345,
      p_surcharge_usd: 0,
    })
    .throwOnError();
  assert.equal(splitSaleRows[0].total_usd, 49.2);
  assert.equal(splitSaleRows[0].total_ves, 4488.74);
  assert.deepEqual(
    splitSaleRows[0].lines.map((line) => line.total_ves),
    [1496.25, 1496.25, 1496.24],
  );

  // 5. Historical snapshot preserved after catalog edit
  await adminApi
    .rpc("edit_product", {
      p_business_id: storeA,
      p_product_id: storeAProductOneId,
      p_code: `P147-ED-${suffix.slice(0, 4)}`,
      p_description: "Bota cuero modificada",
      p_price_usd: 75,
    })
    .throwOnError();

  const { data: apiSaleRow } = await employeeOneApi
    .from("sales")
    .select("*")
    .eq("business_id", storeA)
    .eq("sale_id", surchargeReceiptRow.sale_id)
    .single()
    .throwOnError();
  assert.equal(apiSaleRow.total_usd, 90);
  assert.equal(apiSaleRow.products_total_usd, 89);
  assert.equal(apiSaleRow.surcharge_usd, 1);
  assert.equal(apiSaleRow.lines[0].product_code, `P147-A1-${suffix.slice(0, 4)}`);
  assert.equal(apiSaleRow.lines[0].product_description, "Bota cuero original");
  assert.equal(apiSaleRow.lines[0].price_usd, 50);
  assert.equal(apiSaleRow.lines[0].is_current_product_reference, false);

  // 6. Real concurrency: two sessions competing for the last unit produce exactly 1 success and 0 negative stock
  const [raceOneResult, raceTwoResult] = await Promise.all([
    employeeOneApi.rpc("confirm_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: lastUnitProductId, quantity: 1, price_usd: 45 }],
      p_exchange_rate: 91.2345,
      p_surcharge_usd: 0,
    }),
    employeeTwoApi.rpc("confirm_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: lastUnitProductId, quantity: 1, price_usd: 45 }],
      p_exchange_rate: 91.2345,
      p_surcharge_usd: 0,
    }),
  ]);
  const raceSuccesses = [raceOneResult, raceTwoResult].filter((result) => !result.error);
  const raceFailures = [raceOneResult, raceTwoResult].filter((result) => result.error);
  assert.equal(raceSuccesses.length, 1, "exactly one concurrent session must win the last unit");
  assert.equal(raceFailures.length, 1, "the losing concurrent session must fail");
  assert.match(raceFailures[0].error.message, /Existencia insuficiente/);

  const { data: lastUnitAfterRace } = await fixtures
    .from("products")
    .select("stock")
    .eq("id", lastUnitProductId)
    .single()
    .throwOnError();
  assert.equal(lastUnitAfterRace.stock, 0);
  const { data: lastUnitMovements } = await fixtures
    .from("inventory_movements")
    .select("id, quantity, stock_before")
    .eq("product_id", lastUnitProductId)
    .eq("type", "exit")
    .throwOnError();
  assert.equal(lastUnitMovements.length, 1);
  assert.equal(lastUnitMovements[0].stock_before, 1);

  // 7. Inactive product with available stock can be sold
  const { data: inactiveSaleRows } = await employeeOneApi
    .rpc("confirm_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: inactiveProductId, quantity: 2, price_usd: 25 }],
      p_exchange_rate: 91.2345,
      p_surcharge_usd: 0,
    })
    .throwOnError();
  assert.equal(inactiveSaleRows[0].total_usd, 50);
  const { data: inactiveProductAfterSale } = await fixtures
    .from("products")
    .select("stock")
    .eq("id", inactiveProductId)
    .single()
    .throwOnError();
  assert.equal(inactiveProductAfterSale.stock, 0);

  // 8. Revoking access and deactivating user immediately block both new sales and replays
  await fixtures
    .from("user_business_access")
    .delete()
    .match({ user_id: employeeOneId, business_id: storeA })
    .throwOnError();
  const revokedReplayResult = await employeeOneApi.rpc("confirm_sale", {
    p_business_id: storeA,
    p_request_id: rollbackRequestId,
    p_lines: surchargeLines,
    p_exchange_rate: 91.2345,
    p_surcharge_usd: 1,
  });
  assert.equal(revokedReplayResult.error?.message, "Rol sin permisos operativos");

  await fixtures.from("user_business_access").insert({ user_id: employeeOneId, business_id: storeB }).throwOnError();
  const wrongStoreReplayResult = await employeeOneApi.rpc("confirm_sale", {
    p_business_id: storeA,
    p_request_id: rollbackRequestId,
    p_lines: surchargeLines,
    p_exchange_rate: 91.2345,
    p_surcharge_usd: 1,
  });
  assert.equal(wrongStoreReplayResult.error?.message, "Negocio inexistente, inactivo o no autorizado");

  await fixtures.from("users").update({ is_active: false }).eq("id", employeeOneId).throwOnError();
  const inactiveUserResult = await employeeOneApi.rpc("confirm_sale", {
    p_business_id: storeB,
    p_request_id: crypto.randomUUID(),
    p_lines: [{ product_id: storeBProductId, quantity: 1, price_usd: 89 }],
    p_exchange_rate: 91.2345,
    p_surcharge_usd: 0,
  });
  assert.equal(inactiveUserResult.error?.message, "Rol sin permisos operativos");
} finally {
  for (const table of [
    "return_items",
    "transactions",
    "inventory_movements",
    "returns",
    "cashea_orders",
    "sales",
    "products",
    "user_business_access",
    "app_settings",
  ]) {
    await fixtures.from(table).delete().in("business_id", [storeA, storeB]);
  }
  await fixtures.from("businesses").delete().in("id", [storeA, storeB]);
  await fixtures.auth.admin.deleteUser(employeeOneId);
  await fixtures.auth.admin.deleteUser(employeeTwoId);
}

console.log("Ordinary sale public API checks passed.");
