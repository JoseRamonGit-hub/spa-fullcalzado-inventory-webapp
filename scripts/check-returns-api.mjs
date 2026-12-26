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
const storeC = crypto.randomUUID();
const storeD = crypto.randomUUID();
const activeProductId = crypto.randomUUID();
const inactiveProductId = crypto.randomUUID();
const foreignProductId = crypto.randomUUID();
const exchangeActiveId = crypto.randomUUID();
const exchangeInactiveId = crypto.randomUUID();
const exchangeLastUnitId = crypto.randomUUID();
const chainProductAId = crypto.randomUUID();
const chainProductBId = crypto.randomUUID();
const chainProductCId = crypto.randomUUID();
const multiPriceProductId = crypto.randomUUID();
const employeeCredentials = { email: `returns-emp-${suffix}@example.com`, password: crypto.randomUUID() };

const anonRes = await anonClient.schema("api").rpc("confirm_standalone_refund", {
  p_business_id: storeA,
  p_request_id: crypto.randomUUID(),
  p_returned_items: [{ product_id: activeProductId, quantity: 1, price_usd: 16.4 }],
  p_exchange_rate: 91.2345,
});
assert.equal(anonRes.status, 401);

const anonExchangeRes = await anonClient.schema("api").rpc("confirm_exchange", {
  p_business_id: storeA,
  p_request_id: crypto.randomUUID(),
  p_returned_items: [{ product_id: activeProductId, quantity: 1, price_usd: 16.4 }],
  p_exchange_items: [{ product_id: inactiveProductId, quantity: 1, price_usd: 25 }],
  p_exchange_rate: 91.2345,
});
assert.equal(anonExchangeRes.status, 401);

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

const internalExchangeRpcRes = await fetch(`${API_URL}/rest/v1/rpc/confirm_exchange`, {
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
    p_exchange_items: [],
    p_exchange_rate: 91.2345,
  }),
});
assert.equal(internalExchangeRpcRes.status, 406);
assert.equal((await internalExchangeRpcRes.json()).code, "PGRST106");

const anonDeliveriesRes = await anonClient.schema("api").from("returnable_deliveries").select("id");
assert.equal(anonDeliveriesRes.status, 401);

const anonReturnLinesRes = await anonClient.schema("api").from("return_lines").select("id");
assert.equal(anonReturnLinesRes.status, 401);

