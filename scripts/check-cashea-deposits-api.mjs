import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const { API_URL, PUBLISHABLE_KEY, SERVICE_ROLE_KEY } = JSON.parse(
  execSync("npx --no-install supabase status -o json", { encoding: "utf8" }),
);
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };
const fixtures = createClient(API_URL, SERVICE_ROLE_KEY, clientOptions);
const anonClient = createClient(API_URL, PUBLISHABLE_KEY, clientOptions);
const employeeClient = createClient(API_URL, PUBLISHABLE_KEY, clientOptions);
const tempAdminClient = createClient(API_URL, PUBLISHABLE_KEY, clientOptions);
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
const storeInactive = crypto.randomUUID();
const productA = crypto.randomUUID();
const productB = crypto.randomUUID();

const employeeCredentials = { email: `cashea155-emp-${suffix}@example.com`, password: crypto.randomUUID() };
const tempAdminCredentials = { email: `cashea155-adm-${suffix}@example.com`, password: crypto.randomUUID() };
const today = caracasToday();

const anonApi = anonClient.schema("api");
assert.equal(
  (
    await anonApi.rpc("get_cashea_orders_for_reconciliation", {
      p_business_id: storeA,
      p_from: today,
      p_to: today,
      p_order_numbers: [],
    })
  ).status,
  401,
  "anon must receive 401 from api.get_cashea_orders_for_reconciliation",
);
assert.equal(
  (await anonApi.rpc("get_cashea_deposit", { p_business_id: storeA, p_deposit_id: crypto.randomUUID() })).status,
  401,
  "anon must receive 401 from api.get_cashea_deposit",
);
assert.equal(
  (
    await anonApi.rpc("register_cashea_deposit", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_order_ids: [crypto.randomUUID()],
      p_received_ves: 100,
      p_deposit_date: today,
      p_expected_original_net_usd: 1,
    })
  ).status,
  401,
  "anon must receive 401 from api.register_cashea_deposit",
);
assert.equal(
  (
    await anonApi.rpc("register_cashea_deposits", {
      p_report_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_entries: [],
      p_total_received_ves: 100,
      p_deposit_date: today,
    })
  ).status,
  401,
  "anon must receive 401 from api.register_cashea_deposits",
);
assert.equal(
  (
    await anonApi.rpc("revert_cashea_deposit", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_deposit_id: crypto.randomUUID(),
      p_note: "anon",
    })
  ).status,
  401,
  "anon must receive 401 from api.revert_cashea_deposit",
);

const { data: empData, error: empErr } = await fixtures.auth.admin.createUser({
  ...employeeCredentials,
  email_confirm: true,
});
assert.ifError(empErr);
const employeeId = empData.user.id;

const { data: tempAdminData, error: tempAdminErr } = await fixtures.auth.admin.createUser({
  ...tempAdminCredentials,
  email_confirm: true,
});
assert.ifError(tempAdminErr);
const tempAdminId = tempAdminData.user.id;

const allStores = [storeA, storeB, storeInactive];

