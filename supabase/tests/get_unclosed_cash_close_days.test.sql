BEGIN;

SELECT plan(9);

SELECT set_config('app.suppress_log_entry', 'true', true);
SELECT set_config('test.today', (now() AT TIME ZONE 'America/Caracas')::date::text, true);

INSERT INTO public.businesses (id, name, slug)
VALUES
  ('3e000000-0000-0000-0000-000000000001', 'Prueba días sin cierre', 'prueba-dias-sin-cierre'),
  ('3e000000-0000-0000-0000-000000000002', 'Otro negocio días sin cierre', 'otro-negocio-dias-sin-cierre');

INSERT INTO public.user_business_access (user_id, business_id)
VALUES ('a0000000-0000-0000-0000-000000000002', '3e000000-0000-0000-0000-000000000001');

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES
  ('3e000000-0000-0000-0000-000000000011', '3e000000-0000-0000-0000-000000000001', 'UNCLOSED-01', 'Producto días sin cierre', 50, 40, true),
  ('3e000000-0000-0000-0000-000000000012', '3e000000-0000-0000-0000-000000000002', 'UNCLOSED-02', 'Producto del otro negocio', 50, 40, true);

-- Hace 5 días: ventas y cierre. Hace 4: ventas sin cierre. Hace 3: solo una
-- devolución sin ventas ni cierre. Hace 2: solo una anulación Cashea por
-- devolución (tasa del día 100 vs venta 80, con cupón inicial $4) sin ventas ni
-- cierre. Hace 6: solo anulación por error de registro (no debe aparecer).
-- Hace 7: venta Cashea + devolución el mismo día con tasa intradía distinta.
-- Hoy: ventas todavía sin cierre. El otro negocio vende hace 4 días.
INSERT INTO public.sales (id, business_id, user_id, date)
VALUES
  ('3e000000-0000-0000-0000-000000000101', '3e000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 5),
  ('3e000000-0000-0000-0000-000000000102', '3e000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 5),
  ('3e000000-0000-0000-0000-000000000103', '3e000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 7);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, exchange_rate, user_id, date)
VALUES
  ('3e000000-0000-0000-0000-000000000001', NULL, '3e000000-0000-0000-0000-000000000011', 1, 40, 3600, 90, 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 5),
  ('3e000000-0000-0000-0000-000000000001', NULL, '3e000000-0000-0000-0000-000000000011', 1, 40, 3600, 90, 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 4),
  ('3e000000-0000-0000-0000-000000000001', NULL, '3e000000-0000-0000-0000-000000000011', 2, 40, 3600, 90, 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 4),
  ('3e000000-0000-0000-0000-000000000001', '3e000000-0000-0000-0000-000000000103', '3e000000-0000-0000-0000-000000000011', 2, 40, 3200, 80, 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 7),
  ('3e000000-0000-0000-0000-000000000001', NULL, '3e000000-0000-0000-0000-000000000011', 1, 40, 3600, 90, 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date),
  ('3e000000-0000-0000-0000-000000000002', NULL, '3e000000-0000-0000-0000-000000000012', 1, 40, 3600, 90, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 4);

INSERT INTO public.returns (business_id, type, credit_usd, credit_ves, exchange_rate, user_id, date)
VALUES
  ('3e000000-0000-0000-0000-000000000001', 'refund', 40, 3600, 90, 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 3),
  ('3e000000-0000-0000-0000-000000000001', 'refund', 80, 8000, 100, 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 7);

INSERT INTO public.cashea_orders (
  id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
  total_usd, paid_today_usd, financed_usd, coupon_usd, initial_coupon_usd,
  service_fee_pct, advance_fee_pct, iva_pct, islr_pct, expected_net_usd,
  status, voided_at, voided_by, void_reason, void_note, void_exchange_rate, created_by
)
VALUES
  (
    '3e000000-0000-0000-0000-000000000201', '3e000000-0000-0000-0000-000000000001', '3e000000-0000-0000-0000-000000000101',
    current_setting('test.today')::date - 5, 80, 'UNC-VOID-ONLY', 'F-U-1',
    89, 31.60, 53.40, 10, 4, 4, 4, 16, 2, private.cashea_expected_net(89, 53.40, 4, 4, 16, 2, 4),
    'voided', ((current_setting('test.today')::date - 2)::timestamp + time '11:00') AT TIME ZONE 'America/Caracas',
    'a0000000-0000-0000-0000-000000000001', 'customer_return', 'Solo anulación en día -2', 100, 'a0000000-0000-0000-0000-000000000002'
  ),
  (
    '3e000000-0000-0000-0000-000000000202', '3e000000-0000-0000-0000-000000000001', '3e000000-0000-0000-0000-000000000102',
    current_setting('test.today')::date - 5, 80, 'UNC-REG-ERR', 'F-U-2',
    40, 20, 20, 0, 0, 4, 4, 16, 2, private.cashea_expected_net(40, 20, 4, 4, 16, 2, 0),
    'voided', ((current_setting('test.today')::date - 6)::timestamp + time '11:00') AT TIME ZONE 'America/Caracas',
    'a0000000-0000-0000-0000-000000000001', 'registration_error', 'Error en día -6', NULL, 'a0000000-0000-0000-0000-000000000002'
  ),
  (
    '3e000000-0000-0000-0000-000000000203', '3e000000-0000-0000-0000-000000000001', '3e000000-0000-0000-0000-000000000103',
    current_setting('test.today')::date - 7, 80, 'UNC-SAMEDAY', 'F-U-3',
    80, 30, 50, 0, 0, 4, 4, 16, 2, private.cashea_expected_net(80, 50, 4, 4, 16, 2, 0),
    'voided', ((current_setting('test.today')::date - 7)::timestamp + time '16:00') AT TIME ZONE 'America/Caracas',
    'a0000000-0000-0000-0000-000000000001', 'customer_return', 'Devolución mismo día -7', 100, 'a0000000-0000-0000-0000-000000000002'
  );

INSERT INTO public.cash_closes (business_id, date, total_usd, total_ves, exchange_rate, closed_by)
VALUES (
  '3e000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 5, 40, 3600, 90,
  'a0000000-0000-0000-0000-000000000002'
);

SELECT set_config('app.suppress_log_entry', 'false', true);

SELECT ok(
  NOT has_function_privilege('anon', 'public.get_unclosed_cash_close_days(uuid)', 'EXECUTE'),
  'anon no puede ejecutar get_unclosed_cash_close_days'
);

SELECT ok(
  NOT has_function_privilege('anon', 'private.get_unclosed_cash_close_days(uuid)', 'EXECUTE'),
  'anon no puede ejecutar private.get_unclosed_cash_close_days'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT results_eq(
  $$
    SELECT date, billed_operations, total_units_sold, total_usd, total_returns, total_returns_usd,
           cashea_receivable_usd, cashea_receivable_ves, cashea_voided_return_usd, cashea_voided_return_ves,
           net_usd, net_ves
    FROM public.get_unclosed_cash_close_days('3e000000-0000-0000-0000-000000000001')
  $$,
  $$
    VALUES
      (current_setting('test.today')::date - 2, 0, 0, 0::numeric, 0, 0::numeric, 0::numeric, 0::numeric, 57.40::numeric, 5740.00::numeric, 57.40::numeric, 5740.00::numeric),
      (current_setting('test.today')::date - 3, 0, 0, 0::numeric, 1, 40::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, -40::numeric, -3600::numeric),
      (current_setting('test.today')::date - 4, 2, 3, 120::numeric, 0, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 120::numeric, 10800::numeric),
      (current_setting('test.today')::date - 7, 1, 2, 80::numeric, 1, 80::numeric, 50::numeric, 4000::numeric, 50::numeric, 5000::numeric, 0::numeric, -600::numeric)
  $$,
  'Incluye días sin cierre con ventas, solo devoluciones, solo anulaciones Cashea por devolución y devolución mismo día; excluye cerrados, hoy y error de registro'
);

SELECT results_eq(
  $$
    SELECT billed_operations, total_transactions, total_units_sold, total_usd, total_ves,
           total_returns, total_returns_usd, total_returns_ves, net_usd, net_ves,
           cashea_receivable_usd, cashea_receivable_ves, cashea_voided_return_usd, cashea_voided_return_ves
    FROM public.get_unclosed_cash_close_days('3e000000-0000-0000-0000-000000000001')
    WHERE date = current_setting('test.today')::date - 7
  $$,
  $$
    SELECT * FROM public.get_cash_close_summary(
      '3e000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date - 7
    )
  $$,
  'get_unclosed_cash_close_days coincide con get_cash_close_summary en día con devolución Cashea del mismo día y cambio de tasa'
);

SELECT results_eq(
  $$
    SELECT billed_operations, total_transactions, total_units_sold, total_usd, total_ves,
           total_returns, total_returns_usd, total_returns_ves, net_usd, net_ves,
           cashea_receivable_usd, cashea_receivable_ves, cashea_voided_return_usd, cashea_voided_return_ves
    FROM public.get_unclosed_cash_close_days('3e000000-0000-0000-0000-000000000001')
    WHERE date = current_setting('test.today')::date - 2
  $$,
  $$
    SELECT * FROM public.get_cash_close_summary(
      '3e000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date - 2
    )
  $$,
  'get_unclosed_cash_close_days coincide con get_cash_close_summary en día con solo anulación Cashea por devolución'
);

SELECT results_eq(
  $$
    SELECT billed_operations, total_transactions, total_units_sold, total_usd, total_ves,
           total_returns, total_returns_usd, total_returns_ves, net_usd, net_ves,
           cashea_receivable_usd, cashea_receivable_ves, cashea_voided_return_usd, cashea_voided_return_ves
    FROM public.get_unclosed_cash_close_days('3e000000-0000-0000-0000-000000000001')
    WHERE date = current_setting('test.today')::date - 3
  $$,
  $$
    SELECT * FROM public.get_cash_close_summary(
      '3e000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date - 3
    )
  $$,
  'get_unclosed_cash_close_days coincide con get_cash_close_summary en día con solo devoluciones'
);

SELECT throws_ok(
  $$ SELECT * FROM public.get_unclosed_cash_close_days('3e000000-0000-0000-0000-000000000002') $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'El empleado no consulta un negocio sin acceso'
);

RESET ROLE;

INSERT INTO public.cash_closes (business_id, date, total_usd, total_ves, exchange_rate, closed_by)
VALUES
  ('3e000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2, 57.40, 5740, 100, 'a0000000-0000-0000-0000-000000000002'),
  ('3e000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 3, -40, -3600, 90, 'a0000000-0000-0000-0000-000000000002'),
  ('3e000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 4, 120, 10800, 90, 'a0000000-0000-0000-0000-000000000002'),
  ('3e000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 7, 0, -600, 100, 'a0000000-0000-0000-0000-000000000002');

SET LOCAL ROLE authenticated;

SELECT is_empty(
  $$ SELECT * FROM public.get_unclosed_cash_close_days('3e000000-0000-0000-0000-000000000001') $$,
  'Cerrar cada día lo saca de los días sin cierre'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT results_eq(
  $$ SELECT date FROM public.get_unclosed_cash_close_days('3e000000-0000-0000-0000-000000000002') $$,
  $$ VALUES (current_setting('test.today')::date - 4) $$,
  'El otro negocio solo ve sus propios días sin cierre'
);

SELECT * FROM finish();
ROLLBACK;
