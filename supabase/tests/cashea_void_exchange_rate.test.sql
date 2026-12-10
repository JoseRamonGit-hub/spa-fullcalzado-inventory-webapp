BEGIN;

SELECT plan(18);

SELECT set_config('test.today', ((now() AT TIME ZONE 'America/Caracas')::date)::text, true);
SELECT set_config('app.suppress_log_entry', 'true', true);

INSERT INTO public.businesses (id, name, slug)
VALUES
  ('3c000000-0000-0000-0000-000000000001', 'Cashea Tasa Anulación', 'cashea-tasa-anulacion'),
  ('3c000000-0000-0000-0000-000000000002', 'Cashea Sin Tasa', 'cashea-sin-tasa'),
  ('3c000000-0000-0000-0000-000000000003', 'Cashea Mismo Día', 'cashea-mismo-dia');

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES
  ('3c000000-0000-0000-0000-000000000011', '3c000000-0000-0000-0000-000000000001', 'VR-01', 'Producto Tasa 1', 20, 89, true),
  ('3c000000-0000-0000-0000-000000000012', '3c000000-0000-0000-0000-000000000002', 'VR-02', 'Producto Sin Tasa', 20, 100, true),
  ('3c000000-0000-0000-0000-000000000013', '3c000000-0000-0000-0000-000000000003', 'VR-03', 'Producto Mismo Día', 20, 100, true);

-- Cierre histórico guardado de hace 5 días (no debe recalcularse al anular una orden).
INSERT INTO public.cash_closes (
  business_id, date, total_usd, total_ves, exchange_rate, closed_by,
  cashea_receivable_usd, cashea_receivable_ves, cashea_voided_return_usd, cashea_voided_return_ves
)
VALUES (
  '3c000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 5,
  31.60, 2528.00, 80, 'a0000000-0000-0000-0000-000000000001',
  57.40, 4592.00, 0, 0
);

