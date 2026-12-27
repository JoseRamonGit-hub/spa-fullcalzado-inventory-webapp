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
const storeInactive = crypto.randomUUID();
const productA = crypto.randomUUID();
const productB = crypto.randomUUID();
const credentials = { email: `cashea-api-${suffix}@example.com`, password: crypto.randomUUID() };
const PAGE_SIZE = 1000;

function caracasToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas" }).format(new Date());
}

function shiftDate(isoDate, deltaDays) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return shifted.toISOString().slice(0, 10);
}

async function readAll(buildQuery) {
  const rows = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data } = await buildQuery()
      .range(offset, offset + PAGE_SIZE - 1)
      .throwOnError();
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

const anonApi = anonClient.schema("api");
assert.equal((await anonApi.from("cashea_orders").select("id")).status, 401);
assert.equal((await anonApi.from("cashea_commercial_orders").select("id")).status, 401);
assert.equal(
  (await anonApi.rpc("get_cashea_order_detail", { p_business_id: storeA, p_order_id: crypto.randomUUID() })).status,
  401,
);
assert.equal(
  (await anonApi.rpc("get_cashea_orders_for_cash_close", { p_business_id: storeA, p_date: caracasToday() })).status,
  401,
);
assert.equal((await anonApi.rpc("get_cashea_receivable_summary", { p_business_id: storeA })).status, 401);
assert.equal((await anonApi.rpc("get_cashea_collection_status", { p_business_id: storeA })).status, 401);
assert.equal((await anonApi.rpc("get_cashea_settings", { p_business_id: storeA })).status, 401);
assert.equal(
  (
    await anonApi.rpc("update_cashea_settings", {
      p_business_id: storeA,
      p_service_fee_pct: 5,
      p_advance_fee_pct: 3,
    })
  ).status,
  401,
);

const { data: createdUser, error: userError } = await fixtures.auth.admin.createUser({
  ...credentials,
  email_confirm: true,
});
assert.ifError(userError);
const employeeId = createdUser.user.id;

