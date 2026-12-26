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
const productA1 = crypto.randomUUID();
const productA2 = crypto.randomUUID();
const productLegacy = crypto.randomUUID();
const productB1 = crypto.randomUUID();
const credentials = { email: `sales-api-${suffix}@example.com`, password: crypto.randomUUID() };
const PAGE_SIZE = 1000;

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

function caracasToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas" }).format(new Date());
}

function shiftDate(isoDate, deltaDays) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return shifted.toISOString().slice(0, 10);
}

const anonApi = anonClient.schema("api");
assert.equal((await anonApi.from("sales").select("id")).status, 401);
assert.equal((await anonApi.from("sale_lines").select("id")).status, 401);
assert.equal((await anonApi.from("billed_operations").select("id")).status, 401);
assert.equal((await anonApi.rpc("get_sales_summary", { p_business_id: storeA })).status, 401);

const { data: createdUser, error: userError } = await fixtures.auth.admin.createUser({
  ...credentials,
  email_confirm: true,
});
assert.ifError(userError);
const userId = createdUser.user.id;

try {
  await fixtures
    .from("businesses")
    .insert([
      { id: storeA, name: `Ventas A ${suffix}`, slug: `ventas-a-${suffix}`, is_active: true },
      { id: storeB, name: `Ventas B ${suffix}`, slug: `ventas-b-${suffix}`, is_active: true },
    ])
    .throwOnError();

  const assignment = { user_id: userId, business_id: storeA };
  await fixtures.from("user_business_access").insert(assignment).throwOnError();

  assert.ifError((await employee.auth.signInWithPassword(credentials)).error);
  assert.ifError((await admin.auth.signInWithPassword({ email: "maria@tienda.com", password: "password123" })).error);

  await admin
    .from("products")
    .insert([
      {
        id: productA1,
        business_id: storeA,
        code: `S146-A1-${suffix.slice(0, 4)}`,
        description: "Zapato original A1",
        stock: 2500,
        price_usd: 20,
        active: true,
      },
      {
        id: productA2,
        business_id: storeA,
        code: `S146-A2-${suffix.slice(0, 4)}`,
        description: "Zapato original A2",
        stock: 500,
        price_usd: 35,
        active: true,
      },
      {
        id: productLegacy,
        business_id: storeA,
        code: `S146-LG-${suffix.slice(0, 4)}`,
        description: "Zapato legado A3",
        stock: 2500,
        price_usd: 18,
        active: true,
      },
      {
        id: productB1,
        business_id: storeB,
        code: `S146-B1-${suffix.slice(0, 4)}`,
        description: "Zapato tienda B",
        stock: 100,
        price_usd: 40,
        active: true,
      },
    ])
    .throwOnError();

  const today = caracasToday();
  const tieDay = shiftDate(today, -3);
  const tieTimestamp = `${tieDay}T18:30:00Z`;

  // 1. Mixed operations on today in Store A
  const { data: multiLineSaleId } = await employee
    .rpc("create_sale", {
      p_business_id: storeA,
      p_items: [
        { product_id: productA1, quantity: 2, price_usd: 20, price_ves: 1800 },
        { product_id: productA1, quantity: 1, price_usd: 25, price_ves: 2250 },
      ],
      p_exchange_rate: 90,
    })
    .throwOnError();

  const { data: regErrSaleId } = await admin
    .rpc("create_cashea_sale", {
      p_business_id: storeA,
      p_items: [{ product_id: productA2, quantity: 1, price_usd: 35, price_ves: 3150 }],
      p_exchange_rate: 90,
      p_cashea: {
        order_number: `ERR-${suffix}`,
        invoice_number: `FE-${suffix}`,
        total_usd: 35,
        paid_today_usd: 15,
        financed_usd: 20,
      },
    })
    .throwOnError();

  const { data: regErrOrder } = await fixtures
    .from("cashea_orders")
    .select("id")
    .eq("sale_id", regErrSaleId)
    .single()
    .throwOnError();
  await admin
    .rpc("void_cashea_order", {
      p_business_id: storeA,
      p_order_id: regErrOrder.id,
      p_reason: "registration_error",
      p_note: "Orden duplicada",
    })
    .throwOnError();

  const { data: casheaOriginSaleId } = await admin
    .rpc("create_cashea_sale", {
      p_business_id: storeA,
      p_items: [{ product_id: productA2, quantity: 1, price_usd: 35, price_ves: 3150 }],
      p_exchange_rate: 90,
      p_cashea: {
        order_number: `ORG-${suffix}`,
        invoice_number: `FO-${suffix}`,
        total_usd: 35,
        paid_today_usd: 15,
        financed_usd: 20,
      },
    })
    .throwOnError();

  const { data: casheaOriginOrder } = await fixtures
    .from("cashea_orders")
    .select("id")
    .eq("sale_id", casheaOriginSaleId)
    .single()
    .throwOnError();

  const { data: casheaReturn } = await admin
    .rpc("process_cashea_return", {
      p_business_id: storeA,
      p_order_id: casheaOriginOrder.id,
      p_mode: "replace_cash",
      p_returned_items: [{ product_id: productA2, quantity: 1, price_usd: 35, price_ves: 3150 }],
      p_exchange_rate: 90,
      p_note: "Cambio tras anulación Cashea",
      p_new_items: [{ product_id: productA1, quantity: 1, price_usd: 20, price_ves: 1800 }],
      p_new_cashea: null,
      p_use_order_total_credit: false,
    })
    .throwOnError();

  const { data: casheaReplOriginSaleId } = await admin
    .rpc("create_cashea_sale", {
      p_business_id: storeA,
      p_items: [{ product_id: productA2, quantity: 1, price_usd: 35, price_ves: 3150 }],
      p_exchange_rate: 90,
      p_cashea: {
        order_number: `OCR-${suffix}`,
        invoice_number: `FOCR-${suffix}`,
        total_usd: 35,
        paid_today_usd: 15,
        financed_usd: 20,
      },
    })
    .throwOnError();

  const { data: casheaReplOriginOrder } = await fixtures
    .from("cashea_orders")
    .select("id")
    .eq("sale_id", casheaReplOriginSaleId)
    .single()
    .throwOnError();

  const { data: casheaReplReturn } = await admin
    .rpc("process_cashea_return", {
      p_business_id: storeA,
      p_order_id: casheaReplOriginOrder.id,
      p_mode: "replace_cashea",
      p_returned_items: [{ product_id: productA2, quantity: 1, price_usd: 35, price_ves: 3150 }],
      p_exchange_rate: 90,
      p_note: "Reemplazo Cashea tras anulación",
      p_new_items: [{ product_id: productA2, quantity: 1, price_usd: 35, price_ves: 3150 }],
      p_new_cashea: {
        order_number: `RCR-${suffix}`,
        invoice_number: `FRCR-${suffix}`,
        total_usd: 35,
        paid_today_usd: 15,
        financed_usd: 20,
      },
      p_use_order_total_credit: false,
    })
    .throwOnError();

  const { data: liveCasheaSaleId } = await admin
    .rpc("create_cashea_sale", {
      p_business_id: storeA,
      p_items: [{ product_id: productA2, quantity: 1, price_usd: 35, price_ves: 3150 }],
      p_exchange_rate: 90,
      p_cashea: {
        order_number: `LIV-${suffix}`,
        invoice_number: `FLIV-${suffix}`,
        total_usd: 35,
        paid_today_usd: 15,
        financed_usd: 20,
      },
    })
    .throwOnError();

  const { data: liveCasheaOrder } = await fixtures
    .from("cashea_orders")
    .select("id")
    .eq("sale_id", liveCasheaSaleId)
    .single()
    .throwOnError();

  const { data: liveCasheaExchange } = await admin
    .rpc("process_return", {
      p_business_id: storeA,
      p_type: "exchange",
      p_returned_items: [{ product_id: productA2, quantity: 1, price_usd: 35, price_ves: 3150 }],
      p_new_items: [{ product_id: productA1, quantity: 2, price_usd: 20, price_ves: 1800 }],
      p_exchange_rate: 90,
      p_notes: "Cambio con Orden Cashea vigente",
      p_origin_sale_id: liveCasheaSaleId,
      p_pending_cashea_order_id: liveCasheaOrder.id,
    })
    .throwOnError();

  const { data: ordinaryExchange } = await admin
    .rpc("process_return", {
      p_business_id: storeA,
      p_type: "exchange",
      p_returned_items: [{ product_id: productA1, quantity: 1, price_usd: 20, price_ves: 1800 }],
      p_new_items: [
        { product_id: productA1, quantity: 1, price_usd: 20, price_ves: 1800 },
        { product_id: productA2, quantity: 1, price_usd: 35, price_ves: 3150 },
      ],
      p_exchange_rate: 90,
      p_notes: "Cambio ordinario",
    })
    .throwOnError();

  await admin
    .rpc("process_return", {
      p_business_id: storeA,
      p_type: "refund",
      p_returned_items: [{ product_id: productA1, quantity: 1, price_usd: 20, price_ves: 1800 }],
      p_new_items: null,
      p_exchange_rate: 90,
      p_notes: "Devolución sin reemplazo",
    })
    .throwOnError();

  // Two legacy deliveries sharing exact date, time, created_at, user_id, and product_id
  const legacyRecordedId = crypto.randomUUID();
  const legacyReferenceId = crypto.randomUUID();
  const legacyTimestamp = `${today}T15:00:00Z`;
  await fixtures
    .from("transactions")
    .insert([
      {
        id: legacyRecordedId,
        business_id: storeA,
        product_id: productLegacy,
        quantity: 1,
        price_usd: 18,
        price_ves: 1620,
        exchange_rate: 90,
        user_id: userId,
        date: today,
        time: "11:00:00",
        created_at: legacyTimestamp,
      },
      {
        id: legacyReferenceId,
        business_id: storeA,
        product_id: productLegacy,
        quantity: 1,
        price_usd: 18,
        price_ves: 1620,
        exchange_rate: 90,
        user_id: userId,
        date: today,
        time: "11:00:00",
        created_at: legacyTimestamp,
      },
    ])
    .throwOnError();

  await fixtures
    .from("transactions")
    .update({ product_code: null, product_description: null })
    .eq("id", legacyReferenceId)
    .throwOnError();

  // Store B sale to verify multi-business isolation
  await admin
    .rpc("create_sale", {
      p_business_id: storeB,
      p_items: [{ product_id: productB1, quantity: 1, price_usd: 40, price_ves: 3600 }],
      p_exchange_rate: 90,
    })
    .throwOnError();

  // Edit catalog after sales to verify historical vs current reference
  await admin
    .schema("api")
    .rpc("edit_product", {
      p_business_id: storeA,
      p_product_id: productA1,
      p_code: `ED-A1-${suffix.slice(0, 4)}`,
      p_description: "Zapato editado A1",
      p_price_usd: 49,
    })
    .throwOnError();

  await admin
    .schema("api")
    .rpc("edit_product", {
      p_business_id: storeA,
      p_product_id: productLegacy,
      p_code: `ED-LG-${suffix.slice(0, 4)}`,
      p_description: "Zapato legado editado A3",
      p_price_usd: 29,
    })
    .throwOnError();

  const employeeApi = employee.schema("api");

  // 2. Verify today's mixed dataset via api.* and compare with legacy public.*
  const todaySales = await readAll(() =>
    employeeApi
      .from("sales")
      .select("*")
      .eq("business_id", storeA)
      .eq("date", today)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false }),
  );
  assert.equal(todaySales.length, 9);
  assert.equal(todaySales.filter((sale) => sale.source_kind === "legacy").length, 2);

  const multiSale = todaySales.find((sale) => sale.sale_id === multiLineSaleId);
  assert.ok(multiSale);
  assert.equal(multiSale.line_count, 2);
  assert.equal(multiSale.quantity, 3);
  assert.equal(multiSale.total_usd, 65);
  assert.deepEqual(
    multiSale.lines
      .map((line) => ({
        code: line.product_code,
        description: line.product_description,
        isRef: line.is_current_product_reference,
        qty: line.quantity,
        price: line.price_usd,
      }))
      .sort((a, b) => a.price - b.price),
    [
      { code: `S146-A1-${suffix.slice(0, 4)}`, description: "Zapato original A1", isRef: false, qty: 2, price: 20 },
      { code: `S146-A1-${suffix.slice(0, 4)}`, description: "Zapato original A1", isRef: false, qty: 1, price: 25 },
    ],
  );

  const legacyRecorded = todaySales.find((sale) => sale.id === `legacy:${legacyRecordedId}`);
  const legacyReference = todaySales.find((sale) => sale.id === `legacy:${legacyReferenceId}`);
  assert.equal(legacyRecorded.lines[0].product_code, `S146-LG-${suffix.slice(0, 4)}`);
  assert.equal(legacyRecorded.lines[0].is_current_product_reference, false);
  assert.equal(legacyReference.lines[0].product_code, `ED-LG-${suffix.slice(0, 4)}`);
  assert.equal(legacyReference.lines[0].product_description, "Zapato legado editado A3");
  assert.equal(legacyReference.lines[0].is_current_product_reference, true);
  assert.equal(legacyReference.lines[0].price_usd, 18);

  const regErrSale = todaySales.find((sale) => sale.sale_id === regErrSaleId);
  assert.equal(regErrSale.cashea_order_id, null);

  const originSale = todaySales.find((sale) => sale.sale_id === casheaOriginSaleId);
  assert.equal(originSale.cashea_order_status, "voided");
  assert.equal(originSale.cashea_order_void_reason, "customer_return");
  assert.equal(originSale.origin_return_id, casheaReturn.return_id);

  const replacementSale = todaySales.find((sale) => sale.sale_id === casheaReturn.replacement_sale_id);
  assert.ok(replacementSale);
  assert.equal(replacementSale.replacement_return_id, casheaReturn.return_id);

  const casheaReplacementSale = todaySales.find((sale) => sale.sale_id === casheaReplReturn.replacement_sale_id);
  assert.ok(casheaReplacementSale);
  assert.equal(casheaReplacementSale.replacement_return_id, casheaReplReturn.return_id);
  assert.equal(casheaReplacementSale.cashea_order_number, `RCR-${suffix}`);
  assert.equal(casheaReplacementSale.cashea_order_status, "pending");

  const liveSale = todaySales.find((sale) => sale.sale_id === liveCasheaSaleId);
  assert.ok(liveSale);
  assert.equal(liveSale.cashea_order_number, `LIV-${suffix}`);
  assert.equal(liveSale.cashea_order_status, "pending");
  assert.equal(liveSale.origin_return_id, liveCasheaExchange.id);

  // Filter by sale_id
  const { data: filteredBySale } = await employeeApi
    .from("sales")
    .select("id,sale_id,line_count")
    .eq("business_id", storeA)
    .eq("sale_id", multiLineSaleId)
    .throwOnError();
  assert.deepEqual(filteredBySale, [{ id: `sale:${multiLineSaleId}`, sale_id: multiLineSaleId, line_count: 2 }]);

  // Verify api.sale_lines excludes exchange exits
  const todaySaleLines = await readAll(() =>
    employeeApi
      .from("sale_lines")
      .select("id,sale_id,source_kind,product_code,is_current_product_reference,price_usd")
      .eq("business_id", storeA)
      .eq("date", today)
      .order("created_at")
      .order("id"),
  );
  assert.equal(todaySaleLines.length, 10);

  // Verify api.billed_operations includes ordinary & live-Cashea exchanges and excludes refund
  const todayBilled = await readAll(() =>
    employeeApi
      .from("billed_operations")
      .select("*")
      .eq("business_id", storeA)
      .eq("date", today)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false }),
  );
  assert.equal(todayBilled.length, 11);
  assert.equal(todayBilled.filter((op) => op.counts_as_sale).length, 9);
  const exchangeOp = todayBilled.find((op) => op.return_id === ordinaryExchange.id);
  assert.ok(exchangeOp);
  assert.equal(exchangeOp.operation_kind, "exchange");
  assert.equal(exchangeOp.counts_as_sale, false);
  assert.equal(exchangeOp.line_count, 2);
  assert.equal(exchangeOp.units, 2);
  assert.equal(exchangeOp.total_usd, 55);

  const liveExchangeOp = todayBilled.find((op) => op.return_id === liveCasheaExchange.id);
  assert.ok(liveExchangeOp);
  assert.equal(liveExchangeOp.operation_kind, "exchange");
  assert.equal(liveExchangeOp.counts_as_sale, false);
  assert.equal(liveExchangeOp.units, 2);
  assert.equal(liveExchangeOp.total_usd, 40);

  for (const replSaleId of [casheaReturn.replacement_sale_id, casheaReplReturn.replacement_sale_id]) {
    const replacementOp = todayBilled.find((op) => op.sale_id === replSaleId);
    assert.ok(replacementOp);
    assert.equal(replacementOp.counts_as_sale, true);
    assert.equal(replacementOp.is_replacement_sale, true);
  }

  // Non-circular comparison directly against legacy public.transactions & public.sales reads
  const legacyTodayTx = await readAll(() =>
    employee
      .from("transactions")
      .select("id,sale_id,return_id,quantity,price_usd,total_usd")
      .eq("business_id", storeA)
      .eq("date", today)
      .order("id"),
  );
  const { data: legacyTodaySaleHeaders } = await employee
    .from("sales")
    .select("id")
    .eq("business_id", storeA)
    .eq("date", today)
    .throwOnError();
  assert.equal(legacyTodaySaleHeaders.length, 7);

  const legacySaleKeys = new Set();
  const legacyBilledKeys = new Set();
  for (const row of legacyTodayTx) {
    if (row.sale_id) {
      legacySaleKeys.add(`sale:${row.sale_id}`);
      legacyBilledKeys.add(`sale:${row.sale_id}`);
    } else if (row.return_id) {
      legacyBilledKeys.add(`exchange:${row.return_id}`);
    } else {
      legacySaleKeys.add(`legacy:${row.id}`);
      legacyBilledKeys.add(`legacy:${row.id}`);
    }
  }
  assert.equal(todaySales.length, legacySaleKeys.size);
  assert.equal(todayBilled.length, legacyBilledKeys.size);
  assert.deepEqual(
    todaySaleLines.map((line) => ({ id: line.id, price_usd: line.price_usd })).sort((a, b) => a.id.localeCompare(b.id)),
    legacyTodayTx
      .filter((row) => row.return_id === null)
      .map((row) => ({ id: row.id, price_usd: row.price_usd }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  );
  assert.equal(
    todayBilled.reduce((sum, op) => sum + op.units, 0),
    legacyTodayTx.reduce((sum, row) => sum + row.quantity, 0),
  );
  assert.equal(
    todayBilled.reduce((sum, op) => sum + op.total_usd, 0),
    legacyTodayTx.reduce((sum, row) => sum + row.total_usd, 0),
  );

  // Compare new api.* contracts against legacy public.* contracts
  const { data: apiSummary } = await employeeApi
    .rpc("get_sales_summary", { p_business_id: storeA, p_from: today, p_to: today })
    .single()
    .throwOnError();
  const { data: legacySummary } = await employee
    .rpc("get_sales_summary", { p_business_id: storeA, p_from: today, p_to: today })
    .single()
    .throwOnError();
  assert.deepEqual(apiSummary, legacySummary);
  assert.equal(apiSummary.sales_count, todaySales.length);

  const { data: cashCloseSummary } = await employee
    .rpc("get_cash_close_summary", { p_business_id: storeA, p_date: today })
    .single()
    .throwOnError();
  assert.equal(cashCloseSummary.billed_operations, todayBilled.length);
  assert.equal(
    cashCloseSummary.total_units_sold,
    todayBilled.reduce((sum, op) => sum + op.units, 0),
  );

  const { data: dashboardDaily } = await employee
    .rpc("get_dashboard_daily_metrics", { p_business_id: storeA })
    .single()
    .throwOnError();
  assert.equal(dashboardDaily.billed_operations, todayBilled.length);
  assert.equal(dashboardDaily.units_sold, cashCloseSummary.total_units_sold);

  const { data: dashboardPeriod } = await employee
    .rpc("get_dashboard_sales_period", { p_business_id: storeA, p_period: "today" })
    .throwOnError();
  assert.equal(dashboardPeriod[0].current_operations, todayBilled.length);

  // Store B isolation
  assert.deepEqual((await employeeApi.from("sales").select("id").eq("business_id", storeB).throwOnError()).data, []);
  assert.deepEqual(
    (await employeeApi.from("billed_operations").select("id").eq("business_id", storeB).throwOnError()).data,
    [],
  );
  assert.equal(
    (await employeeApi.rpc("get_sales_summary", { p_business_id: storeB })).error?.message,
    "Negocio inexistente, inactivo o no autorizado",
  );

  // 3. Multi-page pagination (>1,000 rows) with identical date & timestamp ties
  const groupedCount = 520;
  const legacyCount = 520;
  const exchangeCount = 10;
  const totalSalesTieDay = groupedCount + legacyCount; // 1,040 (> PAGE_SIZE)
  const totalBilledTieDay = totalSalesTieDay + exchangeCount; // 1,050 (> PAGE_SIZE)

  const saleHeaders = Array.from({ length: groupedCount }, () => ({
    id: crypto.randomUUID(),
    business_id: storeA,
    user_id: userId,
    date: tieDay,
    time: "14:30:00",
    created_at: tieTimestamp,
  }));
  await fixtures.from("sales").insert(saleHeaders).throwOnError();

  const groupedLines = saleHeaders.map((header) => ({
    business_id: storeA,
    sale_id: header.id,
    product_id: productA1,
    quantity: 1,
    price_usd: 20,
    price_ves: 1800,
    exchange_rate: 90,
    user_id: userId,
    date: tieDay,
    time: "14:30:00",
    created_at: tieTimestamp,
  }));
  const legacyLines = Array.from({ length: legacyCount }, () => ({
    business_id: storeA,
    sale_id: null,
    return_id: null,
    product_id: productLegacy,
    quantity: 1,
    price_usd: 18,
    price_ves: 1620,
    exchange_rate: 90,
    user_id: userId,
    date: tieDay,
    time: "14:30:00",
    created_at: tieTimestamp,
  }));

  const exchangeHeaders = Array.from({ length: exchangeCount }, () => ({
    id: crypto.randomUUID(),
    business_id: storeA,
    type: "exchange",
    credit_usd: 15,
    credit_ves: 1350,
    difference_usd: 5,
    difference_ves: 450,
    exchange_rate: 90,
    user_id: userId,
    date: tieDay,
    time: "14:30:00",
    created_at: tieTimestamp,
  }));
  await fixtures.from("returns").insert(exchangeHeaders).throwOnError();

  const exchangeLines = exchangeHeaders.map((header) => ({
    business_id: storeA,
    sale_id: null,
    return_id: header.id,
    product_id: productA1,
    quantity: 1,
    price_usd: 20,
    price_ves: 1800,
    exchange_rate: 90,
    user_id: userId,
    date: tieDay,
    time: "14:30:00",
    created_at: tieTimestamp,
  }));

  const allBulkLines = [...groupedLines, ...legacyLines, ...exchangeLines];
  for (let offset = 0; offset < allBulkLines.length; offset += 250) {
    await fixtures
      .from("transactions")
      .insert(allBulkLines.slice(offset, offset + 250))
      .throwOnError();
  }

  const pagedSales = await readAll(() =>
    employeeApi
      .from("sales")
      .select("id,source_kind,date,created_at")
      .eq("business_id", storeA)
      .eq("date", tieDay)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false }),
  );
  assert.equal(pagedSales.length, totalSalesTieDay);
  assert.equal(new Set(pagedSales.map((row) => row.id)).size, totalSalesTieDay);

  const pagedBilled = await readAll(() =>
    employeeApi
      .from("billed_operations")
      .select("id,operation_kind,counts_as_sale,date,created_at")
      .eq("business_id", storeA)
      .eq("date", tieDay)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false }),
  );
  assert.equal(pagedBilled.length, totalBilledTieDay);
  assert.equal(new Set(pagedBilled.map((row) => row.id)).size, totalBilledTieDay);
  assert.equal(pagedBilled.filter((row) => row.counts_as_sale).length, totalSalesTieDay);

  const legacyPagedTx = await readAll(() =>
    employee
      .from("transactions")
      .select("id,sale_id,return_id")
      .eq("business_id", storeA)
      .eq("date", tieDay)
      .order("id"),
  );
  assert.equal(legacyPagedTx.length, totalBilledTieDay);
  assert.equal(legacyPagedTx.filter((row) => row.return_id === null).length, totalSalesTieDay);

  const { data: tieDaySummary } = await employeeApi
    .rpc("get_sales_summary", { p_business_id: storeA, p_from: tieDay, p_to: tieDay })
    .single()
    .throwOnError();
  const { data: tieDayLegacySummary } = await employee
    .rpc("get_sales_summary", { p_business_id: storeA, p_from: tieDay, p_to: tieDay })
    .single()
    .throwOnError();
  assert.deepEqual(tieDaySummary, tieDayLegacySummary);
  assert.equal(tieDaySummary.sales_count, totalSalesTieDay);

  const { data: unclosedDays } = await employee
    .rpc("get_unclosed_cash_close_days", { p_business_id: storeA })
    .throwOnError();
  const unclosedTieDay = unclosedDays.find((day) => day.date === tieDay);
  assert.ok(unclosedTieDay);
  assert.equal(unclosedTieDay.billed_operations, totalBilledTieDay);

  // 4. Revoke access and deactivate user
  await fixtures.from("user_business_access").delete().match(assignment).throwOnError();
  assert.deepEqual((await employeeApi.from("sales").select("id").throwOnError()).data, []);
  assert.deepEqual((await employeeApi.from("sale_lines").select("id").throwOnError()).data, []);
  assert.deepEqual((await employeeApi.from("billed_operations").select("id").throwOnError()).data, []);
  assert.equal(
    (await employeeApi.rpc("get_sales_summary", { p_business_id: storeA })).error?.message,
    "Negocio inexistente, inactivo o no autorizado",
  );

  await fixtures.from("user_business_access").insert(assignment).throwOnError();
  await fixtures.from("users").update({ is_active: false }).eq("id", userId).throwOnError();
  assert.deepEqual((await employeeApi.from("sales").select("id").throwOnError()).data, []);
  assert.equal(
    (await employeeApi.rpc("get_sales_summary", { p_business_id: storeA })).error?.message,
    "Negocio inexistente, inactivo o no autorizado",
  );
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
  assert.ifError((await fixtures.auth.admin.deleteUser(userId)).error);
}
