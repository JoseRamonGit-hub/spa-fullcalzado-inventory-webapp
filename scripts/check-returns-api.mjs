import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const { API_URL, PUBLISHABLE_KEY, SERVICE_ROLE_KEY } = JSON.parse(
  execSync("npx --no-install supabase status -o json", { encoding: "utf8" }),
);

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const fixtures = createClient(API_URL, SERVICE_ROLE_KEY, options);
const anonClient = createClient(API_URL, PUBLISHABLE_KEY, options);
const employee = createClient(API_URL, PUBLISHABLE_KEY, options);
const admin = createClient(API_URL, PUBLISHABLE_KEY, options);

const suffix = crypto.randomUUID().slice(0, 8);
const storeA = crypto.randomUUID();
const storeB = crypto.randomUUID();
const activeProductId = crypto.randomUUID();
const inactiveProductId = crypto.randomUUID();
const foreignProductId = crypto.randomUUID();
const employeeCredentials = { email: `returns-emp-${suffix}@example.com`, password: crypto.randomUUID() };

const anonRes = await anonClient.schema("api").rpc("confirm_standalone_refund", {
  p_business_id: storeA,
  p_request_id: crypto.randomUUID(),
  p_returned_items: [{ product_id: activeProductId, quantity: 1, price_usd: 16.4 }],
  p_exchange_rate: 91.2345,
});
assert.equal(anonRes.status, 401);

const internalTableRes = await fetch(`${API_URL}/rest/v1/return_requests`, {
  headers: { apikey: PUBLISHABLE_KEY, "Accept-Profile": "returns" },
});
assert.equal(internalTableRes.status, 406);
assert.equal((await internalTableRes.json()).code, "PGRST106");

const internalRpcRes = await fetch(`${API_URL}/rest/v1/rpc/confirm_standalone_refund`, {
  method: "POST",
  headers: {
    apikey: PUBLISHABLE_KEY,
    "Content-Type": "application/json",
    "Content-Profile": "returns",
  },
  body: JSON.stringify({
    p_business_id: storeA,
    p_request_id: crypto.randomUUID(),
    p_returned_items: [],
    p_exchange_rate: 91.2345,
  }),
});
assert.equal(internalRpcRes.status, 406);
assert.equal((await internalRpcRes.json()).code, "PGRST106");

const { data: createdEmployee, error: employeeError } = await fixtures.auth.admin.createUser({
  ...employeeCredentials,
  email_confirm: true,
});
assert.ifError(employeeError);
const employeeId = createdEmployee.user.id;

