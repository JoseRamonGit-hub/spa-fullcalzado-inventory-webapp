-- ==========================================================================
-- TEST SUITE: cashea_attach_order_api
-- Issue #153: api.attach_cashea_order, Caracas-day & cashea.attach_past RBAC,
-- idempotency, discrepancy preservation ($89 vs $90), exact match,
-- replacement sales, and cash close immutability.
-- ==========================================================================

BEGIN;

SELECT plan(33);

SELECT set_config('test.today', ((now() AT TIME ZONE 'America/Caracas')::date)::text, true);
SELECT set_config('app.suppress_log_entry', 'true', true);

INSERT INTO public.businesses (id, name, slug, is_active)
VALUES
  ('53000000-0000-0000-0000-000000000001', 'Cashea Attach A', 'cashea-attach-a', true),
  ('53000000-0000-0000-0000-000000000002', 'Cashea Attach B', 'cashea-attach-b', true),
  ('53000000-0000-0000-0000-000000000003', 'Cashea Attach Off', 'cashea-attach-off', false);

INSERT INTO public.user_business_access (user_id, business_id)
VALUES
  ('a0000000-0000-0000-0000-000000000002', '53000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002', '53000000-0000-0000-0000-000000000003'),
  ('a0000000-0000-0000-0000-000000000004', '53000000-0000-0000-0000-000000000002');

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES
  ('53000000-0000-0000-0000-000000000011', '53000000-0000-0000-0000-000000000001', 'ATT-89', 'Par 89 USD', 50, 89, true),
  ('53000000-0000-0000-0000-000000000012', '53000000-0000-0000-0000-000000000001', 'ATT-60', 'Par 60 USD', 50, 60, true),
  ('53000000-0000-0000-0000-000000000013', '53000000-0000-0000-0000-000000000001', 'ATT-40', 'Par 40 USD', 50, 40, true),
  ('53000000-0000-0000-0000-000000000014', '53000000-0000-0000-0000-000000000002', 'ATT-B', 'Par Tienda B', 20, 50, true);

-- Past closed day (today - 1): $89 sale with saved cash close
INSERT INTO public.sales (id, business_id, user_id, date, time, created_at, exchange_rate)
VALUES (
  '53000000-0000-0000-0000-000000000101',
  '53000000-0000-0000-0000-000000000001',
  'a0000000-0000-0000-0000-000000000002',
  current_setting('test.today')::date - 1,
  time '15:00:00',
  ((current_setting('test.today')::date - 1)::timestamp + time '15:00:00') AT TIME ZONE 'America/Caracas',
  40
);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, total_ves, exchange_rate, user_id, date, line_number)
VALUES (
  '53000000-0000-0000-0000-000000000001',
  '53000000-0000-0000-0000-000000000101',
  '53000000-0000-0000-0000-000000000011',
  1, 89, 3560, 3560, 40,
  'a0000000-0000-0000-0000-000000000002',
  current_setting('test.today')::date - 1,
  1
);

INSERT INTO public.cash_closes (business_id, date, total_usd, total_ves, exchange_rate, closed_by)
VALUES (
  '53000000-0000-0000-0000-000000000001',
  current_setting('test.today')::date - 1,
  89, 3560, 40,
  'a0000000-0000-0000-0000-000000000001'
);

CREATE TEMP TABLE saved_past_close ON COMMIT DROP AS
SELECT * FROM public.cash_closes
WHERE business_id = '53000000-0000-0000-0000-000000000001'
  AND date = current_setting('test.today')::date - 1;
GRANT SELECT ON saved_past_close TO authenticated;