try {
  await fixtures
    .from("businesses")
    .insert([
      { id: storeA, name: `Cashea API A ${suffix}`, slug: `cashea-api-a-${suffix}`, is_active: true },
      { id: storeB, name: `Cashea API B ${suffix}`, slug: `cashea-api-b-${suffix}`, is_active: true },
      { id: storeInactive, name: `Cashea API Off ${suffix}`, slug: `cashea-api-off-${suffix}`, is_active: false },
    ])
    .throwOnError();

  const assignmentA = { user_id: employeeId, business_id: storeA };
  await fixtures
    .from("user_business_access")
    .insert([assignmentA, { user_id: employeeId, business_id: storeInactive }])
    .throwOnError();

  assert.ifError((await employee.auth.signInWithPassword(credentials)).error);
  assert.ifError((await admin.auth.signInWithPassword({ email: "maria@tienda.com", password: "password123" })).error);
  const { data: adminProfile } = await fixtures
    .from("users")
    .select("id,fullname")
    .eq("email", "maria@tienda.com")
    .single()
    .throwOnError();

  const today = caracasToday();
  const yesterday = shiftDate(today, -1);

  await admin
    .from("exchange_rates")
    .insert([
      { business_id: storeA, rate: 80, source: "manual", updated_by: adminProfile.id },
      { business_id: storeB, rate: 80, source: "manual", updated_by: adminProfile.id },
    ])
    .throwOnError();

  await admin
    .from("products")
    .insert([
      {
        id: productA,
        business_id: storeA,
        code: `C151-A-${suffix.slice(0, 4)}`,
        description: "Zapato Cashea 151 A",
        stock: 2000,
        price_usd: 89,
        active: true,
      },
      {
        id: productB,
        business_id: storeB,
        code: `C151-B-${suffix.slice(0, 4)}`,
        description: "Zapato Cashea 151 B",
        stock: 50,
        price_usd: 50,
        active: true,
      },
    ])
    .throwOnError();

  // Create real Cashea sales via RPCs
  // 1. Pending with initial coupon: $53.40 financed + $4.00 initial coupon = $57.40 receivable, $2.14 advance discount, $51.20 net
  const { data: salePendingId } = await employee
    .rpc("create_cashea_sale", {
      p_business_id: storeA,
      p_items: [{ product_id: productA, quantity: 1, price_usd: 89, price_ves: 7120 }],
      p_exchange_rate: 80,
      p_cashea: {
        order_number: `PEND-COUPON-${suffix}`,
        invoice_number: "FAC-101",
        total_usd: 89,
        paid_today_usd: 31.6,
        financed_usd: 53.4,
        coupon_usd: 10,
        initial_coupon_usd: 4,
      },
    })
    .throwOnError();

  // 2. Order that gets adjusted, collected, reverted, and collected again via another business's report
  const { data: saleCollectedId } = await employee
    .rpc("create_cashea_sale", {
      p_business_id: storeA,
      p_items: [{ product_id: productA, quantity: 1, price_usd: 50, price_ves: 4000 }],
      p_exchange_rate: 80,
      p_cashea: {
        order_number: `OLD-COL-${suffix}`,
        invoice_number: "FAC-000",
        total_usd: 50,
        paid_today_usd: 20,
        financed_usd: 30,
      },
    })
    .throwOnError();

  // 3. Order voided by customer_return (same day)
  const { data: saleVoidReturnId } = await employee
    .rpc("create_cashea_sale", {
      p_business_id: storeA,
      p_items: [{ product_id: productA, quantity: 1, price_usd: 60, price_ves: 4800 }],
      p_exchange_rate: 80,
      p_cashea: {
        order_number: `VRET-${suffix}`,
        invoice_number: "FAC-103",
        total_usd: 60,
        paid_today_usd: 24,
        financed_usd: 36,
      },
    })
    .throwOnError();

  // 4. Order voided by registration_error (must be ignored outside Cashea)
  const { data: saleVoidErrorId } = await employee
    .rpc("create_cashea_sale", {
      p_business_id: storeA,
      p_items: [{ product_id: productA, quantity: 1, price_usd: 40, price_ves: 3200 }],
      p_exchange_rate: 80,
      p_cashea: {
        order_number: `VERR-${suffix}`,
        invoice_number: "FAC-104",
        total_usd: 40,
        paid_today_usd: 16,
        financed_usd: 24,
      },
    })
    .throwOnError();

  // 5. Prior-day sale attached & voided by customer_return today
  const salePrevVoidReturnId = crypto.randomUUID();
  await fixtures
    .from("sales")
    .insert({
      id: salePrevVoidReturnId,
      business_id: storeA,
      user_id: employeeId,
      date: yesterday,
      exchange_rate: 80,
      created_at: `${yesterday}T15:00:00Z`,
    })
    .throwOnError();
  await fixtures
    .from("transactions")
    .insert({
      business_id: storeA,
      sale_id: salePrevVoidReturnId,
      product_id: productA,
      quantity: 1,
      price_usd: 70,
      price_ves: 5600,
      exchange_rate: 80,
      user_id: employeeId,
      date: yesterday,
      created_at: `${yesterday}T15:00:00Z`,
    })
    .throwOnError();
  const { data: orderPrevVoidReturnId } = await admin
    .rpc("attach_cashea_order", {
      p_business_id: storeA,
      p_sale_id: salePrevVoidReturnId,
      p_cashea: {
        order_number: `PREV-VRET-${suffix}`,
        invoice_number: "FAC-105",
        total_usd: 70,
        paid_today_usd: 28,
        financed_usd: 42,
      },
    })
    .throwOnError();

  // 6. Store B pending order
  const { data: saleStoreBId } = await admin
    .rpc("create_cashea_sale", {
      p_business_id: storeB,
      p_items: [{ product_id: productB, quantity: 1, price_usd: 50, price_ves: 4000 }],
      p_exchange_rate: 80,
      p_cashea: {
        order_number: `STORE-B-${suffix}`,
        invoice_number: "FAC-201",
        total_usd: 50,
        paid_today_usd: 20,
        financed_usd: 30,
      },
    })
    .throwOnError();

  const { data: createdOrders } = await fixtures
    .from("cashea_orders")
    .select("id,sale_id")
    .in("sale_id", [salePendingId, saleCollectedId, saleVoidReturnId, saleVoidErrorId, saleStoreBId])
    .throwOnError();
  const orderIdBySaleId = new Map(createdOrders.map((row) => [row.sale_id, row.id]));
  const orderPendingId = orderIdBySaleId.get(salePendingId);
  const orderCollectedId = orderIdBySaleId.get(saleCollectedId);
  const orderVoidReturnId = orderIdBySaleId.get(saleVoidReturnId);
  const orderVoidErrorId = orderIdBySaleId.get(saleVoidErrorId);
  const orderStoreBId = orderIdBySaleId.get(saleStoreBId);

  // Adjust, collect, revert, then collect again under Store B report with report adjustment
  await admin
    .rpc("adjust_cashea_order", {
      p_business_id: storeA,
      p_order_id: orderCollectedId,
      p_order_number: `COL-${suffix}`,
      p_invoice_number: "FAC-102",
      p_total_usd: 50,
      p_paid_today_usd: 20,
      p_financed_usd: 30,
      p_coupon_usd: 0,
      p_initial_coupon_usd: 0,
      p_note: "Corrección de orden",
    })
    .throwOnError();

  const { data: firstDepositId } = await admin
    .rpc("register_cashea_deposit", {
      p_business_id: storeA,
      p_order_ids: [orderCollectedId],
      p_received_ves: 2000,
      p_deposit_date: today,
      p_applied_rate: 80,
      p_reference: `REV-${suffix}`,
    })
    .throwOnError();
  await admin
    .rpc("revert_cashea_deposit", {
      p_business_id: storeA,
      p_deposit_id: firstDepositId,
      p_note: "Revisión de monto",
    })
    .throwOnError();

  await admin
    .rpc("register_adjusted_cashea_deposits", {
      p_report_business_id: storeB,
      p_entries: [
        {
          business_id: storeA,
          order_ids: [orderCollectedId],
          received_ves: 2140.8,
          original_net_usd: 26.52,
          adjustments: { iva_withheld: 0.24 },
        },
      ],
      p_total_received_ves: 2140.8,
      p_deposit_date: today,
      p_applied_rate: 80,
      p_reference: `ADJ-${suffix}`,
      p_adjustments: { iva_withheld: 0.24 },
      p_note: "Ajuste verificado",
    })
    .throwOnError();

  // Capture cutoff timestamp before voiding by registration_error
  await admin
    .rpc("void_cashea_order", {
      p_business_id: storeA,
      p_order_id: orderVoidReturnId,
      p_reason: "customer_return",
      p_note: "Devolución del cliente",
    })
    .throwOnError();
  await admin
    .rpc("void_cashea_order", {
      p_business_id: storeA,
      p_order_id: orderPrevVoidReturnId,
      p_reason: "customer_return",
      p_note: "Devolución día siguiente",
    })
    .throwOnError();

  const cutoffBeforeErrorVoid = new Date().toISOString();

  await admin
    .rpc("void_cashea_order", {
      p_business_id: storeA,
      p_order_id: orderVoidErrorId,
      p_reason: "registration_error",
      p_note: "Error de carga",
    })
    .throwOnError();

  const employeeApi = employee.schema("api");
  const adminApi = admin.schema("api");

  // 1. Operational reads, filters, receivable math, and cross-business isolation
  const { data: pendingOrders } = await employeeApi
    .from("cashea_orders")
    .select("*")
    .eq("business_id", storeA)
    .eq("status", "pending")
    .order("sale_date", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .throwOnError();
  assert.equal(pendingOrders.length, 1);
  assert.equal(pendingOrders[0].financed_usd, 53.4);
  assert.equal(pendingOrders[0].initial_coupon_usd, 4);
  assert.equal(pendingOrders[0].receivable_usd, 57.4);
  assert.equal(pendingOrders[0].advance_discount_usd, 2.14);
  assert.equal(pendingOrders[0].expected_net_usd, 51.2);

  assert.deepEqual(
    (await employeeApi.from("cashea_orders").select("id").eq("business_id", storeB).throwOnError()).data,
    [],
  );

  // 2. Commercial context excludes registration_error everywhere outside Cashea
  const { data: commercialOrders } = await employeeApi
    .from("cashea_commercial_orders")
    .select("id,order_number,status,void_reason,financed_usd,initial_coupon_usd,receivable_usd")
    .eq("business_id", storeA)
    .order("sale_date", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .throwOnError();
  assert.deepEqual(
    commercialOrders.map((row) => row.id).sort(),
    [orderPendingId, orderCollectedId, orderVoidReturnId, orderPrevVoidReturnId].sort(),
  );
  assert.equal(
    commercialOrders.some((row) => row.id === orderVoidErrorId),
    false,
  );
  assert.equal(commercialOrders.find((row) => row.id === orderPendingId)?.receivable_usd, 57.4);
  assert.deepEqual(
    (await employeeApi.from("cashea_commercial_orders").select("id").eq("business_id", storeB).throwOnError()).data,
    [],
  );

  const { data: salesRows } = await employeeApi
    .from("sales")
    .select("sale_id,cashea_order_id,cashea_order_status,cashea_order_void_reason")
    .eq("business_id", storeA)
    .eq("date", today)
    .throwOnError();
  const salesById = new Map(salesRows.map((row) => [row.sale_id, row]));
  assert.equal(salesById.get(salePendingId)?.cashea_order_id, orderPendingId);
  assert.equal(salesById.get(saleCollectedId)?.cashea_order_id, orderCollectedId);
  assert.equal(salesById.get(saleVoidReturnId)?.cashea_order_id, orderVoidReturnId);
  assert.equal(salesById.get(saleVoidReturnId)?.cashea_order_void_reason, "customer_return");
  assert.equal(salesById.get(saleVoidErrorId)?.cashea_order_id, null);

  const { data: historyRows } = await employeeApi
    .rpc("get_product_history", { p_business_id: storeA, p_product_id: productA, p_show_all: true })
    .throwOnError();
  const historyBySaleId = new Map(historyRows.map((row) => [row.sale_id, row]));
  assert.equal(historyBySaleId.get(salePendingId)?.cashea_order_id, orderPendingId);
  assert.equal(historyBySaleId.get(saleVoidReturnId)?.cashea_order_id, orderVoidReturnId);
  assert.equal(historyBySaleId.get(saleVoidErrorId)?.cashea_order_id, null);

  // 3. Order detail & cash close orders RPCs
  const { data: employeeDetail } = await employeeApi
    .rpc("get_cashea_order_detail", { p_business_id: storeA, p_order_id: orderCollectedId })
    .single()
    .throwOnError();
  assert.equal(employeeDetail.deposit?.report_business_id, storeB);
  assert.equal(employeeDetail.deposit?.report_business, null);
  assert.equal(employeeDetail.deposit?.operator?.fullname, adminProfile.fullname);
  assert.equal(employeeDetail.adjustments.length, 1);
  assert.equal(employeeDetail.deposit_reversals.length, 1);

  const { data: crossOrderNull } = await employeeApi
    .rpc("get_cashea_order_detail", { p_business_id: storeA, p_order_id: orderStoreBId })
    .maybeSingle()
    .throwOnError();
  assert.equal(crossOrderNull, null);
  assert.equal(
    (await employeeApi.rpc("get_cashea_order_detail", { p_business_id: storeB, p_order_id: orderStoreBId })).error
      ?.message,
    "Negocio inexistente, inactivo o no autorizado",
  );

  const { data: cashCloseOrders } = await employeeApi
    .rpc("get_cashea_orders_for_cash_close", { p_business_id: storeA, p_date: today })
    .throwOnError();
  assert.deepEqual(
    cashCloseOrders.map((row) => row.id).sort(),
    [orderPendingId, orderCollectedId, orderVoidReturnId, orderPrevVoidReturnId].sort(),
  );
  assert.equal(cashCloseOrders.find((row) => row.id === orderPendingId)?.sale_lines.length, 1);

  const { data: closedCutoffOrders } = await employeeApi
    .rpc("get_cashea_orders_for_cash_close", {
      p_business_id: storeA,
      p_date: today,
      p_closed_at: cutoffBeforeErrorVoid,
    })
    .throwOnError();
  assert.equal(
    closedCutoffOrders.some((row) => row.id === orderVoidErrorId),
    true,
  );

  // 4. Receivable summary & collection status RPCs
  const { data: receivableSummary } = await employeeApi
    .rpc("get_cashea_receivable_summary", { p_business_id: storeA })
    .single()
    .throwOnError();
  assert.equal(receivableSummary.orders_count, 1);
  assert.equal(receivableSummary.financed_usd, 53.4);
  assert.equal(receivableSummary.initial_coupon_usd, 4);
  assert.equal(receivableSummary.receivable_usd, 57.4);
  assert.equal(receivableSummary.advance_discount_usd, 2.14);
  assert.equal(receivableSummary.expected_net_usd, 51.2);
  assert.equal(receivableSummary.oldest_sale_date, today);

  assert.equal(
    (await employeeApi.rpc("get_cashea_receivable_summary", { p_business_id: storeB })).error?.message,
    "Negocio inexistente, inactivo o no autorizado",
  );
  assert.equal(
    (await employeeApi.rpc("get_cashea_receivable_summary", { p_business_id: storeInactive })).error?.message,
    "Negocio inexistente, inactivo o no autorizado",
  );

  const { data: collectionStatus } = await employeeApi
    .rpc("get_cashea_collection_status", { p_business_id: storeA })
    .throwOnError();
  assert.deepEqual(collectionStatus, [{ sale_date: today, orders_count: 2, collected_count: 1 }]);
  assert.equal(
    (await employeeApi.rpc("get_cashea_collection_status", { p_business_id: storeB })).error?.message,
    "Negocio inexistente, inactivo o no autorizado",
  );

  // 5. Settings & permission boundaries
  assert.equal(
    (await employeeApi.rpc("get_cashea_settings", { p_business_id: storeA })).error?.message,
    "Solo un administrador puede consultar las tasas de Cashea",
  );
  assert.equal(
    (await employeeApi.rpc("get_cashea_settings", { p_business_id: storeB })).error?.message,
    "Negocio inexistente, inactivo o no autorizado",
  );
  assert.equal(
    (
      await employeeApi.rpc("update_cashea_settings", {
        p_business_id: storeA,
        p_service_fee_pct: 5,
        p_advance_fee_pct: 3,
      })
    ).error?.message,
    "Solo un administrador puede cambiar las tasas de Cashea",
  );
  assert.equal(
    (
      await employee.rpc("void_cashea_order", {
        p_business_id: storeA,
        p_order_id: orderPendingId,
        p_reason: "registration_error",
        p_note: "Intento empleado",
      })
    ).error?.message,
    "Solo un administrador puede anular una Orden Cashea",
  );

  // 6. Admin report business visibility & config updates without recalculating historical orders
  const { data: initialSettings } = await adminApi
    .rpc("get_cashea_settings", { p_business_id: storeA })
    .single()
    .throwOnError();
  assert.equal(initialSettings.service_fee_pct, 4);
  assert.equal(initialSettings.advance_fee_pct, 4);
  assert.equal(initialSettings.iva_pct, 16);
  assert.equal(initialSettings.islr_pct, 2);
  assert.equal(
    (await adminApi.rpc("get_cashea_settings", { p_business_id: storeInactive })).error?.message,
    "Negocio inexistente, inactivo o no autorizado",
  );
  const { data: adminDetail } = await adminApi
    .rpc("get_cashea_order_detail", { p_business_id: storeA, p_order_id: orderCollectedId })
    .single()
    .throwOnError();
  assert.equal(adminDetail.deposit?.report_business?.name, `Cashea API B ${suffix}`);

  const { data: updatedNoRecalc } = await adminApi
    .rpc("update_cashea_settings", {
      p_business_id: storeA,
      p_service_fee_pct: 5,
      p_advance_fee_pct: 3,
      p_apply_to_pending: false,
      p_iva_pct: 12,
      p_islr_pct: 1,
    })
    .single()
    .throwOnError();
  assert.equal(updatedNoRecalc.recalculated_count, 0);
  assert.equal(updatedNoRecalc.service_fee_pct, 5);
  assert.equal(updatedNoRecalc.advance_fee_pct, 3);

  const { data: unchangedOrders } = await adminApi
    .from("cashea_orders")
    .select("id,service_fee_pct,advance_fee_pct,expected_net_usd")
    .eq("business_id", storeA)
    .in("id", [orderPendingId, orderCollectedId, orderVoidReturnId])
    .throwOnError();
  for (const row of unchangedOrders) {
    assert.equal(row.service_fee_pct, 4);
    assert.equal(row.advance_fee_pct, 4);
  }

  const { data: updatedPending } = await adminApi
    .rpc("update_cashea_settings", {
      p_business_id: storeA,
      p_service_fee_pct: 5,
      p_advance_fee_pct: 3,
      p_apply_to_pending: true,
      p_iva_pct: 12,
      p_islr_pct: 1,
    })
    .single()
    .throwOnError();
  assert.equal(updatedPending.recalculated_count, 1);

  const { data: afterRecalc } = await adminApi
    .from("cashea_orders")
    .select("id,service_fee_pct,advance_fee_pct,advance_discount_usd,expected_net_usd")
    .in("id", [orderPendingId, orderCollectedId, orderVoidReturnId, orderStoreBId])
    .throwOnError();
  const byId = new Map(afterRecalc.map((row) => [row.id, row]));
  assert.equal(byId.get(orderPendingId)?.advance_discount_usd, 1.6);
  assert.equal(byId.get(orderPendingId)?.expected_net_usd, 50.86);
  assert.equal(byId.get(orderCollectedId)?.service_fee_pct, 4);
  assert.equal(byId.get(orderCollectedId)?.expected_net_usd, 26.52);
  assert.equal(byId.get(orderVoidReturnId)?.service_fee_pct, 4);
  assert.equal(byId.get(orderVoidReturnId)?.expected_net_usd, 31.83);
  assert.equal(byId.get(orderStoreBId)?.service_fee_pct, 4);

  // Legacy public RPC compatibility check
  const { data: legacySummary } = await admin
    .rpc("get_cashea_receivable_summary", { p_business_id: storeA })
    .single()
    .throwOnError();
  assert.equal(legacySummary.financed_usd, 53.4);
  assert.equal(legacySummary.initial_coupon_usd, 4);
  assert.equal(legacySummary.expected_net_usd, 50.86);

  // 7. Full pagination (>1000 rows) with stable tie-breaking order across identical sale_date & created_at
  const paginationDate = shiftDate(today, -10);
  const paginationTs = `${paginationDate}T18:00:00Z`;
  const pageCount = 1005;
  const pageSales = Array.from({ length: pageCount }, () => ({
    id: crypto.randomUUID(),
    business_id: storeA,
    user_id: employeeId,
    date: paginationDate,
    exchange_rate: 80,
    created_at: paginationTs,
  }));
  const pageTx = pageSales.map((sale) => ({
    business_id: storeA,
    sale_id: sale.id,
    product_id: productA,
    quantity: 1,
    price_usd: 20,
    price_ves: 1600,
    exchange_rate: 80,
    user_id: employeeId,
    date: paginationDate,
    created_at: paginationTs,
  }));
  for (let offset = 0; offset < pageCount; offset += 250) {
    await fixtures
      .from("sales")
      .insert(pageSales.slice(offset, offset + 250))
      .throwOnError();
    await fixtures
      .from("transactions")
      .insert(pageTx.slice(offset, offset + 250))
      .throwOnError();
  }

  const attachedIds = [];
  for (let offset = 0; offset < pageCount; offset += 50) {
    const batch = pageSales.slice(offset, offset + 50);
    const ids = await Promise.all(
      batch.map(async (sale, idx) => {
        const seq = offset + idx;
        const { data } = await admin
          .rpc("attach_cashea_order", {
            p_business_id: storeA,
            p_sale_id: sale.id,
            p_cashea: {
              order_number: `PG-${suffix}-${String(seq).padStart(4, "0")}`,
              invoice_number: `FPG-${String(seq).padStart(4, "0")}`,
              total_usd: 20,
              paid_today_usd: 10,
              financed_usd: 10,
            },
          })
          .throwOnError();
        return data;
      }),
    );
    attachedIds.push(...ids);
  }

  const pagedRows = await readAll(() =>
    employeeApi
      .from("cashea_orders")
      .select("id")
      .eq("business_id", storeA)
      .eq("sale_date", paginationDate)
      .order("sale_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false }),
  );
  const expectedIds = [...attachedIds].sort((a, b) => b.localeCompare(a));
  assert.equal(pagedRows.length, pageCount);
  assert.deepEqual(
    pagedRows.map((row) => row.id),
    expectedIds,
  );

  // 8. Revoked business access & deactivated account rejections
  await fixtures.from("user_business_access").delete().match(assignmentA).throwOnError();
  assert.deepEqual(
    (await employeeApi.from("cashea_orders").select("id").eq("business_id", storeA).throwOnError()).data,
    [],
  );
  assert.deepEqual(
    (await employeeApi.from("cashea_commercial_orders").select("id").eq("business_id", storeA).throwOnError()).data,
    [],
  );
  assert.equal(
    (await employeeApi.rpc("get_cashea_receivable_summary", { p_business_id: storeA })).error?.message,
    "Rol sin permisos operativos",
  );
  assert.equal(
    (await employeeApi.rpc("get_cashea_settings", { p_business_id: storeA })).error?.message,
    "Rol sin permisos operativos",
  );

  await fixtures.from("user_business_access").insert(assignmentA).throwOnError();
  await fixtures.from("users").update({ is_active: false }).eq("id", employeeId).throwOnError();
  assert.deepEqual(
    (await employeeApi.from("cashea_orders").select("id").eq("business_id", storeA).throwOnError()).data,
    [],
  );
  assert.equal(
    (await employeeApi.rpc("get_cashea_receivable_summary", { p_business_id: storeA })).error?.message,
    "Rol sin permisos operativos",
  );
  assert.equal(
    (await employeeApi.rpc("get_cashea_settings", { p_business_id: storeA })).error?.message,
    "Rol sin permisos operativos",
  );
} finally {
  const businessIds = [storeA, storeB, storeInactive];
  for (const table of [
    "cashea_order_adjustments",
    "cashea_order_deposit_reversals",
    "cashea_orders",
    "cashea_deposits",
    "transactions",
    "inventory_movements",
    "sales",
    "products",
    "exchange_rates",
    "app_settings",
    "user_business_access",
  ]) {
    await fixtures.from(table).delete().in("business_id", businessIds);
  }
  await fixtures.from("businesses").delete().in("id", businessIds);
  assert.ifError((await fixtures.auth.admin.deleteUser(employeeId)).error);
}
