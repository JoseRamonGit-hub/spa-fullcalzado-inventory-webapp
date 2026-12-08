BEGIN;

SELECT plan(15);

SELECT set_config('app.suppress_log_entry', 'true', true);
SELECT set_config('test.today', (now() AT TIME ZONE 'America/Caracas')::date::text, true);

SELECT ok(
  NOT has_function_privilege('anon', 'private.accessible_business_ids()', 'EXECUTE'),
  'anon cannot execute private.accessible_business_ids'
);

UPDATE public.users
SET is_active = false
WHERE id = 'a0000000-0000-0000-0000-000000000004';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000004', true);

SELECT is(
  private.accessible_business_ids(),
  ARRAY[]::uuid[],
  'inactive user gets empty accessible_business_ids'
);

SELECT is(
  (SELECT count(*)::integer FROM public.products),
  0,
  'inactive user cannot select rows from rewritten tenant products policy'
);

SELECT is(
  (SELECT count(*)::integer FROM public.transactions),
  0,
  'inactive user cannot select rows from rewritten tenant transactions policy'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT is(
  private.accessible_business_ids(),
  ARRAY['10000000-0000-0000-0000-000000000001'::uuid],
  'single-business employee gets only assigned business id'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000003', true);

SELECT is(
  cardinality(private.accessible_business_ids()),
  2,
  'multi-business user gets all assigned business ids'
);

RESET ROLE;

UPDATE public.users
SET is_active = true
WHERE id = 'a0000000-0000-0000-0000-000000000004';

INSERT INTO public.businesses (id, name, slug, is_active)
VALUES
  ('5f000000-0000-0000-0000-000000000001', 'Negocio inactivo cierre', 'negocio-inactivo-cierre', false),
  ('5f000000-0000-0000-0000-000000000002', 'Negocio equivalencia cierre', 'negocio-equivalencia-cierre', true);

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES
  ('5f000000-0000-0000-0000-000000000011', '5f000000-0000-0000-0000-000000000001', 'INACT-01', 'Producto negocio inactivo', 10, 25, true),
  ('5f000000-0000-0000-0000-000000000012', '5f000000-0000-0000-0000-000000000002', 'EQ-01', 'Producto equivalencia 1', 20, 40, true),
  ('5f000000-0000-0000-0000-000000000013', '5f000000-0000-0000-0000-000000000002', 'EQ-02', 'Producto equivalencia 2', 20, 30, true),
  ('5f000000-0000-0000-0000-000000000021', '10000000-0000-0000-0000-000000000001', 'STAG-FIRST', 'Sin salidas', 4, 15, true),
  ('5f000000-0000-0000-0000-000000000022', '10000000-0000-0000-0000-000000000001', 'STAG-EMPTY', 'Sin movimientos positivos', 0, 15, true),
  ('5f000000-0000-0000-0000-000000000023', '10000000-0000-0000-0000-000000000001', 'BOTH-LOW', 'Alerta combinada bajo', 0, 15, true);

INSERT INTO public.sales (id, business_id, user_id, date)
VALUES
  ('5f000000-0000-0000-0000-000000000201', '5f000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 3),
  ('5f000000-0000-0000-0000-000000000202', '5f000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 3),
  ('5f000000-0000-0000-0000-000000000203', '5f000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 3),
  ('5f000000-0000-0000-0000-000000000204', '5f000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, exchange_rate, user_id, date)
VALUES
  ('5f000000-0000-0000-0000-000000000001', NULL, '5f000000-0000-0000-0000-000000000011', 1, 25, 2250, 90, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2),
  ('5f000000-0000-0000-0000-000000000002', '5f000000-0000-0000-0000-000000000201', '5f000000-0000-0000-0000-000000000012', 1, 40, 3200, 80, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 3),
  ('5f000000-0000-0000-0000-000000000002', '5f000000-0000-0000-0000-000000000201', '5f000000-0000-0000-0000-000000000013', 2, 30, 2400, 80, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 3),
  ('5f000000-0000-0000-0000-000000000002', '5f000000-0000-0000-0000-000000000202', '5f000000-0000-0000-0000-000000000013', 1, 30, 2400, 80, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 3),
  ('5f000000-0000-0000-0000-000000000002', '5f000000-0000-0000-0000-000000000203', '5f000000-0000-0000-0000-000000000012', 1, 64, 5120, 80, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 3),
  ('5f000000-0000-0000-0000-000000000002', '5f000000-0000-0000-0000-000000000204', '5f000000-0000-0000-0000-000000000012', 1, 50, 4000, 80, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2);

INSERT INTO public.cashea_orders (
  id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
  total_usd, paid_today_usd, financed_usd, coupon_usd, initial_coupon_usd,
  service_fee_pct, advance_fee_pct, iva_pct, islr_pct, expected_net_usd,
  status, voided_at, voided_by, void_reason, void_note, created_by
)
VALUES
  (
    '5f000000-0000-0000-0000-000000000301',
    '5f000000-0000-0000-0000-000000000002',
    '5f000000-0000-0000-0000-000000000201',
    current_setting('test.today')::date - 3,
    80,
    'EQ-CASHEA-01',
    'F-EQ-01',
    100,
    35,
    60,
    5,
    5,
    4,
    4,
    16,
    2,
    private.cashea_expected_net(100, 60, 4, 4, 16, 2, 5),
    'pending',
    NULL,
    NULL,
    NULL,
    NULL,
    'a0000000-0000-0000-0000-000000000001'
  ),
  (
    '5f000000-0000-0000-0000-000000000302',
    '5f000000-0000-0000-0000-000000000002',
    '5f000000-0000-0000-0000-000000000203',
    current_setting('test.today')::date - 3,
    80,
    'EQ-CASHEA-02',
    'F-EQ-02',
    64,
    20,
    40,
    4,
    4,
    4,
    4,
    16,
    2,
    private.cashea_expected_net(64, 40, 4, 4, 16, 2, 4),
    'voided',
    ((current_setting('test.today')::date - 2)::timestamp + time '11:00') AT TIME ZONE 'America/Caracas',
    'a0000000-0000-0000-0000-000000000001',
    'customer_return',
    'Devolución al día siguiente',
    'a0000000-0000-0000-0000-000000000001'
  );

INSERT INTO public.returns (business_id, type, credit_usd, credit_ves, exchange_rate, user_id, date)
VALUES (
  '5f000000-0000-0000-0000-000000000002',
  'refund',
  64,
  5120,
  80,
  'a0000000-0000-0000-0000-000000000001',
  current_setting('test.today')::date - 2
);

INSERT INTO public.inventory_movements (
  id, business_id, type, product_id, quantity, user_id, date, time, stock_before, price_usd
)
VALUES (
  '5f000000-0000-0000-0000-000000000101',
  '10000000-0000-0000-0000-000000000001',
  'entry',
  '5f000000-0000-0000-0000-000000000021',
  4,
  'a0000000-0000-0000-0000-000000000001',
  '2024-01-10',
  '10:00',
  0,
  15
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT throws_ok(
  $$ SELECT * FROM public.get_unclosed_cash_close_days('5f000000-0000-0000-0000-000000000001') $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'admin cannot query unclosed cash close days for an inactive business'
);

SELECT results_eq(
  $$
    SELECT
      billed_operations,
      total_transactions,
      total_units_sold,
      total_usd,
      total_ves,
      total_returns,
      total_returns_usd,
      total_returns_ves,
      net_usd,
      net_ves,
      cashea_receivable_usd,
      cashea_receivable_ves,
      cashea_voided_return_usd,
      cashea_voided_return_ves
    FROM public.get_unclosed_cash_close_days('5f000000-0000-0000-0000-000000000002')
    WHERE date = current_setting('test.today')::date - 3
  $$,
  $$
    SELECT *
    FROM public.get_cash_close_summary(
      '5f000000-0000-0000-0000-000000000002',
      current_setting('test.today')::date - 3
    )
  $$,
  'get_unclosed_cash_close_days matches get_cash_close_summary on day with multi-line Cashea sale, coupon, and next-day void'
);

SELECT results_eq(
  $$
    SELECT
      billed_operations,
      total_transactions,
      total_units_sold,
      total_usd,
      total_ves,
      total_returns,
      total_returns_usd,
      total_returns_ves,
      net_usd,
      net_ves,
      cashea_receivable_usd,
      cashea_receivable_ves,
      cashea_voided_return_usd,
      cashea_voided_return_ves
    FROM public.get_unclosed_cash_close_days('5f000000-0000-0000-0000-000000000002')
    WHERE date = current_setting('test.today')::date - 2
  $$,
  $$
    SELECT *
    FROM public.get_cash_close_summary(
      '5f000000-0000-0000-0000-000000000002',
      current_setting('test.today')::date - 2
    )
  $$,
  'get_unclosed_cash_close_days matches get_cash_close_summary on day with return and cross-day voided Cashea order'
);

SELECT results_eq(
  $$
    SELECT
      sales_summary.sales_count,
      cash_summary.billed_operations,
      cash_summary.total_transactions,
      cash_summary.total_units_sold
    FROM public.get_sales_summary(
      '5f000000-0000-0000-0000-000000000002',
      current_setting('test.today')::date - 3,
      current_setting('test.today')::date - 3
    ) sales_summary
    CROSS JOIN public.get_cash_close_summary(
      '5f000000-0000-0000-0000-000000000002',
      current_setting('test.today')::date - 3
    ) cash_summary
  $$,
  $$ VALUES (3, 3, 4, 5) $$,
  'get_sales_period_summary LEFT JOIN does not fan out counts on multi-line Cashea sales'
);

SELECT throws_ok(
  $$ SELECT * FROM public.get_dashboard_top_products('5f000000-0000-0000-0000-000000000001', 'week', 'units') $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'get_dashboard_top_products rejects inactive business'
);

SELECT throws_ok(
  $$ SELECT * FROM public.get_dashboard_top_products('5f000000-0000-0000-0000-000000000002', 'invalid', 'units') $$,
  'P0001',
  'Período de facturación inválido',
  'get_dashboard_top_products rejects invalid period'
);

SELECT results_eq(
  $$
    SELECT stagnant_since, stagnant_days
    FROM private.get_product_stagnation(
      '10000000-0000-0000-0000-000000000001',
      '5f000000-0000-0000-0000-000000000021',
      '2024-02-15'
    )
  $$,
  $$ VALUES (date '2024-01-10', 35) $$,
  'single-product stagnation falls back to first positive stock movement when no exit exists'
);

SELECT is_empty(
  $$
    SELECT *
    FROM private.get_product_stagnation(
      '10000000-0000-0000-0000-000000000001',
      '5f000000-0000-0000-0000-000000000022',
      '2024-02-15'
    )
  $$,
  'single-product stagnation returns empty when product has no exit or positive stock movement'
);

SELECT results_eq(
  $$
    SELECT alert_type, count(*)::integer
    FROM private.get_product_stock_alerts(
      '10000000-0000-0000-0000-000000000001',
      null,
      1,
      '2024-02-15'
    )
    GROUP BY alert_type
    ORDER BY alert_type
  $$,
  $$ VALUES ('low_stock'::text, 1), ('stagnant'::text, 1) $$,
  'combined stock alerts branch returns both alert types bounded by p_limit'
);

SELECT * FROM finish();
ROLLBACK;