-- Past UNCLOSED day (today - 2): $89 sale to test get_unclosed_cash_close_days parity
INSERT INTO public.sales (id, business_id, user_id, date, time, created_at, exchange_rate)
VALUES (
  '53000000-0000-0000-0000-000000000102',
  '53000000-0000-0000-0000-000000000001',
  'a0000000-0000-0000-0000-000000000002',
  current_setting('test.today')::date - 2,
  time '11:00:00',
  ((current_setting('test.today')::date - 2)::timestamp + time '11:00:00') AT TIME ZONE 'America/Caracas',
  40
);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, total_ves, exchange_rate, user_id, date, line_number)
VALUES (
  '53000000-0000-0000-0000-000000000001',
  '53000000-0000-0000-0000-000000000102',
  '53000000-0000-0000-0000-000000000011',
  1, 89, 3560, 3560, 40,
  'a0000000-0000-0000-0000-000000000002',
  current_setting('test.today')::date - 2,
  1
);

-- Store B sale for cross-business checks
INSERT INTO public.sales (id, business_id, user_id, date, exchange_rate)
VALUES (
  '53000000-0000-0000-0000-000000000201',
  '53000000-0000-0000-0000-000000000002',
  'a0000000-0000-0000-0000-000000000004',
  current_setting('test.today')::date,
  40
);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, total_ves, exchange_rate, user_id, date, line_number)
VALUES (
  '53000000-0000-0000-0000-000000000002',
  '53000000-0000-0000-0000-000000000201',
  '53000000-0000-0000-0000-000000000014',
  1, 50, 2000, 2000, 40,
  'a0000000-0000-0000-0000-000000000004',
  current_setting('test.today')::date,
  1
);

-- Sale with voided customer_return order (must reject re-attach)
INSERT INTO public.sales (id, business_id, user_id, date, exchange_rate)
VALUES (
  '53000000-0000-0000-0000-000000000103',
  '53000000-0000-0000-0000-000000000001',
  'a0000000-0000-0000-0000-000000000002',
  current_setting('test.today')::date,
  40
);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, total_ves, exchange_rate, user_id, date, line_number)
VALUES (
  '53000000-0000-0000-0000-000000000001',
  '53000000-0000-0000-0000-000000000103',
  '53000000-0000-0000-0000-000000000012',
  1, 60, 2400, 2400, 40,
  'a0000000-0000-0000-0000-000000000002',
  current_setting('test.today')::date,
  1
);

INSERT INTO public.cashea_orders (
  id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
  total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, iva_pct, islr_pct,
  expected_net_usd, status, voided_at, voided_by, void_reason, void_note, void_exchange_rate, created_by
) VALUES (
  '53000000-0000-0000-0000-000000000303',
  '53000000-0000-0000-0000-000000000001',
  '53000000-0000-0000-0000-000000000103',
  current_setting('test.today')::date,
  40, 'ATT-VOID-RET', 'F-VOID-RET',
  60, 24, 36, 4, 4, 16, 2,
  private.cashea_expected_net(60, 36, 4, 4, 16, 2, 0),
  'voided', now(), 'a0000000-0000-0000-0000-000000000001', 'customer_return', 'Devuelto', 40,
  'a0000000-0000-0000-0000-000000000002'
);

SELECT set_config('app.suppress_log_entry', 'false', true);

