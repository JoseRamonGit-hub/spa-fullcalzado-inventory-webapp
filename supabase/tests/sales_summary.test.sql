BEGIN;

SELECT plan(11);

SELECT set_config('test.today', ((now() AT TIME ZONE 'America/Caracas')::date)::text, true);
SELECT set_config('app.suppress_log_entry', 'true', true);

INSERT INTO public.businesses (id, name, slug, is_active)
VALUES
  ('4f000000-0000-0000-0000-000000000001', 'Ventas Resumen A', 'ventas-resumen-a', true),
  ('4f000000-0000-0000-0000-000000000002', 'Ventas Resumen B', 'ventas-resumen-b', true),
  ('4f000000-0000-0000-0000-000000000003', 'Ventas Resumen Inactivo', 'ventas-resumen-inactivo', false);

INSERT INTO public.user_business_access (user_id, business_id)
VALUES
  ('a0000000-0000-0000-0000-000000000002', '4f000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002', '4f000000-0000-0000-0000-000000000003');

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES
  ('4f000000-0000-0000-0000-000000000011', '4f000000-0000-0000-0000-000000000001', 'SUM-01', 'Producto resumen 1', 50, 50, true),
  ('4f000000-0000-0000-0000-000000000012', '4f000000-0000-0000-0000-000000000001', 'SUM-02', 'Producto resumen 2', 50, 30, true),
  ('4f000000-0000-0000-0000-000000000013', '4f000000-0000-0000-0000-000000000002', 'SUM-OTHER', 'Producto otro negocio', 50, 99, true);

