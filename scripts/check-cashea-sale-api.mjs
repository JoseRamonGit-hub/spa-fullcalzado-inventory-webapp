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

function caracasToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Caracas",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

const suffix = crypto.randomUUID().slice(0, 8);
const storeA = crypto.randomUUID();
const storeB = crypto.randomUUID();
const storeSurcharge = crypto.randomUUID();
const storeCoupon = crypto.randomUUID();
const storeDiscrepancy = crypto.randomUUID();

const precisionProductId = crypto.randomUUID();
const lowStockProductId = crypto.randomUUID();
const lastUnitProductId = crypto.randomUUID();
const storeBProductId = crypto.randomUUID();
const surchargeProductOneId = crypto.randomUUID();
const surchargeProductTwoId = crypto.randomUUID();
const couponProductId = crypto.randomUUID();
const discrepancyProductId = crypto.randomUUID();

const employeeOneCredentials = { email: `cashea152-emp1-${suffix}@example.com`, password: crypto.randomUUID() };
const employeeTwoCredentials = { email: `cashea152-emp2-${suffix}@example.com`, password: crypto.randomUUID() };

const anonymousApi = anonymousClient.schema("api");
assert.equal(
  (
    await anonymousApi.rpc("confirm_cashea_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: precisionProductId, quantity: 1, price_usd: 16.4 }],
      p_exchange_rate: 91.2345,
      p_cashea: {
        order_number: `ANON-${suffix}`,
        invoice_number: "F-ANON",
        total_usd: 16.4,
        paid_today_usd: 6.56,
        financed_usd: 9.84,
      },
      p_surcharge_usd: 0,
    })
  ).status,
  401,
  "anon must receive 401 from api.confirm_cashea_sale",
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

const allStores = [storeA, storeB, storeSurcharge, storeCoupon, storeDiscrepancy];