try {
  await fixtures
    .from("users")
    .update({ role: "admin", fullname: "Admin Temporal 155" })
    .eq("id", tempAdminId)
    .throwOnError();

  await fixtures
    .from("businesses")
    .insert([
      { id: storeA, name: `Cashea 155 A ${suffix}`, slug: `cashea-155-a-${suffix}`, is_active: true },
      { id: storeB, name: `Cashea 155 B ${suffix}`, slug: `cashea-155-b-${suffix}`, is_active: true },
      { id: storeInactive, name: `Cashea 155 Off ${suffix}`, slug: `cashea-155-off-${suffix}`, is_active: false },
    ])
    .throwOnError();

  await fixtures
    .from("user_business_access")
    .insert([
      { user_id: employeeId, business_id: storeA },
      { user_id: employeeId, business_id: storeInactive },
    ])
    .throwOnError();

  const { data: empSession, error: empSignInErr } = await employeeClient.auth.signInWithPassword(employeeCredentials);
  assert.ifError(empSignInErr);
  assert.ifError((await tempAdminClient.auth.signInWithPassword(tempAdminCredentials)).error);
  assert.ifError(
    (await adminClient.auth.signInWithPassword({ email: "maria@tienda.com", password: "password123" })).error,
  );

  const employeeApi = employeeClient.schema("api");
  const tempAdminApi = tempAdminClient.schema("api");
  const adminApi = adminClient.schema("api");

  // Internal cashea schema RPCs and request table must not be exposed by PostgREST
  for (const [schema, fn] of [
    ["cashea", "validate_deposit_order_ids"],
    ["cashea", "validate_deposit_scalar_inputs"],
    ["cashea", "deposit_receipt_to_jsonb"],
    ["cashea", "decode_deposit_receipts"],
    ["cashea", "apply_single_deposit"],
    ["cashea", "prepare_deposits_batch"],
    ["cashea", "execute_deposits_batch"],
    ["cashea", "apply_deposit_reversal"],
    ["cashea", "register_deposit"],
    ["cashea", "register_deposits"],
    ["cashea", "revert_deposit"],
    ["cashea", "get_orders_for_reconciliation"],
    ["cashea", "get_deposit"],
  ]) {
    const response = await fetch(`${API_URL}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: {
        apikey: PUBLISHABLE_KEY,
        Authorization: `Bearer ${empSession.session.access_token}`,
        "Content-Type": "application/json",
        "Content-Profile": schema,
      },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 406, `internal ${schema}.${fn} must not be exposed by PostgREST`);
  }

  const reqTableResponse = await fetch(`${API_URL}/rest/v1/deposit_requests`, {
    method: "GET",
    headers: {
      apikey: PUBLISHABLE_KEY,
      Authorization: `Bearer ${empSession.session.access_token}`,
      "Accept-Profile": "cashea",
    },
  });
  assert.equal(reqTableResponse.status, 406, "cashea.deposit_requests must not be exposed by PostgREST");

  await adminApi.rpc("record_exchange_rate", { p_business_id: storeA, p_rate: 40, p_source: "manual" }).throwOnError();
  await adminApi.rpc("record_exchange_rate", { p_business_id: storeB, p_rate: 40, p_source: "manual" }).throwOnError();

  await adminClient
    .from("products")
    .insert([
      {
        id: productA,
        business_id: storeA,
        code: `C155-A-${suffix.slice(0, 4)}`,
        description: "Zapato Cashea 155 A",
        stock: 20,
        price_usd: 89,
        active: true,
      },
      {
        id: productB,
        business_id: storeB,
        code: `C155-B-${suffix.slice(0, 4)}`,
        description: "Zapato Cashea 155 B",
        stock: 20,
        price_usd: 200,
        active: true,
      },
    ])
    .throwOnError();

  // Create real Cashea sales via api.confirm_cashea_sale
  // 1 & 2: Benchmark $60.68 grouped ($89 with $4 initial coupon + $28)
  const { data: benchSale1 } = await adminApi
    .rpc("confirm_cashea_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: productA, quantity: 1, price_usd: 89 }],
      p_exchange_rate: 40,
      p_cashea: {
        order_number: `#155B1-${suffix}`,
        invoice_number: "F-155-1",
        total_usd: 89,
        paid_today_usd: 31.6,
        financed_usd: 53.4,
        coupon_usd: 10,
        initial_coupon_usd: 4,
      },
      p_surcharge_usd: 0,
    })
    .throwOnError();

  const { data: benchSale2 } = await adminApi
    .rpc("confirm_cashea_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: productA, quantity: 1, price_usd: 28 }],
      p_exchange_rate: 40,
      p_cashea: {
        order_number: `155B2-${suffix}`,
        invoice_number: "F-155-2",
        total_usd: 28,
        paid_today_usd: 16.8,
        financed_usd: 11.2,
      },
      p_surcharge_usd: 0,
    })
    .throwOnError();

  // 3 & 4: Multi-business reconciliation orders (Store A $100 / $60 financed; Store B $200 / $100 financed)
  const { data: multiSaleA } = await adminApi
    .rpc("confirm_cashea_sale", {
      p_business_id: storeA,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: productA, quantity: 1, price_usd: 100 }],
      p_exchange_rate: 40,
      p_cashea: {
        order_number: `155MA-${suffix}`,
        invoice_number: "F-155-3",
        total_usd: 100,
        paid_today_usd: 40,
        financed_usd: 60,
      },
      p_surcharge_usd: 0,
    })
    .throwOnError();

  const { data: multiSaleB } = await adminApi
    .rpc("confirm_cashea_sale", {
      p_business_id: storeB,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: productB, quantity: 1, price_usd: 200 }],
      p_exchange_rate: 40,
      p_cashea: {
        order_number: `155MB-${suffix}`,
        invoice_number: "F-155-4",
        total_usd: 200,
        paid_today_usd: 100,
        financed_usd: 100,
      },
      p_surcharge_usd: 0,
    })
    .throwOnError();

  // 5: Voided order in Store B to verify atomic multi-business rollback
  const { data: voidSaleB } = await adminApi
    .rpc("confirm_cashea_sale", {
      p_business_id: storeB,
      p_request_id: crypto.randomUUID(),
      p_lines: [{ product_id: productB, quantity: 1, price_usd: 50 }],
      p_exchange_rate: 40,
      p_cashea: {
        order_number: `155VB-${suffix}`,
        invoice_number: "F-155-5",
        total_usd: 50,
        paid_today_usd: 20,
        financed_usd: 30,
      },
      p_surcharge_usd: 0,
    })
    .throwOnError();

  const orderBench1Id = benchSale1[0].cashea_order.id;
  const orderBench2Id = benchSale2[0].cashea_order.id;
  const orderMultiAId = multiSaleA[0].cashea_order.id;
  const orderMultiBId = multiSaleB[0].cashea_order.id;
  const orderVoidBId = voidSaleB[0].cashea_order.id;

  await adminClient
    .rpc("void_cashea_order", {
      p_business_id: storeB,
      p_order_id: orderVoidBId,
      p_reason: "registration_error",
      p_note: "Anulada para prueba de atomicidad 155",
    })
    .throwOnError();

  // 1. Employee RBAC rejections
  assert.equal(
    (
      await employeeApi.rpc("get_cashea_orders_for_reconciliation", {
        p_business_id: storeA,
        p_from: today,
        p_to: today,
        p_order_numbers: [`155B1-${suffix}`],
      })
    ).error?.message,
    "Solo un administrador puede conciliar Órdenes Cashea",
  );
  assert.equal(
    (
      await employeeApi.rpc("register_cashea_deposit", {
        p_business_id: storeA,
        p_request_id: crypto.randomUUID(),
        p_order_ids: [orderBench1Id],
        p_received_ves: 2048,
        p_deposit_date: today,
        p_applied_rate: 40,
        p_expected_original_net_usd: 51.2,
      })
    ).error?.message,
    "Solo un administrador puede registrar un Depósito Cashea",
  );

  // 2. Reconciliation lookup deduplicates numbers with and without #
  const { data: reconOrdersA } = await adminApi
    .rpc("get_cashea_orders_for_reconciliation", {
      p_business_id: storeA,
      p_from: today,
      p_to: today,
      p_order_numbers: [`155B1-${suffix}`, `#155B1-${suffix}`, `#155B2-${suffix}`],
    })
    .throwOnError();
  assert.equal(reconOrdersA.length, 3);
  assert.deepEqual(reconOrdersA.map((row) => row.id).sort(), [orderBench1Id, orderBench2Id, orderMultiAId].sort());

  // 3. Reject missing or stale original net before confirming
  const nullOriginal = await adminApi.rpc("register_cashea_deposit", {
    p_business_id: storeA,
    p_request_id: crypto.randomUUID(),
    p_order_ids: [orderBench1Id, orderBench2Id],
    p_received_ves: 2427.2,
    p_deposit_date: today,
    p_applied_rate: 40,
    p_reference: `NULL-${suffix}`,
    p_expected_original_net_usd: null,
  });
  assert.equal(nullOriginal.error?.message, "El neto original cambió. Actualiza la conciliación");

  const staleOriginal = await adminApi.rpc("register_cashea_deposit", {
    p_business_id: storeA,
    p_request_id: crypto.randomUUID(),
    p_order_ids: [orderBench1Id, orderBench2Id],
    p_received_ves: 2427.2,
    p_deposit_date: today,
    p_applied_rate: 40,
    p_reference: `STALE-${suffix}`,
    p_expected_original_net_usd: 60.67,
  });
  assert.equal(staleOriginal.error?.message, "El neto original cambió. Actualiza la conciliación");

  // 4. Benchmark case ($60.68 grouped, Bs 2,427.20 at 40 Bs/USD, diff 0.00) with real concurrent identical retries
  const benchRequestId = crypto.randomUUID();
  const benchArgs = {
    p_business_id: storeA,
    p_request_id: benchRequestId,
    p_order_ids: [orderBench1Id, orderBench2Id],
    p_received_ves: 2427.2,
    p_deposit_date: today,
    p_applied_rate: 40,
    p_reference: `REF-6068-${suffix}`,
    p_expected_original_net_usd: 60.68,
  };
  const [benchRes1, benchRes2] = await Promise.all([
    adminApi.rpc("register_cashea_deposit", benchArgs).single().throwOnError(),
    adminApi.rpc("register_cashea_deposit", benchArgs).single().throwOnError(),
  ]);
  assert.deepEqual(benchRes2.data, benchRes1.data);
  assert.equal(benchRes1.data.expected_net_usd, 60.68);
  assert.equal(benchRes1.data.implied_rate, 40);
  assert.equal(benchRes1.data.difference_usd, 0);
  assert.equal(benchRes1.data.order_ids.length, 2);

  // Conflict on same request_id with changed received_ves
  const benchConflict = await adminApi.rpc("register_cashea_deposit", {
    ...benchArgs,
    p_received_ves: 2500,
  });
  assert.equal(benchConflict.error?.message, "La clave de confirmación ya se usó con otro Depósito Cashea.");

  // Employee can inspect Store A's deposit via api.get_cashea_deposit, cannot inspect Store B's
  const { data: empDepositView } = await employeeApi
    .rpc("get_cashea_deposit", { p_business_id: storeA, p_deposit_id: benchRes1.data.deposit_id })
    .single()
    .throwOnError();
  assert.equal(empDepositView.expected_net_usd, 60.68);
  assert.equal(empDepositView.orders.length, 2);
  assert.equal(
    (await employeeApi.rpc("get_cashea_deposit", { p_business_id: storeB, p_deposit_id: benchRes1.data.deposit_id }))
      .error?.message,
    "Negocio inexistente, inactivo o no autorizado",
  );

  // Cross-module verification after collection: Cashea, Ventas, Productos/Historial, Movimientos
  const { data: salesAfterCollect } = await adminApi
    .from("sales")
    .select("sale_id,cashea_order_status")
    .eq("business_id", storeA)
    .eq("sale_id", benchSale1[0].sale_id)
    .single()
    .throwOnError();
  assert.equal(salesAfterCollect.cashea_order_status, "collected");

  const { data: historyAfterCollect } = await adminApi
    .rpc("get_product_history", { p_business_id: storeA, p_product_id: productA, p_show_all: true })
    .throwOnError();
  assert.equal(
    historyAfterCollect.find((row) => row.sale_id === benchSale1[0].sale_id)?.cashea_order_status,
    "collected",
  );

  const { data: movementsAfterCollect } = await adminClient
    .from("inventory_movements")
    .select(
      "sale_id,sales!inventory_movements_business_sale_fkey(cashea_orders!cashea_orders_business_sale_fkey(status))",
    )
    .eq("business_id", storeA)
    .eq("sale_id", benchSale1[0].sale_id)
    .single()
    .throwOnError();
  assert.equal(movementsAfterCollect.sales.cashea_orders[0].status, "collected");

  // 5. Atomic multi-business rollback when second business fails
  const atomicFail = await adminApi.rpc("register_cashea_deposits", {
    p_report_business_id: storeA,
    p_request_id: crypto.randomUUID(),
    p_entries: [
      { business_id: storeA, order_ids: [orderMultiAId], received_ves: 2121.6, original_net_usd: 53.04 },
      { business_id: storeB, order_ids: [orderVoidBId], received_ves: 1060.8, original_net_usd: 26.52 },
    ],
    p_total_received_ves: 3182.4,
    p_deposit_date: today,
    p_applied_rate: 40,
  });
  assert.equal(atomicFail.error?.message, "Una de las Órdenes Cashea está anulada");

  const { data: orderMultiAAfterFail } = await adminApi
    .from("cashea_orders")
    .select("status")
    .eq("business_id", storeA)
    .eq("id", orderMultiAId)
    .single()
    .throwOnError();
  assert.equal(orderMultiAAfterFail.status, "pending");

  // 6. Real concurrency race with 2 distinct request_ids over adjusted multi-business report -> exactly 1 succeeds, 0 double/partial collections
  const multiEntries = [
    {
      business_id: storeA,
      order_ids: [orderMultiAId],
      received_ves: 2140.8,
      original_net_usd: 53.04,
      adjustments: { iva_withheld: 0.48 },
    },
    {
      business_id: storeB,
      order_ids: [orderMultiBId],
      received_ves: 3513.6,
      original_net_usd: 86.88,
      adjustments: { iva_withheld: 0.96 },
    },
  ];
  const raceRequestOne = crypto.randomUUID();
  const raceRequestTwo = crypto.randomUUID();
  const [raceOne, raceTwo] = await Promise.all([
    tempAdminApi.rpc("register_cashea_deposits", {
      p_report_business_id: storeA,
      p_request_id: raceRequestOne,
      p_entries: multiEntries,
      p_total_received_ves: 5654.4,
      p_deposit_date: today,
      p_applied_rate: 40,
      p_reference: `ADJ-RACE-1-${suffix}`,
      p_adjustments: { iva_withheld: 1.44 },
      p_adjustment_note: "Retención semanal verificada",
    }),
    adminApi.rpc("register_cashea_deposits", {
      p_report_business_id: storeA,
      p_request_id: raceRequestTwo,
      p_entries: multiEntries,
      p_total_received_ves: 5654.4,
      p_deposit_date: today,
      p_applied_rate: 40,
      p_reference: `ADJ-RACE-2-${suffix}`,
      p_adjustments: { iva_withheld: 1.44 },
      p_adjustment_note: "Retención semanal verificada",
    }),
  ]);

  const winner = !raceOne.error ? raceOne : raceTwo;
  const loser = !raceOne.error ? raceTwo : raceOne;
  assert.equal(!raceOne.error && !raceTwo.error, false, "only one concurrent multi-business collection may succeed");
  assert.equal(Boolean(winner.error), false);
  assert.equal(loser.error?.message, "Una de las Órdenes Cashea ya está cobrada");
  assert.equal(winner.data.length, 2);

  const storeBDeposit = winner.data.find((row) => row.business_id === storeB);
  const storeADeposit = winner.data.find((row) => row.business_id === storeA);
  assert.equal(storeADeposit.original_net_usd, 53.04);
  assert.equal(storeADeposit.expected_net_usd, 53.52);
  assert.equal(storeADeposit.implied_rate, 40);
  assert.equal(storeADeposit.difference_usd, 0);
  assert.equal(storeADeposit.report_business_id, null);
  assert.equal(storeBDeposit.original_net_usd, 86.88);
  assert.equal(storeBDeposit.expected_net_usd, 87.84);
  assert.equal(storeBDeposit.implied_rate, 40);
  assert.equal(storeBDeposit.difference_usd, 0);
  assert.equal(storeBDeposit.report_business_id, storeA);

  // 7. Change Store B Cashea rates and close the day, then revert Store B deposit concurrently with same request_id
  await adminApi
    .rpc("update_cashea_settings", {
      p_business_id: storeB,
      p_service_fee_pct: 6,
      p_advance_fee_pct: 2,
      p_apply_to_pending: false,
      p_iva_pct: 12,
      p_islr_pct: 1,
    })
    .throwOnError();

  const { data: saleBBeforeRevert } = await adminApi
    .from("sales")
    .select("total_usd,total_ves,exchange_rate")
    .eq("business_id", storeB)
    .eq("sale_id", multiSaleB[0].sale_id)
    .single()
    .throwOnError();

  const { data: closeBeforeRevert } = await adminClient
    .rpc("generate_daily_cash_close", { p_business_id: storeB })
    .throwOnError();

  const revertRequestId = crypto.randomUUID();
  const revertArgs = {
    p_business_id: storeB,
    p_request_id: revertRequestId,
    p_deposit_id: storeBDeposit.deposit_id,
    p_note: "Revisión de depósito Tienda B",
  };
  const [rev1, rev2] = await Promise.all([
    adminApi.rpc("revert_cashea_deposit", revertArgs).single().throwOnError(),
    adminApi.rpc("revert_cashea_deposit", revertArgs).single().throwOnError(),
  ]);
  assert.deepEqual(rev2.data, rev1.data);
  assert.deepEqual(rev1.data.reopened_order_ids, [orderMultiBId]);
  assert.equal(rev1.data.original_net_usd, 86.88);
  assert.equal(rev1.data.expected_net_usd, 87.84);
  assert.deepEqual(rev1.data.report_adjustments, { iva_withheld: 0.96 });
  assert.equal(rev1.data.revert_note, "Revisión de depósito Tienda B");

  // Second revert with a fresh request_id rejects
  const secondRevert = await adminApi.rpc("revert_cashea_deposit", {
    p_business_id: storeB,
    p_request_id: crypto.randomUUID(),
    p_deposit_id: storeBDeposit.deposit_id,
    p_note: "Otro intento",
  });
  assert.equal(secondRevert.error?.message, "El Depósito Cashea ya está revertido");

  // Verify cross-module updates after revert: Cashea, Ventas, Productos, Historial, Movimientos + immutability of close & rates
  const { data: orderBAfterRevert } = await adminApi
    .rpc("get_cashea_order_detail", { p_business_id: storeB, p_order_id: orderMultiBId })
    .single()
    .throwOnError();
  assert.equal(orderBAfterRevert.status, "pending");
  assert.equal(orderBAfterRevert.service_fee_pct, 4);
  assert.equal(orderBAfterRevert.advance_fee_pct, 4);
  assert.equal(orderBAfterRevert.deposit_reversals.length, 1);
  assert.equal(orderBAfterRevert.deposit_reversals[0].deposit.original_net_usd, 86.88);
  assert.equal(orderBAfterRevert.deposit_reversals[0].deposit.expected_net_usd, 87.84);
  assert.equal(orderBAfterRevert.deposit_reversals[0].deposit.revert_note, "Revisión de depósito Tienda B");

  const { data: revertedDepositDetail } = await adminApi
    .rpc("get_cashea_deposit", { p_business_id: storeB, p_deposit_id: storeBDeposit.deposit_id })
    .single()
    .throwOnError();
  assert.equal(revertedDepositDetail.orders.length, 1);
  assert.equal(revertedDepositDetail.orders[0].order_number, `155MB-${suffix}`);
  assert.equal(revertedDepositDetail.report_business_name, `Cashea 155 A ${suffix}`);

  const { data: summaryBAfterRevert } = await adminApi
    .rpc("get_cashea_receivable_summary", { p_business_id: storeB })
    .single()
    .throwOnError();
  assert.equal(summaryBAfterRevert.orders_count, 1);
  assert.equal(summaryBAfterRevert.expected_net_usd, 86.88);

  const { data: saleBAfterRevert } = await adminApi
    .from("sales")
    .select("total_usd,total_ves,exchange_rate,cashea_order_status")
    .eq("business_id", storeB)
    .eq("sale_id", multiSaleB[0].sale_id)
    .single()
    .throwOnError();
  assert.equal(saleBAfterRevert.cashea_order_status, "pending");
  assert.equal(saleBAfterRevert.total_usd, saleBBeforeRevert.total_usd);
  assert.equal(saleBAfterRevert.total_ves, saleBBeforeRevert.total_ves);
  assert.equal(saleBAfterRevert.exchange_rate, saleBBeforeRevert.exchange_rate);

  const { data: productBAfterRevert } = await fixtures
    .from("products")
    .select("stock")
    .eq("id", productB)
    .single()
    .throwOnError();
  assert.equal(productBAfterRevert.stock, 18);

  const { data: historyBAfterRevert } = await adminApi
    .rpc("get_product_history", { p_business_id: storeB, p_product_id: productB, p_show_all: true })
    .throwOnError();
  assert.equal(
    historyBAfterRevert.find((row) => row.sale_id === multiSaleB[0].sale_id)?.cashea_order_status,
    "pending",
  );

  const { data: movementsBAfterRevert } = await adminClient
    .from("inventory_movements")
    .select(
      "sale_id,sales!inventory_movements_business_sale_fkey(cashea_orders!cashea_orders_business_sale_fkey(status))",
    )
    .eq("business_id", storeB)
    .eq("sale_id", multiSaleB[0].sale_id)
    .single()
    .throwOnError();
  assert.equal(movementsBAfterRevert.sales.cashea_orders[0].status, "pending");

  const { data: closeAfterRevert } = await fixtures
    .from("cash_closes")
    .select("total_usd,total_ves,cashea_receivable_usd,cashea_receivable_ves")
    .eq("business_id", storeB)
    .eq("date", today)
    .single()
    .throwOnError();
  assert.equal(closeAfterRevert.total_usd, closeBeforeRevert.total_usd);
  assert.equal(closeAfterRevert.total_ves, closeBeforeRevert.total_ves);
  assert.equal(closeAfterRevert.cashea_receivable_usd, closeBeforeRevert.cashea_receivable_usd);
  assert.equal(closeAfterRevert.cashea_receivable_ves, closeBeforeRevert.cashea_receivable_ves);

  // 8. Permission revocation blocks replays immediately
  await fixtures.from("users").update({ role: "employee" }).eq("id", tempAdminId).throwOnError();
  const revokedReplay = await tempAdminApi.rpc("register_cashea_deposits", {
    p_report_business_id: storeA,
    p_request_id: raceRequestOne,
    p_entries: multiEntries,
    p_total_received_ves: 5654.4,
    p_deposit_date: today,
    p_applied_rate: 40,
    p_reference: `ADJ-RACE-1-${suffix}`,
    p_adjustments: { iva_withheld: 1.44 },
    p_adjustment_note: "Retención semanal verificada",
  });
  assert.equal(revokedReplay.error?.message, "Solo un administrador puede registrar un Depósito Cashea");
} finally {
  for (const table of [
    "cash_closes",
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
    await fixtures.from(table).delete().in("business_id", allStores);
  }
  await fixtures.from("businesses").delete().in("id", allStores);
  await fixtures.auth.admin.deleteUser(employeeId);
  await fixtures.auth.admin.deleteUser(tempAdminId);
}

console.log("Cashea deposits & reconciliation public API checks passed.");