-- Sales across today, yesterday (today - 1), and 2 days ago (today - 2)
INSERT INTO public.sales (id, business_id, user_id, date)
VALUES
  ('4f000000-0000-0000-0000-000000000101', '4f000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date),
  ('4f000000-0000-0000-0000-000000000102', '4f000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 2),
  ('4f000000-0000-0000-0000-000000000103', '4f000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date);

-- Exchange return on today (credit 50 USD / 4500 Bs.) + replacement item (60 USD / 5400 Bs.)
INSERT INTO public.returns (id, business_id, user_id, type, credit_usd, credit_ves, exchange_rate, date)
VALUES
  ('4f000000-0000-0000-0000-000000000201', '4f000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'exchange', 50, 4500, 90, current_setting('test.today')::date),
  ('4f000000-0000-0000-0000-000000000202', '4f000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'refund', 100, 8000, 80, current_setting('test.today')::date - 1);

-- Transactions:
-- Today (Business A):
--   Sale 101 (2 lines): 50 + 30 = 80 USD / 7200 Bs. (counts as 1 Venta)
--   Legacy line: 20 USD / 1800 Bs. (counts as 1 Venta)
--   Exchange replacement line (return_id = 201): 60 USD / 5400 Bs. (does NOT increment sales_count; net with 50 USD return credit = +10 USD / +900 Bs.)
--   Total today Business A: sales_count = 2, net_usd = 80 + 20 + 60 - 50 = 110, net_ves = 7200 + 1800 + 5400 - 4500 = 9900
-- Today - 2 (Business A):
--   Sale 102 (Cashea): 100 USD / 8000 Bs. with Cashea order paid_today=40, financed=60 (rate 80), voided on Today - 1 for customer_return
--   Today - 2 alone: sales_count = 1, net_usd = 40, net_ves = 3200
--   Today - 1 alone: sales_count = 0, return credit -100/-8000 + voided Cashea +60/+4800 => net_usd = -40, net_ves = -3200
--   Range [Today - 2 .. Today - 1]: sales_count = 1, net_usd = 0, net_ves = 0
--   Range [Today - 2 .. Today]: sales_count = 3, net_usd = 110, net_ves = 9900
-- Today (Business B):
--   Sale 103: 99 USD / 8910 Bs. (isolated from Business A)
INSERT INTO public.transactions (business_id, sale_id, return_id, product_id, quantity, price_usd, price_ves, exchange_rate, user_id, date, time)
VALUES
  ('4f000000-0000-0000-0000-000000000001', '4f000000-0000-0000-0000-000000000101', NULL, '4f000000-0000-0000-0000-000000000011', 1, 50, 4500, 90, 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date, '10:00:00'),
  ('4f000000-0000-0000-0000-000000000001', '4f000000-0000-0000-0000-000000000101', NULL, '4f000000-0000-0000-0000-000000000012', 1, 30, 2700, 90, 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date, '10:00:00'),
  ('4f000000-0000-0000-0000-000000000001', NULL, NULL, '4f000000-0000-0000-0000-000000000012', 1, 20, 1800, 90, 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date, '11:00:00'),
  ('4f000000-0000-0000-0000-000000000001', NULL, '4f000000-0000-0000-0000-000000000201', '4f000000-0000-0000-0000-000000000011', 1, 60, 5400, 90, 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date, '12:00:00'),
  ('4f000000-0000-0000-0000-000000000001', '4f000000-0000-0000-0000-000000000102', NULL, '4f000000-0000-0000-0000-000000000011', 2, 50, 4000, 80, 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 2, '10:00:00'),
  ('4f000000-0000-0000-0000-000000000002', '4f000000-0000-0000-0000-000000000103', NULL, '4f000000-0000-0000-0000-000000000013', 1, 99, 8910, 90, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date, '10:00:00');

INSERT INTO public.cashea_orders (
  id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
  total_usd, paid_today_usd, financed_usd, coupon_usd, initial_coupon_usd,
  service_fee_pct, advance_fee_pct, iva_pct, islr_pct, expected_net_usd,
  status, voided_at, voided_by, void_reason, void_note, created_by
)
VALUES (
  '4f000000-0000-0000-0000-000000000301',
  '4f000000-0000-0000-0000-000000000001',
  '4f000000-0000-0000-0000-000000000102',
  current_setting('test.today')::date - 2,
  80,
  'SUM-CASHEA-01',
  'F-901',
  100,
  40,
  60,
  0,
  0,
  4,
  4,
  16,
  2,
  private.cashea_expected_net(100, 60, 4, 4, 16, 2, 0),
  'voided',
  ((current_setting('test.today')::date - 1)::timestamp + time '10:00') AT TIME ZONE 'America/Caracas',
  'a0000000-0000-0000-0000-000000000001',
  'customer_return',
  'Devolución al día siguiente',
  'a0000000-0000-0000-0000-000000000002'
);

SELECT set_config('app.suppress_log_entry', 'false', true);

SELECT ok(
  NOT has_function_privilege('anon', 'public.get_sales_summary(uuid,date,date)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'private.get_sales_summary(uuid,date,date)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'private.get_sales_period_summary(uuid,date,date)', 'EXECUTE'),
  'privilegios mínimos aplicados a get_sales_summary y get_sales_period_summary'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT results_eq(
  $$
    SELECT sales_count, net_usd, net_ves
    FROM public.get_sales_summary('4f000000-0000-0000-0000-000000000001')
  $$,
  $$ VALUES (2::integer, 110::numeric, 9900::numeric) $$,
  'sin rango usa el día de hoy en America/Caracas y cuenta solo Ventas completas'
);

SELECT results_eq(
  $$
    SELECT sales_count, net_usd, net_ves
    FROM public.get_sales_summary(
      '4f000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date - 2,
      current_setting('test.today')::date - 2
    )
  $$,
  $$ VALUES (1::integer, 40::numeric, 3200::numeric) $$,
  'día de la Venta Cashea refleja solo la Inicial cobrada'
);

SELECT results_eq(
  $$
    SELECT sales_count, net_usd, net_ves
    FROM public.get_sales_summary(
      '4f000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date - 1,
      current_setting('test.today')::date - 1
    )
  $$,
  $$ VALUES (0::integer, -40::numeric, -3200::numeric) $$,
  'día de devolución posterior descuenta solo el reembolso neto compensando Cashea anulado'
);

SELECT results_eq(
  $$
    SELECT sales_count, net_usd, net_ves
    FROM public.get_sales_summary(
      '4f000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date - 2,
      current_setting('test.today')::date - 1
    )
  $$,
  $$ VALUES (1::integer, 0::numeric, 0::numeric) $$,
  'rango que abarca venta Cashea y su devolución posterior netea exactamente en cero'
);

SELECT results_eq(
  $$
    SELECT sales_count, net_usd, net_ves
    FROM public.get_sales_summary(
      '4f000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date - 2,
      current_setting('test.today')::date
    )
  $$,
  $$ VALUES (3::integer, 110::numeric, 9900::numeric) $$,
  'rango multi-día agrega ventas y total producido manteniendo aislamiento entre negocios'
);

SELECT results_eq(
  $$
    SELECT sales_count, net_usd, net_ves
    FROM public.get_sales_summary(
      '4f000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date,
      current_setting('test.today')::date - 2
    )
  $$,
  $$ VALUES (3::integer, 110::numeric, 9900::numeric) $$,
  'normaliza fechas invertidas p_from > p_to'
);

SELECT results_eq(
  $$
    SELECT s.net_usd, s.net_ves
    FROM public.get_sales_summary('4f000000-0000-0000-0000-000000000001') s
  $$,
  $$
    SELECT c.net_usd, c.net_ves
    FROM public.get_cash_close_summary('4f000000-0000-0000-0000-000000000001') c
  $$,
  'get_sales_summary coincide exactamente con get_cash_close_summary para el mismo día'
);

SELECT throws_ok(
  $$ SELECT * FROM public.get_sales_summary('4f000000-0000-0000-0000-000000000002') $$,
  NULL,
  'rechaza un negocio sin acceso asignado'
);

SELECT throws_ok(
  $$ SELECT * FROM public.get_sales_summary('4f000000-0000-0000-0000-000000000003') $$,
  NULL,
  'rechaza un negocio inactivo'
);

SELECT results_eq(
  $$
    SELECT sales_count, total_usd, total_ves, total_returns_usd, total_returns_ves,
           cashea_receivable_usd, cashea_receivable_ves, cashea_voided_return_usd, cashea_voided_return_ves,
           net_usd, net_ves
    FROM public.get_sales_summary(
      '4f000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date - 2,
      current_setting('test.today')::date - 1
    )
  $$,
  $$ VALUES (1::integer, 100::numeric, 8000::numeric, 100::numeric, 8000::numeric, 60::numeric, 4800::numeric, 60::numeric, 4800::numeric, 0::numeric, 0::numeric) $$,
  'get_sales_summary expone el desglose de facturado, devoluciones y Cashea'
);

SELECT * FROM finish();

ROLLBACK;