try {
  await fixtures
    .from("businesses")
    .insert([
      { id: storeA, name: `Cashea 152 A ${suffix}`, slug: `cashea-152-a-${suffix}`, is_active: true },
      { id: storeB, name: `Cashea 152 B ${suffix}`, slug: `cashea-152-b-${suffix}`, is_active: true },
      { id: storeSurcharge, name: `Cashea 152 Rec ${suffix}`, slug: `cashea-152-rec-${suffix}`, is_active: true },
      { id: storeCoupon, name: `Cashea 152 Cup ${suffix}`, slug: `cashea-152-cup-${suffix}`, is_active: true },
      { id: storeDiscrepancy, name: `Cashea 152 Disc ${suffix}`, slug: `cashea-152-disc-${suffix}`, is_active: true },
    ])
    .throwOnError();

  await fixtures
    .from("user_business_access")
    .insert([
      { user_id: employeeOneId, business_id: storeA },
      { user_id: employeeTwoId, business_id: storeA },
      { user_id: employeeOneId, business_id: storeSurcharge },
      { user_id: employeeOneId, business_id: storeCoupon },
      { user_id: employeeOneId, business_id: storeDiscrepancy },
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

  // Internal domain schemas/RPCs must not be exposed by PostgREST
  for (const [schema, fn] of [
    ["cashea", "create_order_for_sale"],
    ["cashea", "order_ves_breakdown"],
    ["sales", "confirm_cashea_sale"],
  ]) {
    const response = await fetch(`${API_URL}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: {
        apikey: PUBLISHABLE_KEY,
        Authorization: `Bearer ${employeeOneSession.session.access_token}`,
        "Content-Type": "application/json",
        "Content-Profile": schema,
      },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 406, `internal ${schema}.${fn} must not be exposed by PostgREST`);
  }

  await adminClient
    .from("products")
    .insert([
      {
        id: precisionProductId,
        business_id: storeA,
        code: `C152-1640-${suffix.slice(0, 4)}`,
        description: "Calzado precisión 16.40",
        stock: 20,
        price_usd: 16.4,
        active: true,
      },
      {
        id: lowStockProductId,
        business_id: storeA,
        code: `C152-LOW-${suffix.slice(0, 4)}`,
        description: "Calzado stock bajo",
        stock: 1,
        price_usd: 30,
        active: true,
      },
      {
        id: lastUnitProductId,
        business_id: storeA,
        code: `C152-LAST-${suffix.slice(0, 4)}`,
        description: "Último par Cashea",
        stock: 1,
        price_usd: 45,
        active: true,
      },
      {
        id: storeBProductId,
        business_id: storeB,
        code: `C152-B1-${suffix.slice(0, 4)}`,
        description: "Producto tienda B",
        stock: 10,
        price_usd: 50,
        active: true,
      },
      {
        id: surchargeProductOneId,
        business_id: storeSurcharge,
        code: `C152-S1-${suffix.slice(0, 4)}`,
        description: "Bota cuero",
        stock: 10,
        price_usd: 50,
        active: true,
      },
      {
        id: surchargeProductTwoId,
        business_id: storeSurcharge,
        code: `C152-S2-${suffix.slice(0, 4)}`,
        description: "Sandalia clásica",
        stock: 10,
        price_usd: 39,
        active: true,
      },
      {
        id: couponProductId,
        business_id: storeCoupon,
        code: `C152-CP-${suffix.slice(0, 4)}`,
        description: "Botín cupón",
        stock: 10,
        price_usd: 89,
        active: true,
      },
      {
        id: discrepancyProductId,
        business_id: storeDiscrepancy,
        code: `C152-DS-${suffix.slice(0, 4)}`,
        description: "Zapato discrepancia",
        stock: 10,
        price_usd: 89,
        active: true,
      },
    ])
    .throwOnError();

  // 1. Authorization & cross-business isolation
  const unauthorizedBiz = await employeeOneApi.rpc("confirm_cashea_sale", {
    p_business_id: storeB,
    p_request_id: crypto.randomUUID(),
    p_lines: [{ product_id: storeBProductId, quantity: 1, price_usd: 50 }],
    p_exchange_rate: 91.2345,
    p_cashea: {
      order_number: `B-UNAUTH-${suffix}`,
      invoice_number: "F-B",
      total_usd: 50,
      paid_today_usd: 20,
      financed_usd: 30,
    },
    p_surcharge_usd: 0,
  });
  assert.equal(unauthorizedBiz.error?.message, "Negocio inexistente, inactivo o no autorizado");

  const crossStoreProduct = await employeeOneApi.rpc("confirm_cashea_sale", {
    p_business_id: storeA,
    p_request_id: crypto.randomUUID(),
    p_lines: [
      { product_id: precisionProductId, quantity: 1, price_usd: 16.4 },
      { product_id: storeBProductId, quantity: 1, price_usd: 50 },
    ],
    p_exchange_rate: 91.2345,
    p_cashea: {
      order_number: `CROSS-${suffix}`,
      invoice_number: "F-CROSS",
      total_usd: 66.4,
      paid_today_usd: 26.4,
      financed_usd: 40,
    },
    p_surcharge_usd: 0,
  });
  assert.equal(crossStoreProduct.error?.message, "Producto inexistente o perteneciente a otro negocio");

  // 2. Compare Ordinary Sale vs Cashea Sale at 91.2345 Bs/USD (3 x $16.40 grouped & split)
  const { data: ordinaryRows } = await employeeOneApi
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

  const splitCasheaRequestId = crypto.randomUUID();
  const splitCasheaArgs = {
    p_business_id: storeA,
    p_request_id: splitCasheaRequestId,
    p_lines: [
      { product_id: precisionProductId, quantity: 1, price_usd: 16.4 },
      { product_id: precisionProductId, quantity: 1, price_usd: 16.4 },
      { product_id: precisionProductId, quantity: 1, price_usd: 16.4 },
    ],
    p_exchange_rate: 91.2345,
    p_cashea: {
      order_number: `C152-SPLIT-${suffix}`,
      invoice_number: "F-SPLIT",
      total_usd: 49.2,
      paid_today_usd: 19.68,
      financed_usd: 29.52,
    },
    p_surcharge_usd: 0,
  };

  // Concurrent identical retries must return the exact same receipt without duplicating effects
  const [casheaSplit, casheaSplitReplay] = await Promise.all([
    employeeOneApi.rpc("confirm_cashea_sale", splitCasheaArgs).throwOnError(),
    employeeOneApi.rpc("confirm_cashea_sale", splitCasheaArgs).throwOnError(),
  ]);
  assert.deepEqual(casheaSplitReplay.data, casheaSplit.data);

  const ord = ordinaryRows[0];
  const cash = casheaSplit.data[0];
  assert.equal(cash.total_usd, ord.total_usd);
  assert.equal(cash.total_ves, ord.total_ves);
  assert.equal(cash.products_total_usd, ord.products_total_usd);
  assert.equal(cash.products_total_ves, ord.products_total_ves);
  assert.equal(cash.total_usd, 49.2);
  assert.equal(cash.total_ves, 4488.74);
  assert.deepEqual(
    cash.lines.map((line) => line.total_ves),
    [1496.25, 1496.25, 1496.24],
  );
  assert.equal(cash.cashea_order.paid_today_usd, 19.68);
  assert.equal(cash.cashea_order.paid_today_ves, 1795.49);
  assert.equal(cash.cashea_order.receivable_usd, 29.52);
  assert.equal(cash.cashea_order.receivable_ves, 2693.25);
  assert.equal(cash.cashea_order.is_squared, true);

  // Verify grouped 1-line Cashea sale produces identical commercial & VES breakdown
  const { data: casheaGroupedRows } = await employeeOneApi
    .rpc("confirm_cashea_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: precisionProductId, quantity: 3, price_usd: 16.4 }],
      p_exchange_rate: 91.2345,
      p_cashea: {
        order_number: `C152-GRP-${suffix}`,
        invoice_number: "F-GRP",
        total_usd: 49.2,
        paid_today_usd: 19.68,
        financed_usd: 29.52,
      },
      p_surcharge_usd: 0,
    })
    .throwOnError();
  assert.equal(casheaGroupedRows[0].total_usd, 49.2);
  assert.equal(casheaGroupedRows[0].total_ves, 4488.74);
  assert.equal(casheaGroupedRows[0].cashea_order.paid_today_ves, 1795.49);
  assert.equal(casheaGroupedRows[0].cashea_order.receivable_ves, 2693.25);

  // Verify summaries & cash close orders reflect exact VES breakdown
  const { data: storeASummary } = await employeeOneApi
    .rpc("get_sales_summary", { p_business_id: storeA })
    .throwOnError();
  // 1 ordinary ($49.20 / 4488.74) + 2 Cashea ($49.20 / 4488.74 each, recv $29.52 / 2693.25 each)
  assert.equal(storeASummary[0].sales_count, 3);
  assert.equal(storeASummary[0].total_usd, 147.6);
  assert.equal(storeASummary[0].total_ves, 13466.22);
  assert.equal(storeASummary[0].cashea_receivable_usd, 59.04);
  assert.equal(storeASummary[0].cashea_receivable_ves, 5386.5);
  assert.equal(storeASummary[0].net_usd, 88.56);
  assert.equal(storeASummary[0].net_ves, 8079.72);

  const { data: closeOrders } = await employeeOneApi
    .rpc("get_cashea_orders_for_cash_close", { p_business_id: storeA, p_date: caracasToday() })
    .throwOnError();
  assert.equal(closeOrders.length, 2);
  for (const order of closeOrders) {
    assert.equal(order.paid_today_ves, 1795.49);
    assert.equal(order.receivable_ves, 2693.25);
  }

  // 3. Rollback on duplicate order number AND insufficient stock
  const stockBeforeRollbacks = 20 - 9; // 3 ordinary + 3 split Cashea + 3 grouped Cashea = 11
  const dupOrderResult = await employeeOneApi.rpc("confirm_cashea_sale", {
    p_business_id: storeA,
    p_request_id: crypto.randomUUID(),
    p_lines: [{ product_id: precisionProductId, quantity: 1, price_usd: 16.4 }],
    p_exchange_rate: 91.2345,
    p_cashea: {
      order_number: `C152-SPLIT-${suffix}`,
      invoice_number: "F-DUP",
      total_usd: 16.4,
      paid_today_usd: 6.56,
      financed_usd: 9.84,
    },
    p_surcharge_usd: 0,
  });
  assert.equal(dupOrderResult.error?.message, "Ya existe una Orden Cashea con ese número en este negocio");

  const lowStockResult = await employeeOneApi.rpc("confirm_cashea_sale", {
    p_business_id: storeA,
    p_request_id: crypto.randomUUID(),
    p_lines: [
      { product_id: precisionProductId, quantity: 2, price_usd: 16.4 },
      { product_id: lowStockProductId, quantity: 5, price_usd: 30 },
    ],
    p_exchange_rate: 91.2345,
    p_cashea: {
      order_number: `C152-LOW-${suffix}`,
      invoice_number: "F-LOW",
      total_usd: 182.8,
      paid_today_usd: 82.8,
      financed_usd: 100,
    },
    p_surcharge_usd: 0,
  });
  assert.match(lowStockResult.error?.message ?? "", /Existencia insuficiente/);

  const { data: precisionAfterRollbacks } = await fixtures
    .from("products")
    .select("stock")
    .eq("id", precisionProductId)
    .single()
    .throwOnError();
  assert.equal(precisionAfterRollbacks.stock, stockBeforeRollbacks);

  // Conflicting payload on same request_id rejected
  const conflictReplay = await employeeOneApi.rpc("confirm_cashea_sale", {
    ...splitCasheaArgs,
    p_surcharge_usd: 1,
  });
  assert.equal(conflictReplay.error?.message, "La clave de confirmación ya se usó con otra Venta.");

  // 4. Commercial surcharge recognized ONCE ($89 + $1 = $90 at 91.2345 -> 8211.11 Bs.)
  const { data: surchargeRows } = await employeeOneApi
    .rpc("confirm_cashea_sale", {
      p_business_id: storeSurcharge,
      p_request_id: crypto.randomUUID(),
      p_lines: [
        { product_id: surchargeProductOneId, quantity: 1, price_usd: 50 },
        { product_id: surchargeProductTwoId, quantity: 1, price_usd: 39 },
      ],
      p_exchange_rate: 91.2345,
      p_cashea: {
        order_number: `C152-SURCH-${suffix}`,
        invoice_number: "F-SURCH",
        total_usd: 90,
        paid_today_usd: 36,
        financed_usd: 54,
      },
      p_surcharge_usd: 1,
    })
    .throwOnError();
  assert.equal(surchargeRows[0].products_total_usd, 89);
  assert.equal(surchargeRows[0].surcharge_usd, 1);
  assert.equal(surchargeRows[0].total_usd, 90);
  assert.equal(surchargeRows[0].total_ves, 8211.11);
  assert.equal(surchargeRows[0].cashea_order.paid_today_ves, 3284.44);
  assert.equal(surchargeRows[0].cashea_order.receivable_ves, 4926.67);

  const { data: surchargeSummary } = await employeeOneApi
    .rpc("get_sales_summary", { p_business_id: storeSurcharge })
    .throwOnError();
  assert.equal(surchargeSummary[0].total_usd, 90);
  assert.equal(surchargeSummary[0].total_ves, 8211.11);
  assert.equal(surchargeSummary[0].cashea_receivable_usd, 54);
  assert.equal(surchargeSummary[0].cashea_receivable_ves, 4926.67);
  assert.equal(surchargeSummary[0].net_usd, 36);
  assert.equal(surchargeSummary[0].net_ves, 3284.44);

  const { data: surchargeDashboard } = await adminClient
    .rpc("get_dashboard_sales_period", { p_business_id: storeSurcharge, p_period: "today" })
    .throwOnError();
  assert.equal(surchargeDashboard[0].current_total_usd, 90);
  assert.equal(surchargeDashboard[0].average_ticket_usd, 90);

  const { data: surchargeTopProducts } = await adminClient
    .rpc("get_dashboard_top_products", { p_business_id: storeSurcharge, p_period: "today", p_rank_by: "gross_usd" })
    .throwOnError();
  assert.equal(
    surchargeTopProducts.reduce((sum, row) => sum + Number(row.gross_usd), 0),
    89,
  );

  // 5. Coupon + Financing reduce Total producido and remain differentiated
  const { data: couponRows } = await employeeOneApi
    .rpc("confirm_cashea_sale", {
      p_business_id: storeCoupon,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: couponProductId, quantity: 1, price_usd: 89 }],
      p_exchange_rate: 91.2345,
      p_cashea: {
        order_number: `C152-COUP-${suffix}`,
        invoice_number: "F-COUP",
        total_usd: 89,
        paid_today_usd: 31.6,
        financed_usd: 53.4,
        coupon_usd: 10,
        initial_coupon_usd: 4,
      },
      p_surcharge_usd: 0,
    })
    .throwOnError();
  assert.equal(couponRows[0].cashea_order.financed_usd, 53.4);
  assert.equal(couponRows[0].cashea_order.initial_coupon_usd, 4);
  assert.equal(couponRows[0].cashea_order.receivable_usd, 57.4);
  assert.equal(couponRows[0].cashea_order.paid_today_ves, 2883.01);
  assert.equal(couponRows[0].cashea_order.receivable_ves, 5236.86);

  const { data: couponSummary } = await employeeOneApi
    .rpc("get_sales_summary", { p_business_id: storeCoupon })
    .throwOnError();
  assert.equal(couponSummary[0].cashea_receivable_usd, 57.4);
  assert.equal(couponSummary[0].net_usd, 31.6);

  const { data: couponReceivable } = await employeeOneApi
    .rpc("get_cashea_receivable_summary", { p_business_id: storeCoupon })
    .throwOnError();
  assert.equal(couponReceivable[0].financed_usd, 53.4);
  assert.equal(couponReceivable[0].initial_coupon_usd, 4);
  assert.equal(couponReceivable[0].receivable_usd, 57.4);

  // 6. Commercial USD discrepancy ($89 sale vs $90 order) never absorbed into receivable_ves
  const { data: discrepancyRows } = await employeeOneApi
    .rpc("confirm_cashea_sale", {
      p_business_id: storeDiscrepancy,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: discrepancyProductId, quantity: 1, price_usd: 89 }],
      p_exchange_rate: 91.2345,
      p_cashea: {
        order_number: `C152-DISC-${suffix}`,
        invoice_number: "F-DISC",
        total_usd: 90,
        paid_today_usd: 36,
        financed_usd: 54,
      },
      p_surcharge_usd: 0,
    })
    .throwOnError();
  assert.equal(discrepancyRows[0].total_usd, 89);
  assert.equal(discrepancyRows[0].total_ves, 8119.87);
  assert.equal(discrepancyRows[0].cashea_order.is_squared, false);
  assert.equal(discrepancyRows[0].cashea_order.paid_today_ves, 3284.44);
  assert.equal(discrepancyRows[0].cashea_order.receivable_ves, 4926.66);

  // 7. Real concurrency on last unit produces 1 Cashea sale and 0 negative stock
  const [raceOne, raceTwo] = await Promise.all([
    employeeOneApi.rpc("confirm_cashea_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: lastUnitProductId, quantity: 1, price_usd: 45 }],
      p_exchange_rate: 91.2345,
      p_cashea: {
        order_number: `C152-RACE-1-${suffix}`,
        invoice_number: "F-R1",
        total_usd: 45,
        paid_today_usd: 18,
        financed_usd: 27,
      },
      p_surcharge_usd: 0,
    }),
    employeeTwoApi.rpc("confirm_cashea_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: lastUnitProductId, quantity: 1, price_usd: 45 }],
      p_exchange_rate: 91.2345,
      p_cashea: {
        order_number: `C152-RACE-2-${suffix}`,
        invoice_number: "F-R2",
        total_usd: 45,
        paid_today_usd: 18,
        financed_usd: 27,
      },
      p_surcharge_usd: 0,
    }),
  ]);
  const raceSuccesses = [raceOne, raceTwo].filter((r) => !r.error);
  const raceFailures = [raceOne, raceTwo].filter((r) => r.error);
  assert.equal(raceSuccesses.length, 1);
  assert.equal(raceFailures.length, 1);
  assert.match(raceFailures[0].error.message, /Existencia insuficiente/);

  const { data: lastUnitAfterRace } = await fixtures
    .from("products")
    .select("stock")
    .eq("id", lastUnitProductId)
    .single()
    .throwOnError();
  assert.equal(lastUnitAfterRace.stock, 0);

  // 8. Permission revocation blocks both replay and new confirmations immediately
  await fixtures
    .from("user_business_access")
    .delete()
    .match({ user_id: employeeOneId, business_id: storeA })
    .throwOnError();
  const revokedReplay = await employeeOneApi.rpc("confirm_cashea_sale", splitCasheaArgs);
  assert.equal(revokedReplay.error?.message, "Negocio inexistente, inactivo o no autorizado");

  await fixtures.from("users").update({ is_active: false }).eq("id", employeeOneId).throwOnError();
  const inactiveUserAttempt = await employeeOneApi.rpc("confirm_cashea_sale", {
    p_business_id: storeSurcharge,
    p_request_id: crypto.randomUUID(),
    p_lines: [{ product_id: surchargeProductOneId, quantity: 1, price_usd: 50 }],
    p_exchange_rate: 91.2345,
    p_cashea: {
      order_number: `C152-INACT-U-${suffix}`,
      invoice_number: "F-IU",
      total_usd: 50,
      paid_today_usd: 20,
      financed_usd: 30,
    },
    p_surcharge_usd: 0,
  });
  assert.equal(inactiveUserAttempt.error?.message, "Rol sin permisos operativos");

  // Suppress unused variable warning while ensuring admin can still read storeA
  const { data: adminSales } = await adminApi.from("sales").select("sale_id").eq("business_id", storeA).throwOnError();
  assert.ok(adminSales.length >= 3);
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
    await fixtures.from(table).delete().in("business_id", allStores);
  }
  await fixtures.from("businesses").delete().in("id", allStores);
  await fixtures.auth.admin.deleteUser(employeeOneId);
  await fixtures.auth.admin.deleteUser(employeeTwoId);
}

console.log("Cashea sale public API checks passed.");