-- 1-2. Privileges
SELECT ok(
  NOT has_function_privilege('anon', 'api.attach_cashea_order(uuid,uuid,uuid,jsonb)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'cashea.attach_order(uuid,uuid,uuid,jsonb)', 'EXECUTE'),
  'anon no puede ejecutar api.attach_cashea_order ni cashea.attach_order'
);

SELECT ok(
  NOT has_table_privilege('authenticated', 'cashea.order_attach_requests', 'SELECT')
    AND NOT has_table_privilege('authenticated', 'cashea.order_attach_requests', 'INSERT')
    AND NOT has_function_privilege('authenticated', 'cashea.attach_order_receipt(uuid,uuid)', 'EXECUTE'),
  'authenticated no tiene acceso directo a cashea.order_attach_requests ni a cashea.attach_order_receipt'
);

-- 3. Employee creates $89 sale today and attaches $90 Cashea order (discrepancy +$1)
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT set_config(
  'test.sale_89',
  (
    SELECT sale_id::text
    FROM api.confirm_sale(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000001',
      '[{"product_id":"53000000-0000-0000-0000-000000000011","quantity":1,"price_usd":89}]'::jsonb,
      40,
      0
    )
  ),
  true
);

CREATE TEMP TABLE attach_disc_receipt ON COMMIT DROP AS
SELECT *
FROM api.attach_cashea_order(
  '53000000-0000-0000-0000-000000000001',
  '53000000-0000-4000-8000-000000000010',
  current_setting('test.sale_89')::uuid,
  '{"order_number":" 153-DISC ","invoice_number":" FAC-153-1 ","total_usd":90,"paid_today_usd":36,"financed_usd":54}'::jsonb
);

SELECT results_eq(
  $$
    SELECT order_number, invoice_number, total_usd, paid_today_usd, financed_usd, receivable_usd,
           sale_total_usd, discrepancy_usd, has_pending_discrepancy, attached_at IS NOT NULL
    FROM attach_disc_receipt
  $$,
  $$
    VALUES ('153-DISC'::text, 'FAC-153-1'::text, 90.00::numeric, 36.00::numeric, 54.00::numeric, 54.00::numeric,
            89.00::numeric, 1.00::numeric, true, true)
  $$,
  'El empleado asocia hoy una Orden de $90 a una Venta de $89 conservando ambos importes y marcando discrepancia +$1'
);

SELECT results_eq(
  $$
    SELECT total_usd, surcharge_usd, cashea_order_total_usd, cashea_order_discrepancy_usd, has_cashea_discrepancy
    FROM api.sales
    WHERE sale_id = current_setting('test.sale_89')::uuid
  $$,
  $$ VALUES (89.00::numeric, 0.00::numeric(12,2), 90.00::numeric(12,2), 1.00::numeric(12,2), true) $$,
  'api.sales conserva la Venta en $89 sin inferir recargo y expone la discrepancia pendiente de +$1'
);

SELECT results_eq(
  $$
    SELECT sale_total_usd, total_usd, discrepancy_usd, has_pending_discrepancy
    FROM api.cashea_orders
    WHERE id = (SELECT id FROM attach_disc_receipt)
  $$,
  $$ VALUES (89.00::numeric(12,2), 90.00::numeric(12,2), 1.00::numeric(12,2), true) $$,
  'api.cashea_orders expone ambos importes y has_pending_discrepancy = true'
);

SELECT results_eq(
  $$
    SELECT sale_total_usd, total_usd, discrepancy_usd, has_pending_discrepancy
    FROM api.get_cashea_order_detail(
      '53000000-0000-0000-0000-000000000001',
      (SELECT id FROM attach_disc_receipt)
    )
  $$,
  $$ VALUES (89.00::numeric, 90.00::numeric, 1.00::numeric, true) $$,
  'api.get_cashea_order_detail expone ambos importes y discrepancia pendiente para revisión'
);

-- Note: today also has sale 103 ($60, voided customer_return $36 at rate 40 -> total_usd = 60, receivable = 36, voided_return = 36, net = 60)
-- Plus sale_89 ($89, attached order $90 with financed $54 -> total_usd stays +89, receivable +54, net +35)
-- Combined today: total_usd = 149 (NOT 150!), total_ves = 5960 (NOT 6000!), cashea_receivable_usd = 90, net_usd = 95, net_ves = 3800
SELECT results_eq(
  $$
    SELECT total_usd, total_ves, cashea_receivable_usd, cashea_receivable_ves, net_usd, net_ves
    FROM api.get_sales_summary('53000000-0000-0000-0000-000000000001')
  $$,
  $$ VALUES (149.00::numeric, 5960.00::numeric, 90.00::numeric, 3600.00::numeric, 95.00::numeric, 3800.00::numeric) $$,
  'api.get_sales_summary no incrementa automáticamente Total facturado ($149 y Bs 5960, no $150)'
);

SELECT results_eq(
  $$
    SELECT total_billed_usd, total_produced_usd
    FROM public.get_dashboard_daily_metrics('53000000-0000-0000-0000-000000000001')
  $$,
  $$ VALUES (149.00::numeric, 95.00::numeric) $$,
  'El Dashboard diario conserva Total facturado $149 y descuenta Por cobrar Cashea sin inferir recargo'
);

-- 4. Idempotent retry returns exact same order without duplicating
SELECT results_eq(
  $$
    SELECT id, order_number, sale_total_usd, discrepancy_usd, has_pending_discrepancy
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000010',
      current_setting('test.sale_89')::uuid,
      '{"order_number":"153-DISC","invoice_number":"FAC-153-1","total_usd":90,"paid_today_usd":36,"financed_usd":54}'::jsonb
    )
  $$,
  $$
    SELECT id, order_number, sale_total_usd, discrepancy_usd, has_pending_discrepancy
    FROM attach_disc_receipt
  $$,
  'Reintentar con la misma request_id y contenido equivalente devuelve la misma orden sin duplicar'
);

