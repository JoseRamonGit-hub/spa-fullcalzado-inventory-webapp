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
const productReplace = crypto.randomUUID();
const productB = crypto.randomUUID();
const credentials = { email: `cashea-attach-${suffix}@example.com`, password: crypto.randomUUID() };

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
    await anonApi.rpc("attach_cashea_order", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_sale_id: crypto.randomUUID(),
      p_cashea: {
        order_number: "ANON-1",
        invoice_number: "F-1",
        total_usd: 89,
        paid_today_usd: 35,
        financed_usd: 54,
      },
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
      { id: storeA, name: `Cashea Attach A ${suffix}`, slug: `cashea-attach-a-${suffix}`, is_active: true },
      { id: storeB, name: `Cashea Attach B ${suffix}`, slug: `cashea-attach-b-${suffix}`, is_active: true },
      { id: storeInactive, name: `Cashea Attach Off ${suffix}`, slug: `cashea-attach-off-${suffix}`, is_active: false },
    ])
    .throwOnError();

  await fixtures
    .from("user_business_access")
    .insert([
      { user_id: employeeId, business_id: storeA },
      { user_id: employeeId, business_id: storeInactive },
    ])
    .throwOnError();

  assert.ifError((await employee.auth.signInWithPassword(credentials)).error);
  assert.ifError((await admin.auth.signInWithPassword({ email: "maria@tienda.com", password: "password123" })).error);
  const { data: adminProfile } = await fixtures
    .from("users")
    .select("id")
    .eq("email", "maria@tienda.com")
    .single()
    .throwOnError();

  const today = caracasToday();
  const yesterday = shiftDate(today, -1);

  await admin
    .from("exchange_rates")
    .insert([
      { business_id: storeA, rate: 40, source: "manual", updated_by: adminProfile.id },
      { business_id: storeB, rate: 40, source: "manual", updated_by: adminProfile.id },
    ])
    .throwOnError();

  await admin
    .from("products")
    .insert([
      {
        id: productA,
        business_id: storeA,
        code: `A153-${suffix.slice(0, 4)}`,
        description: "Calzado prueba #153",
        stock: 50,
        price_usd: 89,
        active: true,
      },
      {
        id: productReplace,
        business_id: storeA,
        code: `R153-${suffix.slice(0, 4)}`,
        description: "Calzado reemplazo #153",
        stock: 50,
        price_usd: 60,
        active: true,
      },
      {
        id: productB,
        business_id: storeB,
        code: `B153-${suffix.slice(0, 4)}`,
        description: "Calzado tienda B",
        stock: 20,
        price_usd: 50,
        active: true,
      },
    ])
    .throwOnError();

  const employeeApi = employee.schema("api");
  const adminApi = admin.schema("api");

  // 1. Employee confirms a $89 ordinary sale today and attaches a $90 Cashea order (discrepancy +$1)
  const { data: sale89Rows } = await employeeApi
    .rpc("confirm_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: productA, quantity: 1, price_usd: 89 }],
      p_exchange_rate: 40,
      p_surcharge_usd: 0,
    })
    .throwOnError();
  const sale89Id = sale89Rows[0].sale_id;

  const attachReqId = crypto.randomUUID();
  const attachPayload = {
    order_number: `DISC-${suffix}`,
    invoice_number: "FAC-89-90",
    total_usd: 90,
    paid_today_usd: 36,
    financed_usd: 54,
  };

  // Parallel idempotent retry with identical request_id must return the same order without duplicates
  const [firstAttach, retryAttach] = await Promise.all([
    employeeApi
      .rpc("attach_cashea_order", {
        p_business_id: storeA,
        p_request_id: attachReqId,
        p_sale_id: sale89Id,
        p_cashea: attachPayload,
      })
      .single()
      .throwOnError(),
    employeeApi
      .rpc("attach_cashea_order", {
        p_business_id: storeA,
        p_request_id: attachReqId,
        p_sale_id: sale89Id,
        p_cashea: attachPayload,
      })
      .single()
      .throwOnError(),
  ]);

  assert.equal(firstAttach.data.id, retryAttach.data.id);
  assert.equal(firstAttach.data.sale_total_usd, 89);
  assert.equal(firstAttach.data.total_usd, 90);
  assert.equal(firstAttach.data.discrepancy_usd, 1);
  assert.equal(firstAttach.data.has_pending_discrepancy, true);
  assert.ok(firstAttach.data.attached_at);

  const conflictRetry = await employeeApi.rpc("attach_cashea_order", {
    p_business_id: storeA,
    p_request_id: attachReqId,
    p_sale_id: sale89Id,
    p_cashea: { ...attachPayload, order_number: `OTHER-${suffix}` },
  });
  assert.match(conflictRetry.error?.message ?? "", /clave de confirmación ya se usó/i);

  // Verify Sale, Cashea list, Cashea detail, Sales summary, Cash close summary, and Dashboard preserve $89 billed total
  const { data: saleRow } = await employeeApi
    .from("sales")
    .select(
      "total_usd,surcharge_usd,cashea_order_id,cashea_order_total_usd,cashea_order_discrepancy_usd,has_cashea_discrepancy",
    )
    .eq("business_id", storeA)
    .eq("sale_id", sale89Id)
    .single()
    .throwOnError();
  assert.deepEqual(saleRow, {
    total_usd: 89,
    surcharge_usd: 0,
    cashea_order_id: firstAttach.data.id,
    cashea_order_total_usd: 90,
    cashea_order_discrepancy_usd: 1,
    has_cashea_discrepancy: true,
  });

  const { data: orderDetail } = await adminApi
    .rpc("get_cashea_order_detail", { p_business_id: storeA, p_order_id: firstAttach.data.id })
    .single()
    .throwOnError();
  assert.equal(orderDetail.sale_total_usd, 89);
  assert.equal(orderDetail.total_usd, 90);
  assert.equal(orderDetail.discrepancy_usd, 1);
  assert.equal(orderDetail.has_pending_discrepancy, true);

  const { data: closeOrders } = await adminApi
    .rpc("get_cashea_orders_for_cash_close", { p_business_id: storeA, p_date: today })
    .throwOnError();
  assert.equal(closeOrders.length, 1);
  assert.equal(closeOrders[0].sale_total_usd, 89);
  assert.equal(closeOrders[0].sale_total_ves, 3560);
  assert.equal(closeOrders[0].discrepancy_usd, 1);
  assert.equal(closeOrders[0].has_pending_discrepancy, true);

  const { data: salesSummaryRows } = await employeeApi
    .rpc("get_sales_summary", { p_business_id: storeA, p_from: today, p_to: today })
    .throwOnError();
  assert.equal(salesSummaryRows[0].total_usd, 89);
  assert.equal(salesSummaryRows[0].total_ves, 3560);
  assert.equal(salesSummaryRows[0].cashea_receivable_usd, 54);
  assert.equal(salesSummaryRows[0].net_usd, 35);

  const { data: dashboardRows } = await employee
    .rpc("get_dashboard_daily_metrics", { p_business_id: storeA })
    .throwOnError();
  assert.equal(dashboardRows[0].total_billed_usd, 89);
  assert.equal(dashboardRows[0].total_produced_usd, 35);

  // 2. Concurrent race between two sessions with different request_ids on the same sale: only one succeeds
  const { data: raceSaleRows } = await employeeApi
    .rpc("confirm_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: productA, quantity: 1, price_usd: 89 }],
      p_exchange_rate: 40,
      p_surcharge_usd: 0,
    })
    .throwOnError();
  const raceSaleId = raceSaleRows[0].sale_id;

  const raceResults = await Promise.all([
    employeeApi
      .rpc("attach_cashea_order", {
        p_business_id: storeA,
        p_request_id: crypto.randomUUID(),
        p_sale_id: raceSaleId,
        p_cashea: {
          order_number: `RACE-1-${suffix}`,
          invoice_number: "FAC-R1",
          total_usd: 89,
          paid_today_usd: 35,
          financed_usd: 54,
        },
      })
      .single(),
    adminApi
      .rpc("attach_cashea_order", {
        p_business_id: storeA,
        p_request_id: crypto.randomUUID(),
        p_sale_id: raceSaleId,
        p_cashea: {
          order_number: `RACE-2-${suffix}`,
          invoice_number: "FAC-R2",
          total_usd: 89,
          paid_today_usd: 35,
          financed_usd: 54,
        },
      })
      .single(),
  ]);

  const succeeded = raceResults.filter((result) => !result.error);
  const failed = raceResults.filter((result) => Boolean(result.error));
  assert.equal(succeeded.length, 1);
  assert.equal(failed.length, 1);
  assert.match(failed[0].error.message, /ya tiene una Orden Cashea/i);
  assert.equal(succeeded[0].data.discrepancy_usd, 0);
  assert.equal(succeeded[0].data.has_pending_discrepancy, false);

  const { data: raceOrders } = await adminApi
    .from("cashea_orders")
    .select("id")
    .eq("business_id", storeA)
    .eq("sale_id", raceSaleId)
    .throwOnError();
  assert.equal(raceOrders.length, 1);

  // 3. Past Caracas day with saved cash close: employee denied, admin allowed, saved cash close immutable
  const pastSaleId = crypto.randomUUID();
  await fixtures
    .from("sales")
    .insert({
      id: pastSaleId,
      business_id: storeA,
      user_id: employeeId,
      date: yesterday,
      time: "15:00:00",
      created_at: `${yesterday}T19:00:00Z`,
      exchange_rate: 40,
    })
    .throwOnError();
  await fixtures
    .from("transactions")
    .insert({
      business_id: storeA,
      sale_id: pastSaleId,
      product_id: productA,
      quantity: 1,
      price_usd: 89,
      price_ves: 3560,
      total_ves: 3560,
      exchange_rate: 40,
      user_id: employeeId,
      date: yesterday,
      time: "15:00:00",
      line_number: 1,
    })
    .throwOnError();
  const { data: savedCloseBefore } = await fixtures
    .from("cash_closes")
    .insert({
      business_id: storeA,
      date: yesterday,
      total_usd: 89,
      total_ves: 3560,
      exchange_rate: 40,
      closed_by: adminProfile.id,
    })
    .select("*")
    .single()
    .throwOnError();

  const pastAsEmployee = await employeeApi.rpc("attach_cashea_order", {
    p_business_id: storeA,
    p_request_id: crypto.randomUUID(),
    p_sale_id: pastSaleId,
    p_cashea: {
      order_number: `PAST-EMP-${suffix}`,
      invoice_number: "FAC-PE",
      total_usd: 90,
      paid_today_usd: 36,
      financed_usd: 54,
    },
  });
  assert.match(pastAsEmployee.error?.message ?? "", /otro día/i);

  const { data: pastAsAdmin } = await adminApi
    .rpc("attach_cashea_order", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_sale_id: pastSaleId,
      p_cashea: {
        order_number: `PAST-ADM-${suffix}`,
        invoice_number: "FAC-PA",
        total_usd: 90,
        paid_today_usd: 36,
        financed_usd: 54,
      },
    })
    .single()
    .throwOnError();
  assert.equal(pastAsAdmin.sale_date, yesterday);
  assert.equal(pastAsAdmin.sale_total_usd, 89);
  assert.equal(pastAsAdmin.total_usd, 90);
  assert.equal(pastAsAdmin.discrepancy_usd, 1);
  assert.equal(pastAsAdmin.has_pending_discrepancy, true);

  const { data: savedCloseAfter } = await fixtures
    .from("cash_closes")
    .select("*")
    .eq("id", savedCloseBefore.id)
    .single()
    .throwOnError();
  assert.deepEqual(savedCloseAfter, savedCloseBefore);

  // 4. Cross-business and unauthorized business rejection
  const { data: saleBRows } = await adminApi
    .rpc("confirm_sale", {
      p_business_id: storeB,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: productB, quantity: 1, price_usd: 50 }],
      p_exchange_rate: 40,
      p_surcharge_usd: 0,
    })
    .throwOnError();
  const saleBId = saleBRows[0].sale_id;

  const crossBizSale = await employeeApi.rpc("attach_cashea_order", {
    p_business_id: storeA,
    p_request_id: crypto.randomUUID(),
    p_sale_id: saleBId,
    p_cashea: {
      order_number: `XB-${suffix}`,
      invoice_number: "FAC-XB",
      total_usd: 50,
      paid_today_usd: 20,
      financed_usd: 30,
    },
  });
  assert.match(crossBizSale.error?.message ?? "", /otro negocio/i);

  const unauthorizedBiz = await employeeApi.rpc("attach_cashea_order", {
    p_business_id: storeB,
    p_request_id: crypto.randomUUID(),
    p_sale_id: saleBId,
    p_cashea: {
      order_number: `NOACC-${suffix}`,
      invoice_number: "FAC-NA",
      total_usd: 50,
      paid_today_usd: 20,
      financed_usd: 30,
    },
  });
  assert.match(unauthorizedBiz.error?.message ?? "", /no autorizado/i);

  // 5. Replacement sale: late attach does not modify return result or create surcharge
  const { data: origCasheaSaleId } = await admin
    .rpc("create_cashea_sale", {
      p_business_id: storeA,
      p_items: [{ product_id: productReplace, quantity: 1, price_usd: 60, price_ves: 2400 }],
      p_exchange_rate: 40,
      p_cashea: {
        order_number: `ORIG-R-${suffix}`,
        invoice_number: "FAC-OR",
        total_usd: 60,
        paid_today_usd: 24,
        financed_usd: 36,
      },
    })
    .throwOnError();
  const { data: origOrder } = await adminApi
    .from("cashea_orders")
    .select("id")
    .eq("business_id", storeA)
    .eq("sale_id", origCasheaSaleId)
    .single()
    .throwOnError();

  const { data: replReturn } = await admin
    .rpc("process_cashea_return", {
      p_business_id: storeA,
      p_order_id: origOrder.id,
      p_mode: "replace_cash",
      p_returned_items: [{ product_id: productReplace, quantity: 1 }],
      p_exchange_rate: 40,
      p_note: "Cambio contado prueba #153",
      p_new_items: [{ product_id: productReplace, quantity: 1, price_usd: 60, price_ves: 2400 }],
    })
    .throwOnError();

  const { data: returnBefore } = await fixtures
    .from("returns")
    .select("*")
    .eq("id", replReturn.return_id)
    .single()
    .throwOnError();

  const { data: lateReplOrder } = await adminApi
    .rpc("attach_cashea_order", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_sale_id: replReturn.replacement_sale_id,
      p_cashea: {
        order_number: `REPL-LATE-${suffix}`,
        invoice_number: "FAC-RL",
        total_usd: 61,
        paid_today_usd: 25,
        financed_usd: 36,
      },
    })
    .single()
    .throwOnError();
  assert.equal(lateReplOrder.sale_total_usd, 60);
  assert.equal(lateReplOrder.discrepancy_usd, 1);
  assert.equal(lateReplOrder.has_pending_discrepancy, true);

  const { data: returnAfter } = await fixtures
    .from("returns")
    .select("*")
    .eq("id", replReturn.return_id)
    .single()
    .throwOnError();
  assert.deepEqual(returnAfter, returnBefore);

  const { data: replSaleRow } = await adminApi
    .from("sales")
    .select("total_usd,surcharge_usd,surcharge_ves,has_cashea_discrepancy")
    .eq("business_id", storeA)
    .eq("sale_id", replReturn.replacement_sale_id)
    .single()
    .throwOnError();
  assert.deepEqual(replSaleRow, {
    total_usd: 60,
    surcharge_usd: 0,
    surcharge_ves: 0,
    has_cashea_discrepancy: true,
  });

  console.log("check-cashea-attach-api: all assertions passed");
} finally {
  const businessIds = [storeA, storeB, storeInactive];
  for (const table of [
    "cash_closes",
    "return_items",
    "inventory_movements",
    "transactions",
    "returns",
    "cashea_orders",
    "sales",
    "products",
    "exchange_rates",
    "user_business_access",
  ]) {
    await fixtures.from(table).delete().in("business_id", businessIds).throwOnError();
  }
  await fixtures.from("businesses").delete().in("id", businessIds).throwOnError();
  assert.ifError((await fixtures.auth.admin.deleteUser(employeeId)).error);
}
