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
const productId = crypto.randomUUID();
const credentials = { email: `rates-${suffix}@example.com`, password: crypto.randomUUID() };

const anonApi = anonClient.schema("api");
assert.equal((await anonApi.from("exchange_rates").select("id")).status, 401);
assert.equal((await anonApi.rpc("get_current_exchange_rate", { p_business_id: storeA })).status, 401);
assert.equal((await anonApi.rpc("record_exchange_rate", { p_business_id: storeA, p_rate: 91.2345 })).status, 401);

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
      { id: storeA, name: `Tasas A ${suffix}`, slug: `tasas-a-${suffix}`, is_active: true },
      { id: storeB, name: `Tasas B ${suffix}`, slug: `tasas-b-${suffix}`, is_active: true },
    ])
    .throwOnError();

  await fixtures
    .from("exchange_rates")
    .insert({ business_id: storeB, rate: 88.25, source: "manual", updated_by: userId })
    .throwOnError();

  const assignment = { user_id: userId, business_id: storeA };
  await fixtures.from("user_business_access").insert(assignment).throwOnError();
  assert.ifError((await employee.auth.signInWithPassword(credentials)).error);

  await employee
    .from("products")
    .insert({
      id: productId,
      business_id: storeA,
      code: `R145-${suffix.slice(0, 6)}`,
      description: "Calzado tasa 145",
      stock: 20,
      price_usd: 16.4,
      active: true,
    })
    .throwOnError();

  const employeeApi = employee.schema("api");
  const { data: initialRate } = await employeeApi
    .rpc("get_current_exchange_rate", { p_business_id: storeA })
    .maybeSingle()
    .throwOnError();
  assert.equal(initialRate, null);

  assert.equal(
    (await employeeApi.rpc("get_current_exchange_rate", { p_business_id: storeB })).error?.message,
    "Negocio inexistente, inactivo o no autorizado",
  );
  assert.equal(
    (await employeeApi.rpc("record_exchange_rate", { p_business_id: storeB, p_rate: 91.2345 })).error?.message,
    "Negocio inexistente, inactivo o no autorizado",
  );
  assert.deepEqual(
    (await employeeApi.from("exchange_rates").select("id").eq("business_id", storeB).throwOnError()).data,
    [],
  );

  assert.equal(
    (await employeeApi.rpc("record_exchange_rate", { p_business_id: storeA, p_rate: 0 })).error?.message,
    "La tasa de cambio debe ser mayor a 0",
  );
  assert.equal(
    (await employeeApi.rpc("record_exchange_rate", { p_business_id: storeA, p_rate: 91.23456 })).error?.message,
    "La tasa de cambio admite como máximo cuatro decimales",
  );

  const { data: pastSaleId } = await employee
    .rpc("create_sale", {
      p_business_id: storeA,
      p_items: [{ product_id: productId, quantity: 1, price_usd: 16.4, price_ves: 1312 }],
      p_exchange_rate: 80,
    })
    .throwOnError();

  const { data: firstRecorded } = await employeeApi
    .rpc("record_exchange_rate", { p_business_id: storeA, p_rate: 85.5, p_source: "manual" })
    .single()
    .throwOnError();
  assert.equal(firstRecorded.rate, 85.5);
  assert.equal(firstRecorded.updated_by, userId);

  const { data: latestRecorded } = await employeeApi
    .rpc("record_exchange_rate", { p_business_id: storeA, p_rate: 91.2345, p_source: "manual" })
    .single()
    .throwOnError();
  assert.equal(latestRecorded.rate, 91.2345);
  assert.equal(latestRecorded.updated_by, userId);

  const { data: currentRate } = await employeeApi
    .rpc("get_current_exchange_rate", { p_business_id: storeA })
    .single()
    .throwOnError();
  assert.equal(currentRate.id, latestRecorded.id);
  assert.equal(currentRate.rate, 91.2345);

  const { data: history } = await employeeApi
    .from("exchange_rates")
    .select("id,rate,source")
    .eq("business_id", storeA)
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .throwOnError();
  assert.deepEqual(
    history.map(({ rate }) => rate),
    [91.2345, 85.5],
  );

  const { data: dashboardMetrics } = await employee
    .rpc("get_dashboard_daily_metrics", { p_business_id: storeA })
    .single()
    .throwOnError();
  assert.equal(dashboardMetrics.exchange_rate, 91.2345);

  const { data: storeBRates } = await fixtures
    .from("exchange_rates")
    .select("rate")
    .eq("business_id", storeB)
    .throwOnError();
  assert.deepEqual(
    storeBRates.map(({ rate }) => rate),
    [88.25],
  );

  const { data: pastTx } = await fixtures
    .from("transactions")
    .select("exchange_rate,price_usd,price_ves,total_ves")
    .eq("sale_id", pastSaleId)
    .single()
    .throwOnError();
  assert.deepEqual(pastTx, { exchange_rate: 80, price_usd: 16.4, price_ves: 1312, total_ves: 1312 });

  // Revocar acceso operativo y desactivar cuenta.
  await fixtures.from("user_business_access").delete().match(assignment).throwOnError();
  assert.equal(
    (await employeeApi.rpc("get_current_exchange_rate", { p_business_id: storeA })).error?.message,
    "Rol sin permisos operativos",
  );
  assert.equal(
    (await employeeApi.rpc("record_exchange_rate", { p_business_id: storeA, p_rate: 92 })).error?.message,
    "Rol sin permisos operativos",
  );
  assert.deepEqual((await employeeApi.from("exchange_rates").select("id").throwOnError()).data, []);

  await fixtures.from("user_business_access").insert(assignment).throwOnError();
  await fixtures.from("users").update({ is_active: false }).eq("id", userId).throwOnError();
  assert.equal(
    (await employeeApi.rpc("get_current_exchange_rate", { p_business_id: storeA })).error?.message,
    "Rol sin permisos operativos",
  );
  assert.equal(
    (await employeeApi.rpc("record_exchange_rate", { p_business_id: storeA, p_rate: 92 })).error?.message,
    "Rol sin permisos operativos",
  );

  // Paridad monetaria en operaciones reales a través de la API.
  assert.ifError((await admin.auth.signInWithPassword({ email: "maria@tienda.com", password: "password123" })).error);
  const { data: groupedReturn } = await admin
    .rpc("process_return", {
      p_business_id: storeA,
      p_type: "refund",
      p_returned_items: [{ product_id: productId, quantity: 3, price_usd: 16.4, price_ves: 1496.25 }],
      p_exchange_rate: 91.2345,
      p_notes: "Tres pares juntos",
    })
    .throwOnError();
  const { data: splitReturn } = await admin
    .rpc("process_return", {
      p_business_id: storeA,
      p_type: "refund",
      p_returned_items: [
        { product_id: productId, quantity: 1, price_usd: 16.4, price_ves: 1496.25 },
        { product_id: productId, quantity: 1, price_usd: 16.4, price_ves: 1496.25 },
        { product_id: productId, quantity: 1, price_usd: 16.4, price_ves: 1496.25 },
      ],
      p_exchange_rate: 91.2345,
      p_notes: "Tres pares separados",
    })
    .throwOnError();
  assert.equal(groupedReturn.credit_usd, 49.2);
  assert.equal(groupedReturn.credit_ves, 4488.74);
  assert.equal(splitReturn.credit_usd, 49.2);
  assert.equal(splitReturn.credit_ves, 4488.74);

  const { data: negativeTieReturn } = await admin
    .rpc("process_return", {
      p_business_id: storeA,
      p_type: "refund",
      p_returned_items: [{ product_id: productId, quantity: 1, price_usd: 1.01, price_ves: 0.51 }],
      p_exchange_rate: 0.5,
      p_notes: "Empate negativo a 0.5 Bs/USD",
    })
    .throwOnError();
  assert.equal(negativeTieReturn.difference_usd, -1.01);
  assert.equal(negativeTieReturn.difference_ves, -0.51);

  const { data: casheaSaleId } = await admin
    .rpc("create_cashea_sale", {
      p_business_id: storeA,
      p_items: [{ product_id: productId, quantity: 1, price_usd: 16.4, price_ves: 1496.25 }],
      p_exchange_rate: 91.2345,
      p_cashea: {
        order_number: `ORD-${suffix}`,
        invoice_number: `FAC-${suffix}`,
        total_usd: 16.4,
        paid_today_usd: 6.4,
        financed_usd: 10,
      },
    })
    .throwOnError();
  const { data: order } = await fixtures
    .from("cashea_orders")
    .select("id")
    .eq("sale_id", casheaSaleId)
    .single()
    .throwOnError();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas" }).format(new Date());
  const { data: depositId } = await admin
    .rpc("register_cashea_deposit", {
      p_business_id: storeA,
      p_order_ids: [order.id],
      p_received_ves: 1007.5,
      p_deposit_date: today,
      p_applied_rate: 100,
      p_reference: `REF-${suffix}`,
    })
    .throwOnError();
  const { data: deposit } = await fixtures
    .from("cashea_deposits")
    .select("expected_net_usd,difference_usd")
    .eq("id", depositId)
    .single()
    .throwOnError();
  assert.equal(Number((deposit.expected_net_usd - deposit.difference_usd).toFixed(2)), 10.08);
} finally {
  for (const table of [
    "cashea_orders",
    "cashea_deposits",
    "return_items",
    "returns",
    "transactions",
    "inventory_movements",
    "sales",
    "products",
    "exchange_rates",
    "user_business_access",
    "app_settings",
  ]) {
    await fixtures.from(table).delete().in("business_id", [storeA, storeB]);
  }
  await fixtures.from("businesses").delete().in("id", [storeA, storeB]);
  assert.ifError((await fixtures.auth.admin.deleteUser(userId)).error);
}
