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
const revokedAdmin = createClient(API_URL, PUBLISHABLE_KEY, options);

const suffix = crypto.randomUUID().slice(0, 8);
const storeA = crypto.randomUUID();
const storeB = crypto.randomUUID();
const storeInactive = crypto.randomUUID();
const product89 = crypto.randomUUID();
const product60 = crypto.randomUUID();
const productB = crypto.randomUUID();
const employeeCreds = { email: `cashea-corr-emp-${suffix}@example.com`, password: crypto.randomUUID() };
const tempAdminCreds = { email: `cashea-corr-adm-${suffix}@example.com`, password: crypto.randomUUID() };

function caracasToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas" }).format(new Date());
}

function shiftDate(isoDate, deltaDays) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return shifted.toISOString().slice(0, 10);
}

const anonApi = anonClient.schema("api");
assert.equal(
  (
    await anonApi.rpc("adjust_cashea_order", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_order_id: crypto.randomUUID(),
      p_cashea: {
        order_number: "ANON-1",
        invoice_number: "F-1",
        total_usd: 89,
        paid_today_usd: 35,
        financed_usd: 54,
      },
      p_note: "Anon",
    })
  ).status,
  401,
);
assert.equal(
  (
    await anonApi.rpc("void_cashea_order", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_order_id: crypto.randomUUID(),
      p_reason: "registration_error",
      p_note: "Anon",
    })
  ).status,
  401,
);

const { data: createdEmployee, error: empErr } = await fixtures.auth.admin.createUser({
  ...employeeCreds,
  email_confirm: true,
});
assert.ifError(empErr);
const employeeId = createdEmployee.user.id;

const { data: createdTempAdmin, error: admErr } = await fixtures.auth.admin.createUser({
  ...tempAdminCreds,
  email_confirm: true,
});
assert.ifError(admErr);
const tempAdminId = createdTempAdmin.user.id;