SELECT is(
  (
    SELECT count(*)::integer
    FROM api.cashea_orders
    WHERE business_id = '53000000-0000-0000-0000-000000000001'
      AND sale_id = current_setting('test.sale_89')::uuid
  ),
  1,
  'El reintento idempotente no crea órdenes duplicadas'
);

SELECT throws_ok(
  $$
    SELECT *
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000010',
      current_setting('test.sale_89')::uuid,
      '{"order_number":"153-OTRA","invoice_number":"FAC-153-1","total_usd":90,"paid_today_usd":36,"financed_usd":54}'::jsonb
    )
  $$,
  'P0001',
  'La clave de confirmación ya se usó con otra asociación de Orden Cashea.',
  'Reutilizar la misma request_id con contenido distinto se rechaza'
);

SELECT throws_ok(
  $$
    SELECT *
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000011',
      current_setting('test.sale_89')::uuid,
      '{"order_number":"153-DUP","invoice_number":"FAC-153-2","total_usd":89,"paid_today_usd":35,"financed_usd":54}'::jsonb
    )
  $$,
  'P0001',
  'Esta venta ya tiene una Orden Cashea',
  'Una segunda clave sobre la misma venta con orden activa se rechaza'
);

-- 5. Exact match ($89 + $1 surcharge = $90 sale vs $90 order) generates NO artificial discrepancy
SELECT set_config(
  'test.sale_90_surcharge',
  (
    SELECT sale_id::text
    FROM api.confirm_sale(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000002',
      '[{"product_id":"53000000-0000-0000-0000-000000000011","quantity":1,"price_usd":89}]'::jsonb,
      40,
      1
    )
  ),
  true
);

SELECT results_eq(
  $$
    SELECT sale_total_usd, total_usd, discrepancy_usd, has_pending_discrepancy
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000012',
      current_setting('test.sale_90_surcharge')::uuid,
      '{"order_number":"153-MATCH","invoice_number":"FAC-153-M","total_usd":90,"paid_today_usd":36,"financed_usd":54}'::jsonb
    )
  $$,
  $$ VALUES (90.00::numeric, 90.00::numeric, 0.00::numeric, false) $$,
  'Una coincidencia ($89 + $1 recargo = $90 frente a Orden $90) no genera discrepancia artificial'
);

SELECT is(
  (SELECT has_cashea_discrepancy FROM api.sales WHERE sale_id = current_setting('test.sale_90_surcharge')::uuid),
  false,
  'api.sales marca has_cashea_discrepancy = false cuando Venta y Orden coinciden'
);

-- 6. Negative discrepancy (Sale $90 vs Order $89 -> discrepancy -1.00, no inferred discount)
SELECT set_config(
  'test.sale_90_neg',
  (
    SELECT sale_id::text
    FROM api.confirm_sale(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000003',
      '[{"product_id":"53000000-0000-0000-0000-000000000011","quantity":1,"price_usd":89}]'::jsonb,
      40,
      1
    )
  ),
  true
);