-- Venta pasada (hace 5 días) con tasa 80 y cupón en cuota inicial $4 ($31.60 inicial, $53.40 financiado => $57.40 por cobrar).
INSERT INTO public.sales (id, business_id, user_id, date)
VALUES
  ('3c000000-0000-0000-0000-000000000101', '3c000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 5),
  ('3c000000-0000-0000-0000-000000000102', '3c000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 5),
  ('3c000000-0000-0000-0000-000000000103', '3c000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 5),
  ('3c000000-0000-0000-0000-000000000104', '3c000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 5),
  ('3c000000-0000-0000-0000-000000000105', '3c000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 5),
  ('3c000000-0000-0000-0000-000000000201', '3c000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 3);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, exchange_rate, user_id, date)
VALUES
  ('3c000000-0000-0000-0000-000000000001', '3c000000-0000-0000-0000-000000000101', '3c000000-0000-0000-0000-000000000011', 1, 89, 7120, 80, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 5);

INSERT INTO public.cashea_deposits (id, business_id, deposit_date, received_ves, expected_net_usd, created_by)
VALUES ('3c000000-0000-0000-0000-000000000401', '3c000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2, 4000, 51.20, 'a0000000-0000-0000-0000-000000000001');

INSERT INTO public.cashea_orders (
  id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
  total_usd, paid_today_usd, financed_usd, coupon_usd, initial_coupon_usd,
  service_fee_pct, advance_fee_pct, iva_pct, islr_pct, expected_net_usd,
  status, deposit_id, collected_at, voided_at, voided_by, void_reason, void_note, created_by
)
VALUES
  -- 301: orden pendiente de hace 5 días con cupón inicial ($4) y tasa 80; se anulará por devolución en día posterior con tasa 100
  (
    '3c000000-0000-0000-0000-000000000301', '3c000000-0000-0000-0000-000000000001', '3c000000-0000-0000-0000-000000000101',
    current_setting('test.today')::date - 5, 80, 'VR-NEXTDAY', 'F-VR-1',
    89, 31.60, 53.40, 10, 4, 4, 4, 16, 2, private.cashea_expected_net(89, 53.40, 4, 4, 16, 2, 4),
    'pending', NULL, NULL, NULL, NULL, NULL, NULL, 'a0000000-0000-0000-0000-000000000001'
  ),
  -- 302: orden pendiente para probar anulación por registration_error (void_exchange_rate debe quedar NULL)
  (
    '3c000000-0000-0000-0000-000000000302', '3c000000-0000-0000-0000-000000000001', '3c000000-0000-0000-0000-000000000102',
    current_setting('test.today')::date - 5, 80, 'VR-REGERR', 'F-VR-2',
    89, 31.60, 53.40, 10, 4, 4, 4, 16, 2, private.cashea_expected_net(89, 53.40, 4, 4, 16, 2, 4),
    'pending', NULL, NULL, NULL, NULL, NULL, NULL, 'a0000000-0000-0000-0000-000000000001'
  ),
  -- 303: orden pendiente para validar constraint en status = 'pending'
  (
    '3c000000-0000-0000-0000-000000000303', '3c000000-0000-0000-0000-000000000001', '3c000000-0000-0000-0000-000000000103',
    current_setting('test.today')::date - 5, 80, 'VR-PEND', 'F-VR-3',
    89, 31.60, 53.40, 10, 4, 4, 4, 16, 2, private.cashea_expected_net(89, 53.40, 4, 4, 16, 2, 4),
    'pending', NULL, NULL, NULL, NULL, NULL, NULL, 'a0000000-0000-0000-0000-000000000001'
  ),
  -- 304: orden cobrada para validar constraint en status = 'collected'
  (
    '3c000000-0000-0000-0000-000000000304', '3c000000-0000-0000-0000-000000000001', '3c000000-0000-0000-0000-000000000104',
    current_setting('test.today')::date - 5, 80, 'VR-COL', 'F-VR-4',
    89, 31.60, 53.40, 10, 4, 4, 4, 16, 2, private.cashea_expected_net(89, 53.40, 4, 4, 16, 2, 4),
    'collected', '3c000000-0000-0000-0000-000000000401', now(), NULL, NULL, NULL, NULL, 'a0000000-0000-0000-0000-000000000001'
  ),
  -- 305: orden histórica anulada por devolución sin void_exchange_rate (compatibilidad hacia atrás)
  (
    '3c000000-0000-0000-0000-000000000305', '3c000000-0000-0000-0000-000000000001', '3c000000-0000-0000-0000-000000000105',
    current_setting('test.today')::date - 5, 80, 'VR-HIST-NULL', 'F-VR-5',
    89, 31.60, 53.40, 10, 4, 4, 4, 16, 2, private.cashea_expected_net(89, 53.40, 4, 4, 16, 2, 4),
    'voided', NULL, NULL, ((current_setting('test.today')::date - 4)::timestamp + time '10:00') AT TIME ZONE 'America/Caracas',
    'a0000000-0000-0000-0000-000000000001', 'customer_return', 'Histórica sin tasa de anulación', 'a0000000-0000-0000-0000-000000000001'
  ),
  -- 306: negocio sin tasa registrada en exchange_rates; debe respaldar con la tasa original (72.5000)
  (
    '3c000000-0000-0000-0000-000000000306', '3c000000-0000-0000-0000-000000000002', '3c000000-0000-0000-0000-000000000201',
    current_setting('test.today')::date - 3, 72.5, 'VR-FALLBACK', 'F-VR-6',
    100, 40, 60, 0, 0, 4, 4, 16, 2, private.cashea_expected_net(100, 60, 4, 4, 16, 2, 0),
    'pending', NULL, NULL, NULL, NULL, NULL, NULL, 'a0000000-0000-0000-0000-000000000001'
  );

-- Tasas del negocio 1: primero 80 hace una hora, luego 100 ahora (tasa vigente al anular)
INSERT INTO public.exchange_rates (business_id, rate, source, updated_by, updated_at)
VALUES
  ('3c000000-0000-0000-0000-000000000001', 80, 'manual', 'a0000000-0000-0000-0000-000000000001', now() - interval '2 hours'),
  ('3c000000-0000-0000-0000-000000000001', 100, 'manual', 'a0000000-0000-0000-0000-000000000001', now() - interval '1 hour');

CREATE TEMP TABLE historical_close_snapshot ON COMMIT DROP AS
SELECT * FROM public.cash_closes
WHERE business_id = '3c000000-0000-0000-0000-000000000001'
  AND date = current_setting('test.today')::date - 5;

GRANT SELECT ON historical_close_snapshot TO authenticated;

SELECT set_config('app.suppress_log_entry', 'false', true);

-- 1. Restricciones en cashea_orders.void_exchange_rate
SELECT throws_ok(
  $$ UPDATE public.cashea_orders SET void_exchange_rate = 90 WHERE id = '3c000000-0000-0000-0000-000000000303' $$,
  '23514',
  NULL,
  'Una Orden Cashea Pendiente no puede guardar void_exchange_rate'
);

SELECT throws_ok(
  $$ UPDATE public.cashea_orders SET void_exchange_rate = 90 WHERE id = '3c000000-0000-0000-0000-000000000304' $$,
  '23514',
  NULL,
  'Una Orden Cashea Cobrada no puede guardar void_exchange_rate'
);

SELECT throws_ok(
  $$ UPDATE public.cashea_orders SET void_exchange_rate = 0 WHERE id = '3c000000-0000-0000-0000-000000000305' $$,
  '23514',
  NULL,
  'void_exchange_rate debe ser estrictamente positivo (rechaza 0)'
);

SELECT throws_ok(
  $$ UPDATE public.cashea_orders SET void_exchange_rate = -5 WHERE id = '3c000000-0000-0000-0000-000000000305' $$,
  '23514',
  NULL,
  'void_exchange_rate debe ser estrictamente positivo (rechaza negativo)'
);

SELECT is(
  (SELECT void_exchange_rate FROM public.cashea_orders WHERE id = '3c000000-0000-0000-0000-000000000305'),
  NULL::numeric(12,4),
  'Una orden histórica anulada por devolución admite void_exchange_rate NULL'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

-- 2. Respaldo cuando el negocio no tiene tasa registrada en exchange_rates
SELECT public.void_cashea_order(
  '3c000000-0000-0000-0000-000000000002',
  '3c000000-0000-0000-0000-000000000306',
  'customer_return',
  'Sin tasa en el negocio'
);

SELECT is(
  (SELECT void_exchange_rate FROM public.cashea_orders WHERE id = '3c000000-0000-0000-0000-000000000306'),
  72.5000::numeric(12,4),
  'Sin tasa registrada en el negocio, void_cashea_order respalda con la tasa original de la orden'
);

-- 3. Error de registro: void_exchange_rate queda NULL y no genera compensación
SELECT public.void_cashea_order(
  '3c000000-0000-0000-0000-000000000001',
  '3c000000-0000-0000-0000-000000000302',
  'registration_error',
  'Orden mal cargada'
);

SELECT is(
  (SELECT void_exchange_rate FROM public.cashea_orders WHERE id = '3c000000-0000-0000-0000-000000000302'),
  NULL::numeric(12,4),
  'Anular por Error de registro deja void_exchange_rate en NULL'
);

RESET ROLE;

SELECT throws_ok(
  $$ UPDATE public.cashea_orders SET void_exchange_rate = 100 WHERE id = '3c000000-0000-0000-0000-000000000302' $$,
  '23514',
  NULL,
  'Una orden anulada por Error de registro no puede tener void_exchange_rate'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

-- 4. Anulación en día posterior con variación de tasa (T1=80 -> T2=100) y Cupón de cuota inicial ($4)
SELECT public.void_cashea_order(
  '3c000000-0000-0000-0000-000000000001',
  '3c000000-0000-0000-0000-000000000301',
  'customer_return',
  'Devolución en día posterior con nueva tasa'
);

SELECT is(
  (SELECT void_exchange_rate FROM public.cashea_orders WHERE id = '3c000000-0000-0000-0000-000000000301'),
  100.0000::numeric(12,4),
  'Anular por Devolución del cliente guarda la tasa vigente del negocio (100)'
);

-- Registro de la devolución hoy a tasa 100 ($89 => 8900 Bs.)
SELECT public.process_return(
  '3c000000-0000-0000-0000-000000000001',
  'refund',
  '[{"product_id":"3c000000-0000-0000-0000-000000000011","quantity":1,"price_usd":89,"price_ves":8900}]'::jsonb,
  NULL,
  100,
  'Devolución de compra Cashea previa'
);

-- Hoy: crédito -89 (-8900 Bs.) + Cashea anulado +57.40 (+5740 Bs. a tasa 100) => Total producido -31.60 (-3160 Bs., la Inicial reembolsada a tasa 100)
SELECT results_eq(
  $$
    SELECT total_returns_usd, total_returns_ves, cashea_receivable_usd, cashea_receivable_ves,
           cashea_voided_return_usd, cashea_voided_return_ves, net_usd, net_ves
    FROM public.get_cash_close_summary('3c000000-0000-0000-0000-000000000001')
  $$,
  $$ VALUES (89.00::numeric, 8900.00::numeric, 0::numeric, 0::numeric, 57.40::numeric, 5740.00::numeric, -31.60::numeric, -3160.00::numeric) $$,
  'Devolución en día posterior con tasa nueva valora Cashea anulado a tasa 100 (incluyendo cupón inicial) y cuadra con la Inicial'
);

-- Histórico (hace 4 días, orden 305 con void_exchange_rate NULL): respalda con exchange_rate original (80 => 4592 Bs.)
SELECT results_eq(
  $$
    SELECT cashea_voided_return_usd, cashea_voided_return_ves
    FROM public.get_cash_close_summary('3c000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 4)
  $$,
  $$ VALUES (57.40::numeric, 4592.00::numeric) $$,
  'Una orden histórica sin void_exchange_rate respalda con su exchange_rate original'
);

-- El cierre histórico guardado hace 5 días permanece intacto
SELECT results_eq(
  $$
    SELECT to_jsonb(c) FROM public.cash_closes c
    WHERE business_id = '3c000000-0000-0000-0000-000000000001' AND date = current_setting('test.today')::date - 5
  $$,
  $$ SELECT to_jsonb(c) FROM historical_close_snapshot c $$,
  'Los cierres históricos guardados nunca se recalculan al anular órdenes pasadas'
);

-- 5. Devolución Cashea el mismo día con cambio de tasa intradía (T1=40 -> T2=50) y Cupón de cuota inicial ($4)
-- Usamos el negocio 3 en el día de hoy para probar aislado con RPCs públicas de punta a punta.
RESET ROLE;
INSERT INTO public.exchange_rates (business_id, rate, source, updated_by, updated_at)
VALUES ('3c000000-0000-0000-0000-000000000003', 40, 'manual', 'a0000000-0000-0000-0000-000000000001', now() - interval '30 minutes');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT set_config(
  'test.same_day_sale_id',
  public.create_cashea_sale(
    '3c000000-0000-0000-0000-000000000003',
    '[{"product_id":"3c000000-0000-0000-0000-000000000013","quantity":1,"price_usd":100,"price_ves":4000}]'::jsonb,
    40,
    '{"order_number":"VR-SAMEDAY","invoice_number":"F-SD-1","coupon_usd":10,"initial_coupon_usd":4,"total_usd":100,"paid_today_usd":36,"financed_usd":60}'::jsonb
  )::text,
  true
);

-- Cambio de tasa intradía: sube de 40 a 50
RESET ROLE;
INSERT INTO public.exchange_rates (business_id, rate, source, updated_by, updated_at)
VALUES ('3c000000-0000-0000-0000-000000000003', 50, 'manual', 'a0000000-0000-0000-0000-000000000001', now());
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

-- Cliente devuelve el mismo día a tasa 50 ($100 => 5000 Bs.) y se anula la orden por customer_return
SELECT public.process_return(
  '3c000000-0000-0000-0000-000000000003',
  'refund',
  '[{"product_id":"3c000000-0000-0000-0000-000000000013","quantity":1,"price_usd":100,"price_ves":5000}]'::jsonb,
  NULL,
  50,
  'Devolución mismo día con tasa intradía 50'
);

SELECT public.void_cashea_order(
  '3c000000-0000-0000-0000-000000000003',
  (
    SELECT id FROM public.cashea_orders
    WHERE business_id = '3c000000-0000-0000-0000-000000000003'
      AND sale_id = current_setting('test.same_day_sale_id')::uuid
  ),
  'customer_return',
  'Devolución el mismo día'
);

SELECT is(
  (
    SELECT void_exchange_rate FROM public.cashea_orders
    WHERE business_id = '3c000000-0000-0000-0000-000000000003'
      AND sale_id = current_setting('test.same_day_sale_id')::uuid
  ),
  50.0000::numeric(12,4),
  'Devolución el mismo día captura la nueva tasa intradía (50)'
);

-- Venta: Inicial $36*40=1440 Bs., Por cobrar $64*40=2560 Bs., Total facturado $100/4000 Bs.
-- Devolución: crédito $100*50=5000 Bs., Cashea anulado $64*50=3200 Bs.
-- Total producido: USD = 36 - 100 + 64 = 0.00; Bs. = 1440 - 5000 + 3200 = -360.00 (= 36*40 - 36*50).
SELECT results_eq(
  $$
    SELECT total_usd, total_ves, total_returns_usd, total_returns_ves,
           cashea_receivable_usd, cashea_receivable_ves,
           cashea_voided_return_usd, cashea_voided_return_ves,
           net_usd, net_ves
    FROM public.get_cash_close_summary('3c000000-0000-0000-0000-000000000003')
  $$,
  $$
    VALUES (
      100.00::numeric, 4000.00::numeric, 100.00::numeric, 5000.00::numeric,
      64.00::numeric, 2560.00::numeric,
      64.00::numeric, 3200.00::numeric,
      0.00::numeric, -360.00::numeric
    )
  $$,
  'Devolución el mismo día mantiene Por cobrar a tasa de venta (40), compensa a tasa intradía (50) y cuadra Total producido en Bs.'
);

SELECT results_eq(
  $$
    SELECT sales_count, net_usd, net_ves
    FROM public.get_sales_summary('3c000000-0000-0000-0000-000000000003')
  $$,
  $$ VALUES (1::integer, 0.00::numeric, -360.00::numeric) $$,
  'get_sales_summary refleja la regla unificada del mismo día en USD y Bs.'
);

SELECT results_eq(
  $$
    SELECT total_billed_usd, total_produced_usd
    FROM public.get_dashboard_daily_metrics('3c000000-0000-0000-0000-000000000003')
  $$,
  $$ VALUES (100.00::numeric, 0.00::numeric) $$,
  'get_dashboard_daily_metrics refleja Total facturado y Total producido con devolución Cashea del mismo día'
);

SELECT lives_ok(
  $$ SELECT public.generate_daily_cash_close('3c000000-0000-0000-0000-000000000003') $$,
  'generate_daily_cash_close guarda el cierre del día con devolución Cashea del mismo día'
);

SELECT results_eq(
  $$
    SELECT total_usd, total_ves, total_returns_usd, total_returns_ves,
           cashea_receivable_usd, cashea_receivable_ves,
           cashea_voided_return_usd, cashea_voided_return_ves
    FROM public.cash_closes
    WHERE business_id = '3c000000-0000-0000-0000-000000000003'
      AND date = current_setting('test.today')::date
  $$,
  $$
    VALUES (
      0.00::numeric(12,2), -360.00::numeric(12,2), 100.00::numeric(12,2), 5000.00::numeric(12,2),
      64.00::numeric(12,2), 2560.00::numeric(12,2),
      64.00::numeric(12,2), 3200.00::numeric(12,2)
    )
  $$,
  'El cierre guardado almacena ambos renglones Cashea y el Total producido exacto en Bs.'
);

SELECT * FROM finish();
ROLLBACK;