try {
  await fixtures
    .from("businesses")
    .insert([
      { id: storeA, name: `Cashea Corr A ${suffix}`, slug: `cashea-corr-a-${suffix}`, is_active: true },
      { id: storeB, name: `Cashea Corr B ${suffix}`, slug: `cashea-corr-b-${suffix}`, is_active: true },
      { id: storeInactive, name: `Cashea Corr Off ${suffix}`, slug: `cashea-corr-off-${suffix}`, is_active: false },
    ])
    .throwOnError();

  await fixtures
    .from("users")
    .update({ role: "admin", fullname: "Temp Admin Corr" })
    .eq("id", tempAdminId)
    .throwOnError();

  await fixtures
    .from("user_business_access")
    .insert([
      { user_id: employeeId, business_id: storeA },
      { user_id: tempAdminId, business_id: storeA },
    ])
    .throwOnError();

  assert.ifError((await employee.auth.signInWithPassword(employeeCreds)).error);
  assert.ifError((await revokedAdmin.auth.signInWithPassword(tempAdminCreds)).error);
  assert.ifError((await admin.auth.signInWithPassword({ email: "maria@tienda.com", password: "password123" })).error);
  const { data: adminProfile } = await fixtures
    .from("users")
    .select("id,fullname")
    .eq("email", "maria@tienda.com")
    .single()
    .throwOnError();

  const today = caracasToday();
  const yesterday = shiftDate(today, -1);
  const twoDaysAgo = shiftDate(today, -2);

  await admin
    .from("exchange_rates")
    .insert([
      { business_id: storeA, rate: 45, source: "manual", updated_by: adminProfile.id },
      { business_id: storeB, rate: 40, source: "manual", updated_by: adminProfile.id },
    ])
    .throwOnError();

  await admin
    .from("products")
    .insert([
      {
        id: product89,
        business_id: storeA,
        code: `C154-89-${suffix.slice(0, 4)}`,
        description: "Calzado 89 #154",
        stock: 50,
        price_usd: 89,
        active: true,
      },
      {
        id: product60,
        business_id: storeA,
        code: `C154-60-${suffix.slice(0, 4)}`,
        description: "Calzado 60 #154",
        stock: 50,
        price_usd: 60,
        active: true,
      },
      {
        id: productB,
        business_id: storeB,
        code: `C154-B-${suffix.slice(0, 4)}`,
        description: "Calzado B #154",
        stock: 20,
        price_usd: 50,
        active: true,
      },
    ])
    .throwOnError();

  const employeeApi = employee.schema("api");
  const adminApi = admin.schema("api");
  const tempAdminApi = revokedAdmin.schema("api");

  // 1. Seed a Cashea sale with $89 products + $1 surcharge = $90 at rate 40
  const { data: surchargeSaleRows } = await employeeApi
    .rpc("confirm_cashea_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: product89, quantity: 1, price_usd: 89 }],
      p_exchange_rate: 40,
      p_cashea: {
        order_number: `SURCH-TYPO-${suffix}`,
        invoice_number: "FAC-154-0",
        total_usd: 90,
        paid_today_usd: 36,
        financed_usd: 54,
      },
      p_surcharge_usd: 1,
    })
    .throwOnError();
  const surchargeSaleId = surchargeSaleRows[0].sale_id;
  const surchargeOrderId = surchargeSaleRows[0].cashea_order.id;

  // 2. Seed a Cashea sale to void by registration_error and re-associate
  const { data: voidErrSaleRows } = await employeeApi
    .rpc("confirm_cashea_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: product60, quantity: 1, price_usd: 60 }],
      p_exchange_rate: 40,
      p_cashea: {
        order_number: `VERR-${suffix}`,
        invoice_number: "FAC-154-E",
        total_usd: 60,
        paid_today_usd: 24,
        financed_usd: 36,
      },
      p_surcharge_usd: 0,
    })
    .throwOnError();
  const voidErrSaleId = voidErrSaleRows[0].sale_id;
  const voidErrOrderId = voidErrSaleRows[0].cashea_order.id;

  // 3. Seed a Cashea sale to void by customer_return (must keep commercial link & block re-attach)
  const { data: voidRetSaleRows } = await employeeApi
    .rpc("confirm_cashea_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: product60, quantity: 1, price_usd: 60 }],
      p_exchange_rate: 40,
      p_cashea: {
        order_number: `VRET-${suffix}`,
        invoice_number: "FAC-154-R",
        total_usd: 60,
        paid_today_usd: 24,
        financed_usd: 36,
      },
      p_surcharge_usd: 0,
    })
    .throwOnError();
  const voidRetSaleId = voidRetSaleRows[0].sale_id;
  const voidRetOrderId = voidRetSaleRows[0].cashea_order.id;

  // 4. Seed two extra Cashea sales for concurrent collection races (collect vs adjust, collect vs void)
  const { data: raceAdjRows } = await employeeApi
    .rpc("confirm_cashea_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: product60, quantity: 1, price_usd: 60 }],
      p_exchange_rate: 40,
      p_cashea: {
        order_number: `RACE-ADJ-${suffix}`,
        invoice_number: "FAC-RA",
        total_usd: 60,
        paid_today_usd: 24,
        financed_usd: 36,
      },
      p_surcharge_usd: 0,
    })
    .throwOnError();
  const raceAdjOrderId = raceAdjRows[0].cashea_order.id;

  const { data: raceVoidRows } = await employeeApi
    .rpc("confirm_cashea_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: product60, quantity: 1, price_usd: 60 }],
      p_exchange_rate: 40,
      p_cashea: {
        order_number: `RACE-VOID-${suffix}`,
        invoice_number: "FAC-RV",
        total_usd: 60,
        paid_today_usd: 24,
        financed_usd: 36,
      },
      p_surcharge_usd: 0,
    })
    .throwOnError();
  const raceVoidOrderId = raceVoidRows[0].cashea_order.id;

  // 5. Seed a past CLOSED day (yesterday) and a past UNCLOSED day (twoDaysAgo)
  const pastClosedSaleId = crypto.randomUUID();
  await fixtures
    .from("sales")
    .insert({
      id: pastClosedSaleId,
      business_id: storeA,
      user_id: employeeId,
      date: yesterday,
      exchange_rate: 40,
      created_at: `${yesterday}T15:00:00Z`,
    })
    .throwOnError();
  await fixtures
    .from("transactions")
    .insert({
      business_id: storeA,
      sale_id: pastClosedSaleId,
      product_id: product60,
      quantity: 1,
      price_usd: 60,
      price_ves: 2400,
      total_ves: 2400,
      exchange_rate: 40,
      user_id: employeeId,
      date: yesterday,
      created_at: `${yesterday}T15:00:00Z`,
    })
    .throwOnError();
  const { data: pastClosedOrder } = await adminApi
    .rpc("attach_cashea_order", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_sale_id: pastClosedSaleId,
      p_cashea: {
        order_number: `PAST-CL-${suffix}`,
        invoice_number: "FAC-CL-0",
        total_usd: 60,
        paid_today_usd: 24,
        financed_usd: 36,
      },
    })
    .single()
    .throwOnError();
  const pastClosedOrderId = pastClosedOrder.id;
  await fixtures
    .from("cash_closes")
    .insert({
      business_id: storeA,
      date: yesterday,
      total_usd: 24,
      total_ves: 960,
      exchange_rate: 40,
      cashea_receivable_usd: 36,
      cashea_receivable_ves: 1440,
      closed_by: adminProfile.id,
    })
    .throwOnError();
  const { data: savedCloseBefore } = await fixtures
    .from("cash_closes")
    .select("*")
    .eq("business_id", storeA)
    .eq("date", yesterday)
    .single()
    .throwOnError();

  const pastUnclosedSaleId = crypto.randomUUID();
  await fixtures
    .from("sales")
    .insert({
      id: pastUnclosedSaleId,
      business_id: storeA,
      user_id: employeeId,
      date: twoDaysAgo,
      exchange_rate: 40,
      created_at: `${twoDaysAgo}T15:00:00Z`,
    })
    .throwOnError();
  await fixtures
    .from("transactions")
    .insert({
      business_id: storeA,
      sale_id: pastUnclosedSaleId,
      product_id: product60,
      quantity: 1,
      price_usd: 60,
      price_ves: 2400,
      total_ves: 2400,
      exchange_rate: 40,
      user_id: employeeId,
      date: twoDaysAgo,
      created_at: `${twoDaysAgo}T15:00:00Z`,
    })
    .throwOnError();
  const { data: pastUnclosedOrder } = await adminApi
    .rpc("attach_cashea_order", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_sale_id: pastUnclosedSaleId,
      p_cashea: {
        order_number: `PAST-UN-${suffix}`,
        invoice_number: "FAC-UN-0",
        total_usd: 60,
        paid_today_usd: 24,
        financed_usd: 36,
      },
    })
    .single()
    .throwOnError();
  const pastUnclosedOrderId = pastUnclosedOrder.id;

  // 6. Store B order for isolation
  const { data: storeBSaleRows } = await adminApi
    .rpc("confirm_cashea_sale", {
      p_business_id: storeB,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: productB, quantity: 1, price_usd: 50 }],
      p_exchange_rate: 40,
      p_cashea: {
        order_number: `B-ORD-${suffix}`,
        invoice_number: "FAC-B",
        total_usd: 50,
        paid_today_usd: 20,
        financed_usd: 30,
      },
      p_surcharge_usd: 0,
    })
    .throwOnError();
  const storeBOrderId = storeBSaleRows[0].cashea_order.id;

  // Permission boundaries
  assert.equal(
    (
      await employeeApi.rpc("adjust_cashea_order", {
        p_business_id: storeA,
        p_request_id: crypto.randomUUID(),
        p_order_id: surchargeOrderId,
        p_cashea: {
          order_number: `EMP-NO-${suffix}`,
          invoice_number: "FAC-154-0",
          total_usd: 90,
          paid_today_usd: 30,
          financed_usd: 60,
        },
        p_note: "Empleado sin permiso",
      })
    ).error?.message,
    "Solo un administrador puede ajustar una Orden Cashea",
  );
  assert.equal(
    (
      await employeeApi.rpc("void_cashea_order", {
        p_business_id: storeA,
        p_request_id: crypto.randomUUID(),
        p_order_id: voidErrOrderId,
        p_reason: "registration_error",
        p_note: "Empleado sin permiso",
      })
    ).error?.message,
    "Solo un administrador puede anular una Orden Cashea",
  );
  assert.equal(
    (
      await adminApi.rpc("adjust_cashea_order", {
        p_business_id: storeA,
        p_request_id: crypto.randomUUID(),
        p_order_id: storeBOrderId,
        p_cashea: {
          order_number: `CROSS-${suffix}`,
          invoice_number: "FAC-X",
          total_usd: 50,
          paid_today_usd: 25,
          financed_usd: 25,
        },
        p_note: "Otro negocio",
      })
    ).error?.message,
    "Orden Cashea inexistente o perteneciente a otro negocio",
  );
  assert.equal(
    (
      await adminApi.rpc("void_cashea_order", {
        p_business_id: storeInactive,
        p_request_id: crypto.randomUUID(),
        p_order_id: voidErrOrderId,
        p_reason: "registration_error",
        p_note: "Negocio inactivo",
      })
    ).error?.message,
    "Negocio inexistente, inactivo o no autorizado",
  );

  // Parallel idempotent adjustment on surcharge sale
  const adjReqId = crypto.randomUUID();
  const adjCashea = {
    order_number: `SURCH-OK-${suffix}`,
    invoice_number: "FAC-154-1",
    total_usd: 89,
    paid_today_usd: 35,
    financed_usd: 54,
  };
  const [adj1, adj2] = await Promise.all([
    adminApi
      .rpc("adjust_cashea_order", {
        p_business_id: storeA,
        p_request_id: adjReqId,
        p_order_id: surchargeOrderId,
        p_cashea: adjCashea,
        p_note: "Corrección de transcripción",
      })
      .single()
      .throwOnError(),
    adminApi
      .rpc("adjust_cashea_order", {
        p_business_id: storeA,
        p_request_id: adjReqId,
        p_order_id: surchargeOrderId,
        p_cashea: adjCashea,
        p_note: "Corrección de transcripción",
      })
      .single()
      .throwOnError(),
  ]);
  assert.equal(adj1.data.id, adj2.data.id);
  assert.equal(adj1.data.adjustment.id, adj2.data.adjustment.id);
  assert.equal(adj1.data.sale_total_usd, 90);
  assert.equal(adj1.data.total_usd, 89);
  assert.equal(adj1.data.discrepancy_usd, -1);
  assert.equal(adj1.data.has_pending_discrepancy, true);
  assert.equal(adj1.data.adjustment.operator?.fullname, adminProfile.fullname);
  assert.equal(adj1.data.adjustment.previous_order_number, `SURCH-TYPO-${suffix}`);
  assert.equal(adj1.data.adjustment.new_order_number, `SURCH-OK-${suffix}`);
  assert.equal(adj1.data.adjustment.previous_total_usd, 90);
  assert.equal(adj1.data.adjustment.new_total_usd, 89);

  const adjConflict = await adminApi.rpc("adjust_cashea_order", {
    p_business_id: storeA,
    p_request_id: adjReqId,
    p_order_id: surchargeOrderId,
    p_cashea: { ...adjCashea, invoice_number: "FAC-CONFLICT" },
    p_note: "Corrección de transcripción",
  });
  assert.match(adjConflict.error?.message ?? "", /clave de confirmación ya se usó/i);

  // Verify Sale ($89 + $1 = $90), Product stock, Order detail, Movements, and Returns remain intact
  const { data: surchargeSaleRow } = await adminApi
    .from("sales")
    .select(
      "products_total_usd,surcharge_usd,total_usd,cashea_order_total_usd,cashea_order_discrepancy_usd,has_cashea_discrepancy",
    )
    .eq("business_id", storeA)
    .eq("sale_id", surchargeSaleId)
    .single()
    .throwOnError();
  assert.equal(surchargeSaleRow.products_total_usd, 89);
  assert.equal(surchargeSaleRow.surcharge_usd, 1);
  assert.equal(surchargeSaleRow.total_usd, 90);
  assert.equal(surchargeSaleRow.cashea_order_total_usd, 89);
  assert.equal(surchargeSaleRow.cashea_order_discrepancy_usd, -1);
  assert.equal(surchargeSaleRow.has_cashea_discrepancy, true);

  const { data: product89AfterAdj } = await fixtures
    .from("products")
    .select("stock")
    .eq("id", product89)
    .single()
    .throwOnError();
  assert.equal(product89AfterAdj.stock, 49);

  const { data: surchargeMovements } = await fixtures
    .from("inventory_movements")
    .select("id,type,quantity")
    .eq("business_id", storeA)
    .eq("sale_id", surchargeSaleId)
    .throwOnError();
  assert.equal(surchargeMovements.length, 1);

  const { data: cashCloseTodayBeforeVoid } = await admin
    .rpc("get_cash_close_summary", { p_business_id: storeA, p_date: today })
    .single()
    .throwOnError();
  assert.equal(cashCloseTodayBeforeVoid.total_usd, 330);

  const { data: cashCloseOrdersToday } = await adminApi
    .rpc("get_cashea_orders_for_cash_close", { p_business_id: storeA, p_date: today })
    .throwOnError();
  const adjustedCloseOrder = cashCloseOrdersToday.find((row) => row.id === surchargeOrderId);
  assert.equal(adjustedCloseOrder?.total_usd, 89);
  assert.equal(adjustedCloseOrder?.paid_today_usd, 35);
  assert.equal(adjustedCloseOrder?.financed_usd, 54);
  assert.equal(adjustedCloseOrder?.preserves_sale_billed_total, true);

  const { data: adjDetail } = await adminApi
    .rpc("get_cashea_order_detail", { p_business_id: storeA, p_order_id: surchargeOrderId })
    .single()
    .throwOnError();
  assert.equal(adjDetail.has_adjustments, true);
  assert.equal(adjDetail.adjustments.length, 1);
  assert.equal(adjDetail.adjustments[0].operator?.fullname, adminProfile.fullname);
  assert.equal(adjDetail.adjustments[0].previous_paid_today_usd, 36);
  assert.equal(adjDetail.adjustments[0].new_paid_today_usd, 35);

  // Past closed day adjustment (twice) preserves saved cash close and p_closed_at snapshot
  await adminApi
    .rpc("adjust_cashea_order", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_order_id: pastClosedOrderId,
      p_cashea: {
        order_number: `PAST-CL-OK-${suffix}`,
        invoice_number: "FAC-CL-1",
        total_usd: 60,
        paid_today_usd: 20,
        financed_usd: 40,
      },
      p_note: "Ajuste sobre día cerrado",
    })
    .single()
    .throwOnError();
  await adminApi
    .rpc("adjust_cashea_order", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_order_id: pastClosedOrderId,
      p_cashea: {
        order_number: `PAST-CL-OK2-${suffix}`,
        invoice_number: "FAC-CL-2",
        total_usd: 55,
        paid_today_usd: 15,
        financed_usd: 40,
      },
      p_note: "Segundo ajuste sobre día cerrado",
    })
    .single()
    .throwOnError();
  const { data: savedCloseAfter } = await fixtures
    .from("cash_closes")
    .select("*")
    .eq("business_id", storeA)
    .eq("date", yesterday)
    .single()
    .throwOnError();
  assert.deepEqual(savedCloseAfter, savedCloseBefore);

  const { data: pastCloseAtSnapshot } = await adminApi
    .rpc("get_cashea_orders_for_cash_close", {
      p_business_id: storeA,
      p_date: yesterday,
      p_closed_at: savedCloseBefore.closed_at,
    })
    .throwOnError();
  const restoredPastOrder = pastCloseAtSnapshot.find((row) => row.id === pastClosedOrderId);
  assert.equal(restoredPastOrder?.order_number, `PAST-CL-${suffix}`);
  assert.equal(restoredPastOrder?.total_usd, 60);
  assert.equal(restoredPastOrder?.paid_today_usd, 24);
  assert.equal(restoredPastOrder?.financed_usd, 36);

  const { data: pastCloseLive } = await adminApi
    .rpc("get_cashea_orders_for_cash_close", { p_business_id: storeA, p_date: yesterday })
    .throwOnError();
  const livePastOrder = pastCloseLive.find((row) => row.id === pastClosedOrderId);
  assert.equal(livePastOrder?.order_number, `PAST-CL-OK2-${suffix}`);
  assert.equal(livePastOrder?.total_usd, 55);
  assert.equal(livePastOrder?.paid_today_usd, 15);
  assert.equal(livePastOrder?.financed_usd, 40);

  // Past unclosed day adjustment updates get_unclosed_cash_close_days
  await adminApi
    .rpc("adjust_cashea_order", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_order_id: pastUnclosedOrderId,
      p_cashea: {
        order_number: `PAST-UN-${suffix}`,
        invoice_number: "FAC-UN-1",
        total_usd: 58,
        paid_today_usd: 18,
        financed_usd: 40,
      },
      p_note: "Ajuste día sin cierre",
    })
    .single()
    .throwOnError();
  const { data: unclosedAfterAdj } = await admin
    .rpc("get_unclosed_cash_close_days", { p_business_id: storeA })
    .throwOnError();
  const twoDaysAgoRow = unclosedAfterAdj.find((row) => row.date === twoDaysAgo);
  assert.equal(twoDaysAgoRow?.total_usd, 60);
  assert.equal(twoDaysAgoRow?.cashea_receivable_usd, 40);
  assert.equal(twoDaysAgoRow?.net_usd, 20);

  // Parallel idempotent void by registration_error
  const voidErrReqId = crypto.randomUUID();
  const [void1, void2] = await Promise.all([
    adminApi
      .rpc("void_cashea_order", {
        p_business_id: storeA,
        p_request_id: voidErrReqId,
        p_order_id: voidErrOrderId,
        p_reason: "registration_error",
        p_note: "Asociación errónea",
      })
      .single()
      .throwOnError(),
    adminApi
      .rpc("void_cashea_order", {
        p_business_id: storeA,
        p_request_id: voidErrReqId,
        p_order_id: voidErrOrderId,
        p_reason: "registration_error",
        p_note: "Asociación errónea",
      })
      .single()
      .throwOnError(),
  ]);
  assert.equal(void1.data.id, void2.data.id);
  assert.equal(void1.data.status, "voided");
  assert.equal(void1.data.void_reason, "registration_error");
  assert.equal(void1.data.void_exchange_rate, null);
  assert.equal(void1.data.can_reattach, true);

  // Zero fictitious returns created, stock & inventory movements intact, returnable delivery preserved
  const { data: returnsRows } = await fixtures.from("returns").select("id").eq("business_id", storeA).throwOnError();
  assert.equal(returnsRows.length, 0);

  const { data: product60AfterVoid } = await fixtures
    .from("products")
    .select("stock")
    .eq("id", product60)
    .single()
    .throwOnError();
  assert.equal(product60AfterVoid.stock, 44);

  const { data: voidErrMovements } = await fixtures
    .from("inventory_movements")
    .select("id")
    .eq("business_id", storeA)
    .eq("sale_id", voidErrSaleId)
    .throwOnError();
  assert.equal(voidErrMovements.length, 1);

  const { data: returnableForVoidErr } = await adminApi
    .from("returnable_deliveries")
    .select("sale_id,available_quantity")
    .eq("business_id", storeA)
    .eq("sale_id", voidErrSaleId)
    .throwOnError();
  assert.equal(returnableForVoidErr.length, 1);
  assert.equal(returnableForVoidErr[0].available_quantity, 1);

  const { data: receivableTodayAfterVoid } = await adminApi
    .rpc("get_cashea_receivable_summary", { p_business_id: storeA, p_from: today, p_to: today })
    .single()
    .throwOnError();
  assert.equal(receivableTodayAfterVoid.orders_count, 4);
  assert.equal(receivableTodayAfterVoid.receivable_usd, 162);

  const { data: collectionTodayAfterVoid } = await adminApi
    .rpc("get_cashea_collection_status", { p_business_id: storeA, p_from: today, p_to: today })
    .throwOnError();
  const collectionRowToday = collectionTodayAfterVoid.find((row) => row.sale_date === today);
  assert.equal(collectionRowToday?.orders_count, 4);
  assert.equal(collectionRowToday?.collected_count, 0);

  // Commercial surfaces retire registration_error
  const { data: voidErrSaleRow } = await adminApi
    .from("sales")
    .select("total_usd,cashea_order_id,cashea_order_status,has_cashea_discrepancy")
    .eq("business_id", storeA)
    .eq("sale_id", voidErrSaleId)
    .single()
    .throwOnError();
  assert.equal(voidErrSaleRow.total_usd, 60);
  assert.equal(voidErrSaleRow.cashea_order_id, null);
  assert.equal(voidErrSaleRow.has_cashea_discrepancy, false);

  const { data: history60 } = await adminApi
    .rpc("get_product_history", { p_business_id: storeA, p_product_id: product60, p_show_all: true })
    .throwOnError();
  assert.equal(history60.find((row) => row.sale_id === voidErrSaleId)?.cashea_order_id, null);

  // Re-attach succeeds after registration_error (reusing order_number!)
  const { data: reattached } = await employeeApi
    .rpc("attach_cashea_order", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_sale_id: voidErrSaleId,
      p_cashea: {
        order_number: `VERR-${suffix}`,
        invoice_number: "FAC-154-RE",
        total_usd: 60,
        paid_today_usd: 30,
        financed_usd: 30,
      },
    })
    .single()
    .throwOnError();
  assert.equal(reattached.sale_id, voidErrSaleId);
  assert.equal(reattached.status, "pending");

  // Void by customer_return keeps link, compensates, and blocks re-attach
  const { data: voidRetData } = await adminApi
    .rpc("void_cashea_order", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_order_id: voidRetOrderId,
      p_reason: "customer_return",
      p_note: "Devolución aparte",
    })
    .single()
    .throwOnError();
  assert.equal(voidRetData.can_reattach, false);
  assert.equal(voidRetData.void_exchange_rate, 45);

  const { data: voidRetSaleRow } = await adminApi
    .from("sales")
    .select("cashea_order_id,cashea_order_status,cashea_order_void_reason")
    .eq("business_id", storeA)
    .eq("sale_id", voidRetSaleId)
    .single()
    .throwOnError();
  assert.equal(voidRetSaleRow.cashea_order_id, voidRetOrderId);
  assert.equal(voidRetSaleRow.cashea_order_status, "voided");
  assert.equal(voidRetSaleRow.cashea_order_void_reason, "customer_return");

  const reattachBlocked = await adminApi.rpc("attach_cashea_order", {
    p_business_id: storeA,
    p_request_id: crypto.randomUUID(),
    p_sale_id: voidRetSaleId,
    p_cashea: {
      order_number: `BLOCKED-${suffix}`,
      invoice_number: "FAC-BLK",
      total_usd: 60,
      paid_today_usd: 24,
      financed_usd: 36,
    },
  });
  assert.equal(
    reattachBlocked.error?.message,
    "No se puede asociar una Orden Cashea a una venta cuya orden fue anulada por devolución del cliente",
  );

  // Concurrent collection races (collect vs adjust, collect vs void)
  const [raceCollectAdj, raceAdj] = await Promise.all([
    admin.rpc("register_cashea_deposit", {
      p_business_id: storeA,
      p_order_ids: [raceAdjOrderId],
      p_received_ves: 1400,
      p_deposit_date: today,
      p_applied_rate: 40,
      p_reference: `RACE-A-${suffix}`,
    }),
    adminApi.rpc("adjust_cashea_order", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_order_id: raceAdjOrderId,
      p_cashea: {
        order_number: `RACE-ADJ-NEW-${suffix}`,
        invoice_number: "FAC-RA-2",
        total_usd: 60,
        paid_today_usd: 20,
        financed_usd: 40,
      },
      p_note: "Carrera con cobro",
    }),
  ]);
  assert.equal(raceCollectAdj.error, null, "El cobro concurrente debe completarse limpiamente");
  if (raceAdj.error) {
    assert.equal(raceAdj.error.message, "Una Orden Cashea Cobrada no se ajusta: primero revierte su depósito");
    const { data: adjRows } = await fixtures
      .from("cashea_order_adjustments")
      .select("id")
      .eq("order_id", raceAdjOrderId)
      .throwOnError();
    assert.equal(adjRows.length, 0);
  } else {
    // Adjust committed before collect; verify deposit used the adjusted order's net ($35.67 for $40 financed)
    const { data: depRow } = await fixtures
      .from("cashea_deposits")
      .select("expected_net_usd")
      .eq("id", raceCollectAdj.data)
      .single()
      .throwOnError();
    assert.equal(depRow.expected_net_usd, 35.67);
  }

  const [raceCollectVoid, raceVoid] = await Promise.all([
    admin.rpc("register_cashea_deposit", {
      p_business_id: storeA,
      p_order_ids: [raceVoidOrderId],
      p_received_ves: 1400,
      p_deposit_date: today,
      p_applied_rate: 40,
      p_reference: `RACE-V-${suffix}`,
    }),
    adminApi.rpc("void_cashea_order", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_order_id: raceVoidOrderId,
      p_reason: "registration_error",
      p_note: "Carrera anulación vs cobro",
    }),
  ]);
  // Exactly one must win and the other must reject with the domain state error!
  assert.notEqual(Boolean(raceCollectVoid.error), Boolean(raceVoid.error), "Solo una operación concurrente debe ganar");
  if (raceVoid.error) {
    assert.equal(raceVoid.error.message, "Una Orden Cashea Cobrada no se anula: primero revierte su depósito");
  } else {
    assert.equal(raceCollectVoid.error.message, "Una de las Órdenes Cashea está anulada");
  }

  // Dashboard and Sales summary coherence on Store A
  const { data: salesSummary } = await adminApi
    .rpc("get_sales_summary", { p_business_id: storeA })
    .single()
    .throwOnError();
  const { data: dailyDashboard } = await admin
    .rpc("get_dashboard_daily_metrics", { p_business_id: storeA })
    .single()
    .throwOnError();
  assert.equal(dailyDashboard.total_billed_usd, salesSummary.total_usd);
  assert.equal(dailyDashboard.total_produced_usd, salesSummary.net_usd);
  // Total billed today: 90 (surcharge) + 60 (reattached) + 60 (void_ret) + 60 (raceAdj) + 60 (raceVoid) = 330
  assert.equal(salesSummary.total_usd, 330);

  const { data: salesPeriod } = await admin
    .rpc("get_dashboard_sales_period", { p_business_id: storeA, p_period: "today" })
    .throwOnError();
  assert.equal(salesPeriod[0].current_total_usd, 330);

  // Permission revocation immediately blocks temp admin
  const tempVoidReqId = crypto.randomUUID();
  await fixtures.from("users").update({ role: "employee" }).eq("id", tempAdminId).throwOnError();
  assert.equal(
    (
      await tempAdminApi.rpc("adjust_cashea_order", {
        p_business_id: storeA,
        p_request_id: crypto.randomUUID(),
        p_order_id: reattached.id,
        p_cashea: {
          order_number: `REVOKED-${suffix}`,
          invoice_number: "FAC-REV",
          total_usd: 60,
          paid_today_usd: 25,
          financed_usd: 35,
        },
        p_note: "Permiso revocado",
      })
    ).error?.message,
    "Solo un administrador puede ajustar una Orden Cashea",
  );
  assert.equal(
    (
      await tempAdminApi.rpc("void_cashea_order", {
        p_business_id: storeA,
        p_request_id: tempVoidReqId,
        p_order_id: reattached.id,
        p_reason: "registration_error",
        p_note: "Permiso revocado",
      })
    ).error?.message,
    "Solo un administrador puede anular una Orden Cashea",
  );
} finally {
  const businessIds = [storeA, storeB, storeInactive];
  for (const table of [
    "cashea_order_adjustments",
    "cashea_order_deposit_reversals",
    "cashea_orders",
    "cashea_deposits",
    "cash_closes",
    "transactions",
    "inventory_movements",
    "returns",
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
  assert.ifError((await fixtures.auth.admin.deleteUser(tempAdminId)).error);
}