SELECT results_eq(
  $$
    SELECT sale_total_usd, total_usd, discrepancy_usd, has_pending_discrepancy
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000013',
      current_setting('test.sale_90_neg')::uuid,
      '{"order_number":"153-NEG","invoice_number":"FAC-153-N","total_usd":89,"paid_today_usd":35,"financed_usd":54}'::jsonb
    )
  $$,
  $$ VALUES (90.00::numeric, 89.00::numeric, -1.00::numeric, true) $$,
  'Una Orden menor a la Venta ($89 frente a $90) conserva ambos importes con discrepancia -$1 sin inferir descuento'
);

-- 7. Eligibility, RBAC, Caracas day, cross-business and payload checks
SELECT throws_ok(
  $$
    SELECT *
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000014',
      '53000000-0000-0000-0000-000000000101',
      '{"order_number":"153-PAST-EMP","invoice_number":"FAC-P1","total_usd":90,"paid_today_usd":36,"financed_usd":54}'::jsonb
    )
  $$,
  'P0001',
  'Solo el Administrador puede asociar una Orden Cashea a una venta de otro día',
  'El empleado sin cashea.attach_past no puede asociar a una venta de otra jornada de Caracas'
);

SELECT throws_ok(
  $$
    SELECT *
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000015',
      '53000000-0000-0000-0000-000000000103',
      '{"order_number":"153-AFTER-RET","invoice_number":"FAC-R1","total_usd":60,"paid_today_usd":24,"financed_usd":36}'::jsonb
    )
  $$,
  'P0001',
  'No se puede asociar una Orden Cashea a una venta cuya orden fue anulada por devolución del cliente',
  'Una venta cuya orden se anuló por Devolución del cliente no es elegible para asociar otra'
);

SELECT throws_ok(
  $$
    SELECT *
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000016',
      '53000000-0000-0000-0000-000000000201',
      '{"order_number":"153-XBUS","invoice_number":"FAC-XB","total_usd":50,"paid_today_usd":20,"financed_usd":30}'::jsonb
    )
  $$,
  'P0001',
  'Venta inexistente o perteneciente a otro negocio',
  'No permite asociar una venta perteneciente a otro negocio'
);

SELECT throws_ok(
  $$
    SELECT *
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000002',
      '53000000-0000-4000-8000-000000000017',
      '53000000-0000-0000-0000-000000000201',
      '{"order_number":"153-NOACC","invoice_number":"FAC-NA","total_usd":50,"paid_today_usd":20,"financed_usd":30}'::jsonb
    )
  $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'Rechaza un negocio sin acceso asignado'
);

SELECT throws_ok(
  $$
    SELECT *
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000003',
      '53000000-0000-4000-8000-000000000018',
      '53000000-0000-0000-0000-000000000101',
      '{"order_number":"153-OFF","invoice_number":"FAC-OFF","total_usd":89,"paid_today_usd":35,"financed_usd":54}'::jsonb
    )
  $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'Rechaza un negocio inactivo'
);

SELECT throws_ok(
  $$
    SELECT *
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000001',
      NULL,
      current_setting('test.sale_89')::uuid,
      '{"order_number":"153-NOREQ","invoice_number":"FAC-NR","total_usd":89,"paid_today_usd":35,"financed_usd":54}'::jsonb
    )
  $$,
  'P0001',
  'Falta la clave de confirmación de la asociación.',
  'Exige request_id obligatorio'
);

SELECT throws_ok(
  $$
    SELECT *
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000019',
      current_setting('test.sale_89')::uuid,
      '{"order_number":"153-BADK","invoice_number":"FAC-BK","total_usd":89,"paid_today_usd":35,"financed_usd":54,"extra":1}'::jsonb
    )
  $$,
  'P0001',
  'La Orden Cashea contiene campos no admitidos',
  'Rechaza campos no admitidos en el payload de la Orden Cashea'
);