try {
  await fixtures
    .from("businesses")
    .insert([
      { id: storeA, name: `Devoluciones A ${suffix}`, slug: `devoluciones-a-${suffix}`, is_active: true },
      { id: storeB, name: `Devoluciones B ${suffix}`, slug: `devoluciones-b-${suffix}`, is_active: true },
    ])
    .throwOnError();

  await fixtures.from("user_business_access").insert({ user_id: employeeId, business_id: storeA }).throwOnError();

  assert.ifError((await employee.auth.signInWithPassword(employeeCredentials)).error);
  assert.ifError((await admin.auth.signInWithPassword({ email: "maria@tienda.com", password: "password123" })).error);

  await admin
    .from("products")
    .insert([
      {
        id: activeProductId,
        business_id: storeA,
        code: `R148-A-${suffix.slice(0, 4)}`,
        description: "Zapato activo 148",
        stock: 2,
        price_usd: 16.4,
        active: true,
      },
      {
        id: inactiveProductId,
        business_id: storeA,
        code: `R148-I-${suffix.slice(0, 4)}`,
        description: "Zapato inactivo 148",
        stock: 1,
        price_usd: 25,
        active: true,
      },
      {
        id: foreignProductId,
        business_id: storeB,
        code: `R148-B-${suffix.slice(0, 4)}`,
        description: "Zapato tienda B",
        stock: 5,
        price_usd: 30,
        active: true,
      },
    ])
    .throwOnError();

  await admin
    .schema("api")
    .rpc("set_product_active", {
      p_business_id: storeA,
      p_product_id: inactiveProductId,
      p_active: false,
    })
    .throwOnError();

  // 1. Unauthorized role (employee without returns.refund) is rejected.
  const denied = await employee.schema("api").rpc("confirm_standalone_refund", {
    p_business_id: storeA,
    p_request_id: crypto.randomUUID(),
    p_returned_items: [{ product_id: activeProductId, quantity: 1, price_usd: 16.4 }],
    p_exchange_rate: 91.2345,
    p_notes: "Intento empleado",
  });
  assert.equal(denied.status, 400);
  assert.match(denied.error.message, /Solo un administrador puede procesar devoluciones/);

  // 2. Invalid second line rolls back the entire standalone refund without partial effects.
  const invalidForeign = await admin.schema("api").rpc("confirm_standalone_refund", {
    p_business_id: storeA,
    p_request_id: crypto.randomUUID(),
    p_returned_items: [
      { product_id: activeProductId, quantity: 1, price_usd: 16.4 },
      { product_id: foreignProductId, quantity: 1, price_usd: 30 },
    ],
    p_exchange_rate: 91.2345,
  });
  assert.equal(invalidForeign.status, 400);
  assert.match(invalidForeign.error.message, /Renglón 2/);

  const invalidZeroQty = await admin.schema("api").rpc("confirm_standalone_refund", {
    p_business_id: storeA,
    p_request_id: crypto.randomUUID(),
    p_returned_items: [{ product_id: activeProductId, quantity: 0, price_usd: 16.4 }],
    p_exchange_rate: 91.2345,
  });
  assert.equal(invalidZeroQty.status, 400);
  assert.match(invalidZeroQty.error.message, /Renglón 1/);

  const { data: stockAfterReject } = await admin
    .from("products")
    .select("id,stock")
    .eq("business_id", storeA)
    .in("id", [activeProductId, inactiveProductId])
    .throwOnError();
  assert.equal(stockAfterReject.find((p) => p.id === activeProductId).stock, 2);
  assert.equal(stockAfterReject.find((p) => p.id === inactiveProductId).stock, 1);

  const { data: returnsAfterReject } = await admin
    .from("returns")
    .select("id")
    .eq("business_id", storeA)
    .throwOnError();
  assert.equal(returnsAfterReject.length, 0);

  // 3. Atomic standalone refund with active + inactive products and concurrent retry idempotency.
  const requestId = crypto.randomUUID();
  const payload = {
    p_business_id: storeA,
    p_request_id: requestId,
    p_returned_items: [
      { product_id: activeProductId, quantity: 1, price_usd: 16.4 },
      { product_id: activeProductId, quantity: 1, price_usd: 16.4 },
      { product_id: activeProductId, quantity: 1, price_usd: 16.4 },
      { product_id: inactiveProductId, quantity: 2, price_usd: 25 },
    ],
    p_exchange_rate: 91.2345,
    p_notes: "Devolución independiente sin factura",
  };

  const [firstRes, concurrentRetryRes] = await Promise.all([
    admin.schema("api").rpc("confirm_standalone_refund", payload).single().throwOnError(),
    admin.schema("api").rpc("confirm_standalone_refund", payload).single().throwOnError(),
  ]);

  const receipt = firstRes.data;
  assert.deepEqual(concurrentRetryRes.data, receipt);
  assert.equal(receipt.type, "refund");
  assert.equal(Number(receipt.credit_usd), 99.2);
  assert.equal(Number(receipt.credit_ves), 9050.46);
  assert.equal(Number(receipt.difference_usd), -99.2);
  assert.equal(Number(receipt.difference_ves), -9050.46);
  assert.equal(Number(receipt.exchange_rate), 91.2345);
  assert.equal(receipt.origin_sale_id, null);
  assert.equal(receipt.origin_cashea_order_id, null);
  assert.equal(receipt.replacement_sale_id, null);
  assert.equal(receipt.returned_items.length, 4);

  const { data: stockAfterRefund } = await admin
    .from("products")
    .select("id,stock,active")
    .eq("business_id", storeA)
    .in("id", [activeProductId, inactiveProductId])
    .throwOnError();
  assert.deepEqual(
    stockAfterRefund.find((p) => p.id === activeProductId),
    { id: activeProductId, stock: 5, active: true },
  );
  assert.deepEqual(
    stockAfterRefund.find((p) => p.id === inactiveProductId),
    { id: inactiveProductId, stock: 3, active: false },
  );

  // 4. Zero billed operations and zero sales; summary & dashboard reflect credit only.
  const { data: billedOps } = await admin
    .schema("api")
    .from("billed_operations")
    .select("id")
    .eq("business_id", storeA)
    .throwOnError();
  assert.equal(billedOps.length, 0);

  const { data: salesRows } = await admin
    .schema("api")
    .from("sales")
    .select("id")
    .eq("business_id", storeA)
    .throwOnError();
  assert.equal(salesRows.length, 0);

  const { data: salesSummary } = await admin
    .schema("api")
    .rpc("get_sales_summary", { p_business_id: storeA })
    .single()
    .throwOnError();
  assert.equal(salesSummary.sales_count, 0);
  assert.equal(Number(salesSummary.total_returns_usd), 99.2);
  assert.equal(Number(salesSummary.total_returns_ves), 9050.46);
  assert.equal(Number(salesSummary.net_usd), -99.2);
  assert.equal(Number(salesSummary.net_ves), -9050.46);

  const { data: dashboard } = await admin
    .rpc("get_dashboard_daily_metrics", { p_business_id: storeA })
    .single()
    .throwOnError();
  assert.equal(dashboard.billed_operations, 0);
  assert.equal(Number(dashboard.returns_credit_usd), 99.2);
  assert.equal(Number(dashboard.total_produced_usd), -99.2);

  // 5. Catalog edit does not alter historical return snapshot or sequential idempotent replay.
  await admin
    .schema("api")
    .rpc("edit_product", {
      p_business_id: storeA,
      p_product_id: activeProductId,
      p_code: `R148-ED-${suffix.slice(0, 4)}`,
      p_description: "Zapato editado después",
      p_price_usd: 99,
    })
    .throwOnError();

  const { data: replayAfterEdit } = await admin
    .schema("api")
    .rpc("confirm_standalone_refund", payload)
    .single()
    .throwOnError();
  assert.deepEqual(replayAfterEdit, receipt);
  assert.equal(replayAfterEdit.returned_items[0].product_code, `R148-A-${suffix.slice(0, 4)}`);
  assert.equal(replayAfterEdit.returned_items[0].product_description, "Zapato activo 148");

  // 6. Conflicting payload with the same requestId is rejected.
  const conflictingRetry = await admin.schema("api").rpc("confirm_standalone_refund", {
    ...payload,
    p_notes: "Nota distinta",
  });
  assert.equal(conflictingRetry.status, 400);
  assert.match(conflictingRetry.error.message, /ya se usó con otra Devolución/);

  // 7. Distinct requestId creates a distinct refund.
  const { data: secondRefund } = await admin
    .schema("api")
    .rpc("confirm_standalone_refund", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_returned_items: [{ product_id: activeProductId, quantity: 1, price_usd: 16.4 }],
      p_exchange_rate: 91.2345,
    })
    .single()
    .throwOnError();
  assert.notEqual(secondRefund.return_id, receipt.return_id);

  const { data: history } = await admin
    .schema("api")
    .rpc("get_product_history", {
      p_business_id: storeA,
      p_product_id: activeProductId,
      p_show_all: true,
    })
    .throwOnError();
  const returnMovements = history.filter((m) => m.type === "return");
  assert.equal(returnMovements.length, 4);
  assert.equal(returnMovements.filter((m) => m.return_id === receipt.return_id).length, 3);
} finally {
  await fixtures.from("user_business_access").delete().eq("user_id", employeeId);
  await fixtures.from("returns").delete().in("business_id", [storeA, storeB]);
  await fixtures.from("inventory_movements").delete().in("business_id", [storeA, storeB]);
  await fixtures.from("products").delete().in("business_id", [storeA, storeB]);
  await fixtures.from("businesses").delete().in("id", [storeA, storeB]);
  await fixtures.auth.admin.deleteUser(employeeId);
}