const internalDeliveriesRes = await fetch(`${API_URL}/rest/v1/returnable_deliveries`, {
  headers: { apikey: PUBLISHABLE_KEY, "Accept-Profile": "returns" },
});
assert.equal(internalDeliveriesRes.status, 406);
assert.equal((await internalDeliveriesRes.json()).code, "PGRST106");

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
      { id: storeC, name: `Cambios C ${suffix}`, slug: `cambios-c-${suffix}`, is_active: true },
      { id: storeD, name: `Trazabilidad D ${suffix}`, slug: `trazabilidad-d-${suffix}`, is_active: true },
    ])
    .throwOnError();

  await fixtures
    .from("user_business_access")
    .insert([
      { user_id: employeeId, business_id: storeA },
      { user_id: employeeId, business_id: storeC },
      { user_id: employeeId, business_id: storeD },
    ])
    .throwOnError();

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

  // 8. Ordinary exchange (#149): variants, permissions, inactive stock, billed op without new sale,
  // credit deducted once, atomic rollback, last-unit concurrency, and idempotent replay.
  await admin
    .from("products")
    .insert([
      {
        id: exchangeActiveId,
        business_id: storeC,
        code: `C149-A-${suffix.slice(0, 4)}`,
        description: "Zapato cambio activo 149",
        stock: 3,
        price_usd: 16.4,
        active: true,
      },
      {
        id: exchangeInactiveId,
        business_id: storeC,
        code: `C149-I-${suffix.slice(0, 4)}`,
        description: "Zapato cambio inactivo 149",
        stock: 2,
        price_usd: 60,
        active: true,
      },
      {
        id: exchangeLastUnitId,
        business_id: storeC,
        code: `C149-U-${suffix.slice(0, 4)}`,
        description: "Zapato ultima unidad 149",
        stock: 1,
        price_usd: 49.2,
        active: true,
      },
    ])
    .throwOnError();

  await admin
    .schema("api")
    .rpc("set_product_active", {
      p_business_id: storeC,
      p_product_id: exchangeInactiveId,
      p_active: false,
    })
    .throwOnError();

  // 8a. Employee cannot confirm exchange with customer credit balance (negative difference).
  const deniedNegExchange = await employee.schema("api").rpc("confirm_exchange", {
    p_business_id: storeC,
    p_request_id: crypto.randomUUID(),
    p_returned_items: [{ product_id: exchangeInactiveId, quantity: 1, price_usd: 60 }],
    p_exchange_items: [{ product_id: exchangeActiveId, quantity: 1, price_usd: 16.4 }],
    p_exchange_rate: 91.2345,
  });
  assert.equal(deniedNegExchange.status, 400);
  assert.match(deniedNegExchange.error.message, /Solo un administrador puede procesar cambios con saldo a favor/);

  // 8b. Insufficient stock or foreign item rolls back entire exchange.
  const insufficientStockExchange = await employee.schema("api").rpc("confirm_exchange", {
    p_business_id: storeC,
    p_request_id: crypto.randomUUID(),
    p_returned_items: [{ product_id: exchangeActiveId, quantity: 1, price_usd: 16.4 }],
    p_exchange_items: [
      { product_id: exchangeInactiveId, quantity: 1, price_usd: 60 },
      { product_id: exchangeLastUnitId, quantity: 2, price_usd: 49.2 },
    ],
    p_exchange_rate: 91.2345,
  });
  assert.equal(insufficientStockExchange.status, 400);
  assert.match(insufficientStockExchange.error.message, /Existencia insuficiente/);

  const foreignExitExchange = await employee.schema("api").rpc("confirm_exchange", {
    p_business_id: storeC,
    p_request_id: crypto.randomUUID(),
    p_returned_items: [{ product_id: exchangeActiveId, quantity: 1, price_usd: 16.4 }],
    p_exchange_items: [{ product_id: foreignProductId, quantity: 1, price_usd: 30 }],
    p_exchange_rate: 91.2345,
  });
  assert.equal(foreignExitExchange.status, 400);
  assert.match(foreignExitExchange.error.message, /Renglón 1 de salida/);

  const surchargeExchange = await employee.schema("api").rpc("confirm_exchange", {
    p_business_id: storeC,
    p_request_id: crypto.randomUUID(),
    p_returned_items: [{ product_id: exchangeActiveId, quantity: 1, price_usd: 16.4 }],
    p_exchange_items: [{ product_id: exchangeInactiveId, quantity: 1, price_usd: 60, surcharge_usd: 5 }],
    p_exchange_rate: 91.2345,
  });
  assert.equal(surchargeExchange.status, 400);
  assert.match(surchargeExchange.error.message, /campos no admitidos/);

  // 8c. Positive difference exchange by employee delivering inactive product + concurrent retry idempotency.
  const posExchangePayload = {
    p_business_id: storeC,
    p_request_id: crypto.randomUUID(),
    p_returned_items: [
      { product_id: exchangeActiveId, quantity: 1, price_usd: 16.4 },
      { product_id: exchangeActiveId, quantity: 1, price_usd: 16.4 },
      { product_id: exchangeActiveId, quantity: 1, price_usd: 16.4 },
    ],
    p_exchange_items: [{ product_id: exchangeInactiveId, quantity: 1, price_usd: 60 }],
    p_exchange_rate: 91.2345,
    p_notes: "Cambio con diferencia positiva",
  };
  const [posFirst, posRetry] = await Promise.all([
    employee.schema("api").rpc("confirm_exchange", posExchangePayload).single().throwOnError(),
    employee.schema("api").rpc("confirm_exchange", posExchangePayload).single().throwOnError(),
  ]);
  const posReceipt = posFirst.data;
  assert.deepEqual(posRetry.data, posReceipt);
  assert.equal(posReceipt.type, "exchange");
  assert.equal(Number(posReceipt.credit_usd), 49.2);
  assert.equal(Number(posReceipt.credit_ves), 4488.74);
  assert.equal(Number(posReceipt.new_purchase_usd), 60);
  assert.equal(Number(posReceipt.new_purchase_ves), 5474.07);
  assert.equal(Number(posReceipt.difference_usd), 10.8);
  assert.equal(Number(posReceipt.difference_ves), 985.33);
  assert.equal(posReceipt.exchange_items.length, 1);
  assert.equal(posReceipt.exchange_items[0].product_code, `C149-I-${suffix.slice(0, 4)}`);

  const { data: stockAfterPos } = await admin
    .from("products")
    .select("id,stock,active")
    .eq("business_id", storeC)
    .in("id", [exchangeActiveId, exchangeInactiveId])
    .throwOnError();
  assert.deepEqual(
    stockAfterPos.find((p) => p.id === exchangeActiveId),
    { id: exchangeActiveId, stock: 6, active: true },
  );
  assert.deepEqual(
    stockAfterPos.find((p) => p.id === exchangeInactiveId),
    { id: exchangeInactiveId, stock: 1, active: false },
  );

  // 8d. Billed operation = 1 (no surcharge), sales = 0, cash close & dashboard deduct credit once.
  const { data: storeCBilledOps } = await admin
    .schema("api")
    .from("billed_operations")
    .select("operation_kind,counts_as_sale,sale_id,return_id,total_usd,total_ves,surcharge_usd,surcharge_ves")
    .eq("business_id", storeC)
    .throwOnError();
  assert.equal(storeCBilledOps.length, 1);
  assert.deepEqual(storeCBilledOps[0], {
    operation_kind: "exchange",
    counts_as_sale: false,
    sale_id: null,
    return_id: posReceipt.return_id,
    total_usd: 60,
    total_ves: 5474.07,
    surcharge_usd: 0,
    surcharge_ves: 0,
  });

  const { data: storeCSales } = await admin
    .schema("api")
    .from("sales")
    .select("id")
    .eq("business_id", storeC)
    .throwOnError();
  assert.equal(storeCSales.length, 0);

  const { data: storeCSalesSummary } = await admin
    .schema("api")
    .rpc("get_sales_summary", { p_business_id: storeC })
    .single()
    .throwOnError();
  assert.equal(storeCSalesSummary.sales_count, 0);
  assert.equal(Number(storeCSalesSummary.total_usd), 60);
  assert.equal(Number(storeCSalesSummary.total_ves), 5474.07);
  assert.equal(Number(storeCSalesSummary.total_returns_usd), 49.2);
  assert.equal(Number(storeCSalesSummary.total_returns_ves), 4488.74);
  assert.equal(Number(storeCSalesSummary.net_usd), 10.8);
  assert.equal(Number(storeCSalesSummary.net_ves), 985.33);

  const { data: storeCDashboard } = await admin
    .rpc("get_dashboard_daily_metrics", { p_business_id: storeC })
    .single()
    .throwOnError();
  assert.equal(storeCDashboard.billed_operations, 1);
  assert.equal(Number(storeCDashboard.total_billed_usd), 60);
  assert.equal(Number(storeCDashboard.returns_credit_usd), 49.2);
  assert.equal(Number(storeCDashboard.total_produced_usd), 10.8);

  // 8e. Two concurrent exchanges competing for the last unit (stock = 1): exactly one succeeds.
  const [raceEmployee, raceAdmin] = await Promise.all([
    employee.schema("api").rpc("confirm_exchange", {
      p_business_id: storeC,
      p_request_id: crypto.randomUUID(),
      p_returned_items: [{ product_id: exchangeActiveId, quantity: 3, price_usd: 16.4 }],
      p_exchange_items: [{ product_id: exchangeLastUnitId, quantity: 1, price_usd: 49.2 }],
      p_exchange_rate: 91.2345,
      p_notes: "Cambio exacto carrera 1",
    }),
    admin.schema("api").rpc("confirm_exchange", {
      p_business_id: storeC,
      p_request_id: crypto.randomUUID(),
      p_returned_items: [{ product_id: exchangeActiveId, quantity: 3, price_usd: 16.4 }],
      p_exchange_items: [{ product_id: exchangeLastUnitId, quantity: 1, price_usd: 49.2 }],
      p_exchange_rate: 91.2345,
      p_notes: "Cambio exacto carrera 2",
    }),
  ]);
  const raceSuccesses = [raceEmployee, raceAdmin].filter((r) => !r.error);
  const raceFailures = [raceEmployee, raceAdmin].filter((r) => r.error);
  assert.equal(raceSuccesses.length, 1);
  assert.equal(raceFailures.length, 1);
  assert.match(raceFailures[0].error.message, /Existencia insuficiente/);
  assert.equal(Number(raceSuccesses[0].data[0].difference_usd), 0);
  assert.equal(Number(raceSuccesses[0].data[0].difference_ves), 0);

  // 8f. Negative difference exchange by admin (with returns.refund) succeeds.
  const { data: negReceipt } = await admin
    .schema("api")
    .rpc("confirm_exchange", {
      p_business_id: storeC,
      p_request_id: crypto.randomUUID(),
      p_returned_items: [{ product_id: exchangeInactiveId, quantity: 1, price_usd: 60 }],
      p_exchange_items: [
        { product_id: exchangeActiveId, quantity: 1, price_usd: 16.4 },
        { product_id: exchangeActiveId, quantity: 1, price_usd: 16.4 },
        { product_id: exchangeActiveId, quantity: 1, price_usd: 16.4 },
      ],
      p_exchange_rate: 91.2345,
      p_notes: "Cambio con saldo a favor",
    })
    .single()
    .throwOnError();
  assert.equal(Number(negReceipt.difference_usd), -10.8);
  assert.equal(Number(negReceipt.difference_ves), -985.33);
  assert.equal(
    Number(negReceipt.exchange_items.reduce((sum, item) => sum + Number(item.total_ves), 0).toFixed(2)),
    4488.74,
  );

  // 8g. Catalog edit does not alter replay, and revoking business access rejects replay.
  await admin
    .schema("api")
    .rpc("edit_product", {
      p_business_id: storeC,
      p_product_id: exchangeInactiveId,
      p_code: `C149-ED-${suffix.slice(0, 4)}`,
      p_description: "Zapato inactivo editado",
      p_price_usd: 99,
    })
    .throwOnError();

  const { data: posReplayAfterEdit } = await employee
    .schema("api")
    .rpc("confirm_exchange", posExchangePayload)
    .single()
    .throwOnError();
  assert.deepEqual(posReplayAfterEdit, posReceipt);

  const conflictingExchangeRetry = await employee.schema("api").rpc("confirm_exchange", {
    ...posExchangePayload,
    p_notes: "Otra nota",
  });
  assert.equal(conflictingExchangeRetry.status, 400);
  assert.match(conflictingExchangeRetry.error.message, /ya se usó con otro Cambio o Devolución/);

  await fixtures
    .from("user_business_access")
    .delete()
    .eq("user_id", employeeId)
    .eq("business_id", storeC)
    .throwOnError();
  const revokedReplay = await employee.schema("api").rpc("confirm_exchange", posExchangePayload);
  assert.equal(revokedReplay.status, 400);
  assert.match(revokedReplay.error.message, /Negocio inexistente, inactivo o no autorizado/);

  // 9. Delivery lineage and successive exchanges (#150):
  //    Sale(A + multi-price MP) -> Exchange(A->B) -> Exchange(B->C) -> Refund(C),
  //    catalog edits, distinct prices per line, concurrent over-return rejection, and standalone refund.
  await admin
    .from("products")
    .insert([
      {
        id: chainProductAId,
        business_id: storeD,
        code: `T150-A-${suffix.slice(0, 4)}`,
        description: "Zapato cadena A",
        stock: 5,
        price_usd: 30,
        active: true,
      },
      {
        id: chainProductBId,
        business_id: storeD,
        code: `T150-B-${suffix.slice(0, 4)}`,
        description: "Zapato cadena B",
        stock: 5,
        price_usd: 45,
        active: true,
      },
      {
        id: chainProductCId,
        business_id: storeD,
        code: `T150-C-${suffix.slice(0, 4)}`,
        description: "Zapato cadena C",
        stock: 5,
        price_usd: 60,
        active: true,
      },
      {
        id: multiPriceProductId,
        business_id: storeD,
        code: `T150-M-${suffix.slice(0, 4)}`,
        description: "Zapato multiprecio 150",
        stock: 6,
        price_usd: 20,
        active: true,
      },
    ])
    .throwOnError();

  const { data: originSale } = await employee
    .schema("api")
    .rpc("confirm_sale", {
      p_business_id: storeD,
      p_request_id: crypto.randomUUID(),
      p_lines: [
        { product_id: chainProductAId, quantity: 1, price_usd: 30 },
        { product_id: multiPriceProductId, quantity: 2, price_usd: 20 },
        { product_id: multiPriceProductId, quantity: 1, price_usd: 28.5 },
      ],
      p_exchange_rate: 91.2345,
    })
    .single()
    .throwOnError();

  const saleLineA = originSale.lines[0];
  const saleLineMp1 = originSale.lines[1];
  const saleLineMp2 = originSale.lines[2];

  // Edit catalog BEFORE returns to prove delivered prices & codes are preserved.
  await admin
    .schema("api")
    .rpc("edit_product", {
      p_business_id: storeD,
      p_product_id: chainProductAId,
      p_code: `T150-A2-${suffix.slice(0, 3)}`,
      p_description: "Zapato cadena A editado",
      p_price_usd: 99,
    })
    .throwOnError();

  await admin
    .schema("api")
    .rpc("edit_product", {
      p_business_id: storeD,
      p_product_id: multiPriceProductId,
      p_code: `T150-M2-${suffix.slice(0, 3)}`,
      p_description: "Zapato multiprecio editado",
      p_price_usd: 88,
    })
    .throwOnError();

  // Exchange 1: A -> B referencing saleLineA (price resolved from delivery = $30).
  const { data: exchange1 } = await employee
    .schema("api")
    .rpc("confirm_exchange", {
      p_business_id: storeD,
      p_request_id: crypto.randomUUID(),
      p_returned_items: [{ product_id: chainProductAId, quantity: 1, origin_transaction_id: saleLineA.id }],
      p_exchange_items: [{ product_id: chainProductBId, quantity: 1, price_usd: 45 }],
      p_exchange_rate: 91.2345,
      p_notes: "Cambio A por B",
    })
    .single()
    .throwOnError();
  assert.equal(exchange1.origin_sale_id, originSale.sale_id);
  assert.equal(Number(exchange1.credit_usd), 30);
  assert.equal(exchange1.returned_items[0].origin_transaction_id, saleLineA.id);
  assert.equal(exchange1.returned_items[0].origin_delivery_kind, "sale");
  assert.equal(exchange1.returned_items[0].product_code, `T150-A-${suffix.slice(0, 4)}`);

  const deliveryB = exchange1.exchange_items[0];

  // Exchange 2: B -> C referencing deliveryB from Exchange 1.
  const { data: exchange2 } = await employee
    .schema("api")
    .rpc("confirm_exchange", {
      p_business_id: storeD,
      p_request_id: crypto.randomUUID(),
      p_returned_items: [
        { product_id: chainProductBId, quantity: 1, price_usd: 45, origin_transaction_id: deliveryB.id },
      ],
      p_exchange_items: [{ product_id: chainProductCId, quantity: 1, price_usd: 60 }],
      p_exchange_rate: 91.2345,
      p_notes: "Cambio B por C",
    })
    .single()
    .throwOnError();
  assert.equal(exchange2.origin_sale_id, null);
  assert.equal(Number(exchange2.credit_usd), 45);
  assert.equal(exchange2.returned_items[0].origin_transaction_id, deliveryB.id);
  assert.equal(exchange2.returned_items[0].origin_delivery_kind, "exchange");
  assert.equal(exchange2.returned_items[0].origin_return_id, exchange1.return_id);

  const deliveryC = exchange2.exchange_items[0];

  // Refund 3: returns C referencing deliveryC from Exchange 2.
  const { data: refund3 } = await admin
    .schema("api")
    .rpc("confirm_standalone_refund", {
      p_business_id: storeD,
      p_request_id: crypto.randomUUID(),
      p_returned_items: [
        { product_id: chainProductCId, quantity: 1, price_usd: 60, origin_transaction_id: deliveryC.id },
      ],
      p_exchange_rate: 91.2345,
      p_notes: "Devolución C",
    })
    .single()
    .throwOnError();
  assert.equal(refund3.origin_sale_id, null);
  assert.equal(Number(refund3.credit_usd), 60);
  assert.equal(refund3.returned_items[0].origin_transaction_id, deliveryC.id);
  assert.equal(refund3.returned_items[0].origin_delivery_kind, "exchange");
  assert.equal(refund3.returned_items[0].origin_return_id, exchange2.return_id);

  // Verify NO fake sales were created: 1 Sale, 3 Billed Ops (Sale + E1 + E2).
  const { data: storeDSales } = await admin
    .schema("api")
    .from("sales")
    .select("sale_id,origin_return_id")
    .eq("business_id", storeD)
    .throwOnError();
  assert.equal(storeDSales.length, 1);
  assert.equal(storeDSales[0].sale_id, originSale.sale_id);
  assert.equal(storeDSales[0].origin_return_id, exchange1.return_id);

  const { data: storeDBilledOps } = await admin
    .schema("api")
    .from("billed_operations")
    .select("operation_kind")
    .eq("business_id", storeD)
    .throwOnError();
  assert.equal(storeDBilledOps.length, 3);

  // Verify PostgREST embed used by returnsService.getAll resolves origin_transaction & subsequent_return_items.
  const { data: embeddedReturns } = await admin
    .from("returns")
    .select(
      `id,
       return_items(id, origin_transaction_id, origin_transaction:transactions!return_items_business_origin_transaction_product_fkey(id, sale_id, return_id, price_usd)),
       transactions(id, subsequent_return_items:return_items!return_items_business_origin_transaction_product_fkey(id, return_id, quantity))`,
    )
    .eq("business_id", storeD)
    .in("id", [exchange1.return_id, exchange2.return_id, refund3.return_id])
    .throwOnError();
  const embeddedE1 = embeddedReturns.find((r) => r.id === exchange1.return_id);
  const embeddedR3 = embeddedReturns.find((r) => r.id === refund3.return_id);
  assert.equal(embeddedE1.return_items[0].origin_transaction.sale_id, originSale.sale_id);
  assert.equal(embeddedE1.transactions[0].subsequent_return_items[0].return_id, exchange2.return_id);
  assert.equal(embeddedR3.return_items[0].origin_transaction.return_id, exchange2.return_id);

  // Reject stale edited catalog price on linked return, then return 1 from $20 line and 1 from $28.50 line.
  const stalePriceReject = await admin.schema("api").rpc("confirm_standalone_refund", {
    p_business_id: storeD,
    p_request_id: crypto.randomUUID(),
    p_returned_items: [
      { product_id: multiPriceProductId, quantity: 1, price_usd: 88, origin_transaction_id: saleLineMp1.id },
    ],
    p_exchange_rate: 91.2345,
  });
  assert.equal(stalePriceReject.status, 400);
  assert.match(stalePriceReject.error.message, /El precio unitario no coincide con la entrega de origen/);

  const { data: mpPartialRefund } = await admin
    .schema("api")
    .rpc("confirm_standalone_refund", {
      p_business_id: storeD,
      p_request_id: crypto.randomUUID(),
      p_returned_items: [
        { product_id: multiPriceProductId, quantity: 1, price_usd: 20, origin_transaction_id: saleLineMp1.id },
        { product_id: multiPriceProductId, quantity: 1, price_usd: 28.5, origin_transaction_id: saleLineMp2.id },
      ],
      p_exchange_rate: 91.2345,
    })
    .single()
    .throwOnError();
  assert.equal(Number(mpPartialRefund.credit_usd), 48.5);

  // Concurrent confirmations competing for the LAST remaining unit (1 of 2) of saleLineMp1: exactly 1 wins.
  const [raceOrigin1, raceOrigin2] = await Promise.all([
    admin.schema("api").rpc("confirm_standalone_refund", {
      p_business_id: storeD,
      p_request_id: crypto.randomUUID(),
      p_returned_items: [
        { product_id: multiPriceProductId, quantity: 1, price_usd: 20, origin_transaction_id: saleLineMp1.id },
      ],
      p_exchange_rate: 91.2345,
      p_notes: "Carrera origen 1",
    }),
    admin.schema("api").rpc("confirm_standalone_refund", {
      p_business_id: storeD,
      p_request_id: crypto.randomUUID(),
      p_returned_items: [
        { product_id: multiPriceProductId, quantity: 1, price_usd: 20, origin_transaction_id: saleLineMp1.id },
      ],
      p_exchange_rate: 91.2345,
      p_notes: "Carrera origen 2",
    }),
  ]);
  const originRaceWins = [raceOrigin1, raceOrigin2].filter((r) => !r.error);
  const originRaceLosses = [raceOrigin1, raceOrigin2].filter((r) => r.error);
  assert.equal(originRaceWins.length, 1);
  assert.equal(originRaceLosses.length, 1);
  assert.match(originRaceLosses[0].error.message, /excede las unidades disponibles/);

  const { data: mpDeliveriesAfterRace } = await admin
    .schema("api")
    .from("returnable_deliveries")
    .select("id,delivered_quantity,returned_quantity,available_quantity,price_usd")
    .eq("business_id", storeD)
    .eq("sale_id", originSale.sale_id)
    .order("line_number", { ascending: true })
    .throwOnError();
  assert.deepEqual(
    mpDeliveriesAfterRace.map((d) => [
      d.delivered_quantity,
      d.returned_quantity,
      d.available_quantity,
      Number(d.price_usd),
    ]),
    [
      [1, 1, 0, 30],
      [2, 2, 0, 20],
      [1, 1, 0, 28.5],
    ],
  );

  // Standalone refund without origin_transaction_id still works alongside linked returns.
  const { data: standaloneStoreD } = await admin
    .schema("api")
    .rpc("confirm_standalone_refund", {
      p_business_id: storeD,
      p_request_id: crypto.randomUUID(),
      p_returned_items: [{ product_id: chainProductAId, quantity: 1, price_usd: 99 }],
      p_exchange_rate: 91.2345,
      p_notes: "Independiente sin origen",
    })
    .single()
    .throwOnError();
  assert.equal(standaloneStoreD.origin_sale_id, null);
  assert.equal(standaloneStoreD.returned_items[0].origin_transaction_id, null);
} finally {
  const allStores = [storeA, storeB, storeC, storeD];
  await fixtures.from("user_business_access").delete().eq("user_id", employeeId);
  await fixtures.from("return_items").delete().in("business_id", allStores);
  await fixtures.from("transactions").delete().in("business_id", allStores);
  await fixtures.from("returns").delete().in("business_id", allStores);
  await fixtures.from("sales").delete().in("business_id", allStores);
  await fixtures.from("inventory_movements").delete().in("business_id", allStores);
  await fixtures.from("products").delete().in("business_id", allStores);
  await fixtures.from("businesses").delete().in("id", allStores);
  await fixtures.auth.admin.deleteUser(employeeId);
}