-- 8. Admin attaches past-day orders (closed day + unclosed day) with discrepancy
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT results_eq(
  $$
    SELECT sale_date, exchange_rate, sale_total_usd, total_usd, discrepancy_usd, has_pending_discrepancy
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000020',
      '53000000-0000-0000-0000-000000000101',
      '{"order_number":"153-PAST-CLOSED","invoice_number":"FAC-PC","total_usd":90,"paid_today_usd":36,"financed_usd":54}'::jsonb
    )
  $$,
  $$ VALUES (current_setting('test.today')::date - 1, 40.0000::numeric, 89.00::numeric, 90.00::numeric, 1.00::numeric, true) $$,
  'El Administrador con cashea.attach_past asocia a una venta de día anterior con discrepancia'
);

SELECT results_eq(
  $$
    SELECT to_jsonb(c) FROM public.cash_closes c
    WHERE business_id = '53000000-0000-0000-0000-000000000001'
      AND date = current_setting('test.today')::date - 1
  $$,
  $$ SELECT to_jsonb(c) FROM saved_past_close c $$,
  'Asociar una orden a una fecha ya cerrada no sobrescribe su cierre guardado'
);

SELECT lives_ok(
  $$
    SELECT *
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000021',
      '53000000-0000-0000-0000-000000000102',
      '{"order_number":"153-PAST-UNCLOSED","invoice_number":"FAC-PU","total_usd":90,"paid_today_usd":36,"financed_usd":54}'::jsonb
    )
  $$,
  'El Administrador asocia una orden con discrepancia a una fecha anterior sin cierre'
);

SELECT results_eq(
  $$
    SELECT total_usd, total_ves, cashea_receivable_usd, cashea_receivable_ves, net_usd, net_ves
    FROM public.get_unclosed_cash_close_days('53000000-0000-0000-0000-000000000001')
    WHERE date = current_setting('test.today')::date - 2
  $$,
  $$ VALUES (89.00::numeric, 3560.00::numeric, 54.00::numeric, 2160.00::numeric, 35.00::numeric, 1400.00::numeric) $$,
  'get_unclosed_cash_close_days conserva Total facturado $89 y descuenta Por cobrar $54 sin inflar el total'
);

SELECT results_eq(
  $$
    SELECT total_usd, total_ves, cashea_receivable_usd, cashea_receivable_ves, net_usd, net_ves
    FROM public.get_unclosed_cash_close_days('53000000-0000-0000-0000-000000000001')
    WHERE date = current_setting('test.today')::date - 2
  $$,
  $$
    SELECT total_usd, total_ves, cashea_receivable_usd, cashea_receivable_ves, net_usd, net_ves
    FROM public.get_cash_close_summary(
      '53000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date - 2
    )
  $$,
  'get_unclosed_cash_close_days coincide con get_cash_close_summary ante discrepancia en orden asociada'
);

-- 9. Voiding for registration_error clears pending discrepancy and allows re-attachment
SELECT public.void_cashea_order(
  '53000000-0000-0000-0000-000000000001',
  (SELECT id FROM attach_disc_receipt),
  'registration_error',
  'Reasociación de prueba'
);

SELECT is(
  (SELECT has_pending_discrepancy FROM api.cashea_orders WHERE id = (SELECT id FROM attach_disc_receipt)),
  false,
  'Una orden anulada por Error de registro deja de marcar discrepancia pendiente'
);

SELECT results_eq(
  $$
    SELECT sale_total_usd, total_usd, discrepancy_usd, has_pending_discrepancy
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000022',
      current_setting('test.sale_89')::uuid,
      '{"order_number":"153-DISC","invoice_number":"FAC-153-RE","total_usd":89,"paid_today_usd":35,"financed_usd":54}'::jsonb
    )
  $$,
  $$ VALUES (89.00::numeric, 89.00::numeric, 0.00::numeric, false) $$,
  'Tras anular por Error de registro se puede reasociar la venta incluso con el mismo número de orden'
);

-- 10. Attaching an order later to a replacement sale does NOT alter the return result or create a surcharge
SELECT set_config(
  'test.orig_cashea_sale',
  public.create_cashea_sale(
    '53000000-0000-0000-0000-000000000001',
    '[
      {"product_id":"53000000-0000-0000-0000-000000000012","quantity":1,"price_usd":60,"price_ves":2400},
      {"product_id":"53000000-0000-0000-0000-000000000013","quantity":1,"price_usd":40,"price_ves":1600}
    ]'::jsonb,
    40,
    '{"order_number":"153-ORIG-REPL","invoice_number":"FAC-OR","total_usd":100,"paid_today_usd":40,"financed_usd":60}'::jsonb
  )::text,
  true
);

SELECT set_config(
  'test.repl_result',
  public.process_cashea_return(
    '53000000-0000-0000-0000-000000000001',
    (
      SELECT id FROM public.cashea_orders
      WHERE business_id = '53000000-0000-0000-0000-000000000001'
        AND sale_id = current_setting('test.orig_cashea_sale')::uuid
    ),
    'replace_cash',
    '[
      {"product_id":"53000000-0000-0000-0000-000000000012","quantity":1},
      {"product_id":"53000000-0000-0000-0000-000000000013","quantity":1}
    ]'::jsonb,
    40,
    'Cambio con venta de reemplazo contado',
    '[{"product_id":"53000000-0000-0000-0000-000000000012","quantity":1,"price_usd":60,"price_ves":2400}]'::jsonb
  )::text,
  true
);

CREATE TEMP TABLE replacement_return_before ON COMMIT DROP AS
SELECT id, type, credit_usd, credit_ves, difference_usd, difference_ves, origin_sale_id, origin_cashea_order_id, replacement_sale_id
FROM public.returns
WHERE id = (current_setting('test.repl_result')::jsonb->>'return_id')::uuid;

SELECT results_eq(
  $$
    SELECT sale_total_usd, total_usd, discrepancy_usd, has_pending_discrepancy, attached_at IS NOT NULL
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000023',
      (current_setting('test.repl_result')::jsonb->>'replacement_sale_id')::uuid,
      '{"order_number":"153-REPL-LATE","invoice_number":"FAC-RL","total_usd":61,"paid_today_usd":25,"financed_usd":36}'::jsonb
    )
  $$,
  $$ VALUES (60.00::numeric, 61.00::numeric, 1.00::numeric, true, true) $$,
  'Asociar una Orden posterior a una Venta de reemplazo conserva ambos importes y marca attached_at'
);

SELECT results_eq(
  $$
    SELECT id, type, credit_usd, credit_ves, difference_usd, difference_ves, origin_sale_id, origin_cashea_order_id, replacement_sale_id
    FROM public.returns
    WHERE id = (current_setting('test.repl_result')::jsonb->>'return_id')::uuid
  $$,
  $$ SELECT * FROM replacement_return_before $$,
  'Una Orden asociada posteriormente a una Venta de reemplazo no modifica el resultado del Cambio'
);

SELECT results_eq(
  $$
    SELECT total_usd, surcharge_usd, surcharge_ves, has_cashea_discrepancy
    FROM api.sales
    WHERE sale_id = (current_setting('test.repl_result')::jsonb->>'replacement_sale_id')::uuid
  $$,
  $$ VALUES (60.00::numeric, 0.00::numeric(12,2), 0.00::numeric(12,2), true) $$,
  'La Venta de reemplazo no genera recargo al asociarse una Orden con diferencia'
);

-- 11. Deactivated actor is rejected even on idempotent replay
RESET ROLE;
UPDATE public.users
SET is_active = false
WHERE id = 'a0000000-0000-0000-0000-000000000002';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT throws_ok(
  $$
    SELECT *
    FROM api.attach_cashea_order(
      '53000000-0000-0000-0000-000000000001',
      '53000000-0000-4000-8000-000000000010',
      current_setting('test.sale_89')::uuid,
      '{"order_number":"153-DISC","invoice_number":"FAC-153-1","total_usd":90,"paid_today_usd":36,"financed_usd":54}'::jsonb
    )
  $$,
  'P0001',
  'Rol sin permisos operativos',
  'Un actor desactivado es rechazado incluso al reintentar una clave ya aceptada'
);

SELECT * FROM finish();

ROLLBACK;
