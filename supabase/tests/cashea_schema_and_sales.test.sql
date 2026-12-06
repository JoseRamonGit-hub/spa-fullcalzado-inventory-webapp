-- ============================================================================
-- TEST SUITE: cashea_schema_and_sales
-- Esquema, privilegios, restricciones y creación atómica de Ventas Cashea.
-- Desacoplada de los negocios de seed.sql mediante negocios sintéticos propios.
-- ============================================================================

BEGIN;

SELECT plan(50);

SELECT set_config('app.suppress_log_entry', 'true', true);

INSERT INTO public.businesses (id, name, slug)
VALUES
  ('39000000-0000-0000-0000-0000000000a1', 'Cashea Schema A', 'cashea-schema-a'),
  ('39000000-0000-0000-0000-0000000000a2', 'Cashea Schema B', 'cashea-schema-b');

INSERT INTO public.user_business_access (user_id, business_id)
VALUES
  ('a0000000-0000-0000-0000-000000000002', '39000000-0000-0000-0000-0000000000a1'),
  ('a0000000-0000-0000-0000-000000000003', '39000000-0000-0000-0000-0000000000a1'),
  ('a0000000-0000-0000-0000-000000000003', '39000000-0000-0000-0000-0000000000a2'),
  ('a0000000-0000-0000-0000-000000000004', '39000000-0000-0000-0000-0000000000a2');

INSERT INTO public.app_settings (business_id)
VALUES ('39000000-0000-0000-0000-0000000000a1');

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES
  ('39000000-0000-0000-0000-000000000001', '39000000-0000-0000-0000-0000000000a1', 'CASHEA-01', 'Producto Venta Cashea 1', 10, 50, true),
  ('39000000-0000-0000-0000-000000000002', '39000000-0000-0000-0000-0000000000a1', 'CASHEA-02', 'Producto Venta Cashea 2', 10, 30, true),
  ('39000000-0000-0000-0000-000000000003', '39000000-0000-0000-0000-0000000000a2', 'CASHEA-03', 'Producto Venta Cashea B', 5, 50, true),
  ('39000000-0000-0000-0000-000000000004', '39000000-0000-0000-0000-0000000000a1', 'CASHEA-04', 'Producto sin existencia suficiente', 1, 50, true);

SELECT set_config('app.suppress_log_entry', 'false', true);

-- ─── Esquema y privilegios (7) ──────────────────────────────────────────────

SELECT results_eq(
  $$
    SELECT cashea_service_fee_pct, cashea_advance_fee_pct, cashea_iva_pct, cashea_islr_pct
    FROM public.app_settings
    WHERE business_id = '39000000-0000-0000-0000-0000000000a1'
  $$,
  $$ VALUES (4.00::numeric(5,2), 4.00::numeric(5,2), 16.00::numeric(5,2), 2.00::numeric(5,2)) $$,
  'app_settings arranca con las tasas canónicas de Cashea (4%, 4%, 16%, 2%)'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.create_cashea_sale(uuid,jsonb,numeric,jsonb)', 'EXECUTE'),
  'anon no puede ejecutar create_cashea_sale'
);

SELECT ok(
  NOT has_function_privilege('authenticated', 'private.insert_cashea_order(uuid,uuid,jsonb)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'private.validate_cashea_order_values(text,text,numeric,numeric,numeric,numeric,numeric)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'private.cashea_deduction_breakdown(numeric,numeric,numeric,numeric,numeric,numeric,numeric)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'private.cashea_pending_rate_groups(uuid,date,date,uuid[])', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'private.get_cashea_rates(uuid)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'private.remember_cashea_order_deposit()', 'EXECUTE'),
  'Los helpers internos de Cashea no son ejecutables por authenticated'
);

SELECT ok(
  NOT has_table_privilege('anon', 'public.cashea_orders', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.cashea_deposits', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.cashea_order_adjustments', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.cashea_order_deposit_reversals', 'SELECT'),
  'anon no puede leer ninguna tabla del módulo Cashea'
);

SELECT ok(
  NOT has_table_privilege('authenticated', 'public.cashea_orders', 'INSERT')
    AND NOT has_table_privilege('authenticated', 'public.cashea_orders', 'UPDATE')
    AND NOT has_table_privilege('authenticated', 'public.cashea_orders', 'DELETE')
    AND NOT has_table_privilege('authenticated', 'public.cashea_deposits', 'INSERT')
    AND NOT has_table_privilege('authenticated', 'public.cashea_order_adjustments', 'INSERT')
    AND NOT has_table_privilege('authenticated', 'public.cashea_order_deposit_reversals', 'INSERT')
    AND NOT has_table_privilege('authenticated', 'public.cashea_order_deposit_reversals', 'UPDATE')
    AND NOT has_table_privilege('authenticated', 'public.cashea_order_deposit_reversals', 'DELETE'),
  'authenticated solo escribe en las tablas Cashea mediante RPC'
);

SELECT ok(
  NOT has_column_privilege('authenticated', 'public.app_settings', 'cashea_service_fee_pct', 'UPDATE')
    AND NOT has_column_privilege('authenticated', 'public.app_settings', 'cashea_advance_fee_pct', 'UPDATE')
    AND NOT has_column_privilege('authenticated', 'public.app_settings', 'cashea_iva_pct', 'UPDATE')
    AND NOT has_column_privilege('authenticated', 'public.app_settings', 'cashea_islr_pct', 'UPDATE'),
  'authenticated no puede actualizar directamente las tasas ni impuestos de Cashea en app_settings'
);

SELECT results_eq(
  $$ SELECT * FROM private.cashea_deduction_breakdown(89, 53.40, 4, 4, 16, 2, 4) $$,
  $$ VALUES (3.56::numeric, 0.57::numeric, 0.07::numeric, 2.14::numeric, 51.20::numeric) $$,
  'cashea_deduction_breakdown calcula servicios, IVA, ISLR, adelanto y neto esperado con cupón inicial'
);

-- ─── Empleado registra una Venta Cashea (4) ─────────────────────────────────

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT set_config(
  'test.cashea_sale_id',
  public.create_cashea_sale(
    '39000000-0000-0000-0000-0000000000a1',
    '[{"product_id":"39000000-0000-0000-0000-000000000001","quantity":2,"price_usd":50,"price_ves":4500}]'::jsonb,
    90,
    '{"order_number":" 7001 ","invoice_number":" 551-0001 ","coupon_usd":10,"initial_coupon_usd":4,"total_usd":100,"paid_today_usd":36,"financed_usd":60}'::jsonb
  )::text,
  true
);

SELECT results_eq(
  $$ SELECT coupon_usd, initial_coupon_usd FROM public.cashea_orders WHERE sale_id = current_setting('test.cashea_sale_id')::uuid $$,
  $$ VALUES (10.00::numeric(12,2), 4.00::numeric(12,2)) $$,
  'La venta conserva el cupón total y el cupón en cuota inicial'
);

SELECT is(
  (
    SELECT o.created_at = s.created_at AND o.attached_at IS NULL
    FROM public.cashea_orders o
    JOIN public.sales s ON s.business_id = o.business_id AND s.id = o.sale_id
    WHERE o.business_id = '39000000-0000-0000-0000-0000000000a1'
      AND o.sale_id = current_setting('test.cashea_sale_id')::uuid
  ),
  true,
  'Una Venta Cashea creada en el momento comparte el created_at de la venta y deja attached_at en null'
);

SELECT results_eq(
  $$
    SELECT
      sale_id::text, sale_date, exchange_rate, order_number, invoice_number,
      total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct,
      iva_pct, islr_pct, expected_net_usd, status, created_by::text
    FROM public.cashea_orders
    WHERE business_id = '39000000-0000-0000-0000-0000000000a1'
      AND order_number = '7001'
  $$,
  $$
    VALUES (
      current_setting('test.cashea_sale_id'),
      (now() AT TIME ZONE 'America/Caracas')::date,
      90.0000::numeric(12,4),
      '7001'::text,
      '551-0001'::text,
      100.00::numeric(12,2),
      36.00::numeric(12,2),
      60.00::numeric(12,2),
      4.00::numeric(5,2),
      4.00::numeric(5,2),
      16.00::numeric(5,2),
      2.00::numeric(5,2),
      57.04::numeric(12,2),
      'pending'::public.cashea_order_status,
      'a0000000-0000-0000-0000-000000000002'::text
    )
  $$,
  'El empleado crea la Orden Cashea y la lee: textos recortados, tasas copiadas y Neto esperado calculado'
);

SELECT results_eq(
  $$
    SELECT
      (SELECT stock FROM public.products WHERE id = '39000000-0000-0000-0000-000000000001'),
      (SELECT count(*)::integer FROM public.transactions WHERE sale_id = current_setting('test.cashea_sale_id')::uuid)
  $$,
  $$ VALUES (8, 1) $$,
  'La Venta Cashea descuenta el inventario y registra sus Renglones'
);

-- ─── Unicidad del número de orden (3) ───────────────────────────────────────

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7001","invoice_number":"551-0002","total_usd":30,"paid_today_usd":10,"financed_usd":20}'::jsonb
    )
  $$,
  'P0001',
  'Ya existe una Orden Cashea con ese número en este negocio',
  'Un número de orden repetido entre órdenes no anuladas del negocio se rechaza con mensaje propio'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000003', true);

SELECT lives_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a2',
      '[{"product_id":"39000000-0000-0000-0000-000000000003","quantity":1,"price_usd":50,"price_ves":4500}]'::jsonb,
      90,
      '{"order_number":"7001","invoice_number":"551-0001","total_usd":50,"paid_today_usd":25,"financed_usd":25}'::jsonb
    )
  $$,
  'El mismo número de orden se permite en otro negocio (sin fila previa en app_settings)'
);

RESET ROLE;

UPDATE public.cashea_orders
SET status = 'voided',
    voided_at = now(),
    voided_by = 'a0000000-0000-0000-0000-000000000001',
    void_reason = 'registration_error',
    void_note = 'Prueba de reutilización'
WHERE business_id = '39000000-0000-0000-0000-0000000000a1'
  AND order_number = '7001';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT lives_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7001","invoice_number":"551-0003","total_usd":30,"paid_today_usd":10,"financed_usd":20}'::jsonb
    )
  $$,
  'El número de una orden anulada puede volver a usarse'
);

-- ─── Reglas de validación de create_cashea_sale (19) ────────────────────────

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7100","invoice_number":"551-0100","total_usd":30,"paid_today_usd":10,"financed_usd":19.98}'::jsonb
    )
  $$,
  'P0001',
  'Inicial más Monto financiado debe coincidir con el total de la Orden Cashea',
  'Se rechaza una suma que difiere del total en más de $0.01'
);

SELECT lives_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7101","invoice_number":"551-0101","total_usd":30,"paid_today_usd":10,"financed_usd":19.99}'::jsonb
    )
  $$,
  'Se acepta una suma dentro de la tolerancia de $0.01'
);

SELECT set_config(
  'test.cashea_a_sales_baseline',
  (SELECT count(*)::text FROM public.sales WHERE business_id = '39000000-0000-0000-0000-0000000000a1'),
  true
);
SELECT set_config(
  'test.cashea_a_orders_baseline',
  (SELECT count(*)::text FROM public.cashea_orders WHERE business_id = '39000000-0000-0000-0000-0000000000a1'),
  true
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7102","invoice_number":"551-0102","total_usd":40,"paid_today_usd":5,"financed_usd":35}'::jsonb
    )
  $$,
  'P0001',
  'El Monto financiado no puede superar el total de la Venta',
  'Se rechaza un Monto financiado mayor que el total de la Venta'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7102B","invoice_number":"551-0102B","coupon_usd":10,"initial_coupon_usd":4,"total_usd":40,"paid_today_usd":8,"financed_usd":28}'::jsonb
    )
  $$,
  'P0001',
  'El Monto financiado más el cupón inicial no puede superar el total de la Venta',
  'Se rechaza financed_usd + initial_coupon_usd mayor que el total de la Venta'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7103","invoice_number":"551-0103","total_usd":30,"paid_today_usd":10.001,"financed_usd":19.999}'::jsonb
    )
  $$,
  'P0001',
  'Los montos de la Orden Cashea admiten como máximo dos decimales',
  'Se rechazan montos con más de dos decimales'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7104","invoice_number":"551-0104","total_usd":0,"paid_today_usd":0,"financed_usd":0}'::jsonb
    )
  $$,
  'P0001',
  'El total de la Orden Cashea debe ser mayor a 0',
  'Se rechaza un total igual a cero'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7105","invoice_number":"551-0105","total_usd":30,"paid_today_usd":30,"financed_usd":0}'::jsonb
    )
  $$,
  'P0001',
  'El Monto financiado debe ser mayor a 0',
  'Se rechaza un Monto financiado igual a cero'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7106","invoice_number":"551-0106","total_usd":30,"paid_today_usd":-5,"financed_usd":35}'::jsonb
    )
  $$,
  'P0001',
  'La Inicial no puede ser negativa',
  'Se rechaza una Inicial negativa'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7106B","invoice_number":"551-0106B","coupon_usd":35,"total_usd":30,"paid_today_usd":10,"financed_usd":20}'::jsonb
    )
  $$,
  'P0001',
  'El cupón de la Orden Cashea debe estar entre 0 y el total de la orden',
  'Se rechaza un cupón mayor al total de la orden'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7106C","invoice_number":"551-0106C","coupon_usd":5,"initial_coupon_usd":-1,"total_usd":30,"paid_today_usd":10,"financed_usd":20}'::jsonb
    )
  $$,
  'P0001',
  'El cupón en cuota inicial no puede ser negativo',
  'Se rechaza un cupón inicial negativo'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7106D","invoice_number":"551-0106D","coupon_usd":5,"initial_coupon_usd":6,"total_usd":30,"paid_today_usd":10,"financed_usd":14}'::jsonb
    )
  $$,
  'P0001',
  'El cupón en cuota inicial no puede superar el cupón de la orden',
  'Se rechaza un cupón inicial mayor que el cupón total'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7106E","invoice_number":"551-0106E","coupon_usd":10,"initial_coupon_usd":4,"total_usd":30,"paid_today_usd":10,"financed_usd":10}'::jsonb
    )
  $$,
  'P0001',
  'Inicial más Cupón inicial más Monto financiado debe coincidir con el total de la Orden Cashea',
  'Se rechaza una suma que no cuadra mencionando el Cupón inicial cuando es mayor a cero'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '[]'::jsonb
    )
  $$,
  'P0001',
  'Los datos de la Orden Cashea son requeridos',
  'Se rechaza un p_cashea que no es un objeto'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      NULL
    )
  $$,
  'P0001',
  'Los datos de la Orden Cashea son requeridos',
  'Se rechaza un p_cashea nulo'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7107","invoice_number":"551-0107","total_usd":"30","paid_today_usd":10,"financed_usd":20}'::jsonb
    )
  $$,
  'P0001',
  'La Orden Cashea debe incluir número de orden, número de factura y montos válidos',
  'Se rechaza un monto enviado como texto'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7108","total_usd":30,"paid_today_usd":10,"financed_usd":20}'::jsonb
    )
  $$,
  'P0001',
  'La Orden Cashea debe incluir número de orden, número de factura y montos válidos',
  'Se rechaza una Orden Cashea sin número de factura'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"   ","invoice_number":"551-0109","total_usd":30,"paid_today_usd":10,"financed_usd":20}'::jsonb
    )
  $$,
  'P0001',
  'El número de orden Cashea es requerido y admite como máximo 40 caracteres',
  'Se rechaza un número de orden en blanco'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      jsonb_build_object(
        'order_number', '7110',
        'invoice_number', repeat('9', 41),
        'total_usd', 30,
        'paid_today_usd', 10,
        'financed_usd', 20
      )
    )
  $$,
  'P0001',
  'El número de factura es requerido y admite como máximo 40 caracteres',
  'Se rechaza un número de factura de más de 40 caracteres'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7114","invoice_number":"551-0114","total_usd":10000000000,"paid_today_usd":9999999990,"financed_usd":10}'::jsonb
    )
  $$,
  'P0001',
  'Los montos de la Orden Cashea exceden el máximo permitido',
  'Se rechaza un monto que no cabe en numeric(12,2)'
);

-- ─── Atomicidad y aislamiento entre negocios (6) ────────────────────────────

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000004","quantity":2,"price_usd":50,"price_ves":4500}]'::jsonb,
      90,
      '{"order_number":"7111","invoice_number":"551-0111","total_usd":100,"paid_today_usd":50,"financed_usd":50}'::jsonb
    )
  $$,
  'P0001',
  'Existencia insuficiente para el producto CASHEA-04',
  'Una Venta Cashea sin existencia suficiente se rechaza'
);

SELECT results_eq(
  $$
    SELECT
      (SELECT count(*)::integer FROM public.sales WHERE business_id = '39000000-0000-0000-0000-0000000000a1'),
      (SELECT count(*)::integer FROM public.cashea_orders WHERE business_id = '39000000-0000-0000-0000-0000000000a1'),
      (SELECT stock FROM public.products WHERE id = '39000000-0000-0000-0000-000000000002'),
      (SELECT stock FROM public.products WHERE id = '39000000-0000-0000-0000-000000000004')
  $$,
  $$
    VALUES (
      current_setting('test.cashea_a_sales_baseline')::integer,
      current_setting('test.cashea_a_orders_baseline')::integer,
      8,
      1
    )
  $$,
  'Si algo falla no queda Venta, Orden Cashea ni existencia descontada'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000004', true);

SELECT is(
  (SELECT count(*)::integer FROM public.cashea_orders WHERE business_id = '39000000-0000-0000-0000-0000000000a1'),
  0,
  'Un usuario del negocio B no ve las Órdenes Cashea del negocio A'
);

SELECT is(
  (SELECT count(*)::integer FROM public.cashea_orders WHERE business_id = '39000000-0000-0000-0000-0000000000a2' AND order_number = '7001'),
  1,
  'Un usuario del negocio B ve las Órdenes Cashea de su negocio'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a1',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7112","invoice_number":"551-0112","total_usd":30,"paid_today_usd":10,"financed_usd":20}'::jsonb
    )
  $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'Un usuario del negocio B no puede registrar Ventas Cashea en el negocio A'
);

SELECT throws_ok(
  $$
    SELECT public.create_cashea_sale(
      '39000000-0000-0000-0000-0000000000a2',
      '[{"product_id":"39000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
      90,
      '{"order_number":"7113","invoice_number":"551-0113","total_usd":30,"paid_today_usd":10,"financed_usd":20}'::jsonb
    )
  $$,
  'P0001',
  'Producto inexistente o perteneciente a otro negocio',
  'Una Venta Cashea no puede usar Productos de otro negocio'
);

-- ─── Restricciones de tablas (11) ───────────────────────────────────────────

RESET ROLE;

CREATE TEMP TABLE cashea_constraint_base ON COMMIT DROP AS
SELECT business_id, sale_id, sale_date, exchange_rate, service_fee_pct, advance_fee_pct, created_by
FROM public.cashea_orders
WHERE business_id = '39000000-0000-0000-0000-0000000000a1'
  AND sale_id = current_setting('test.cashea_sale_id')::uuid;

SELECT throws_ok(
  $$
    INSERT INTO public.cashea_orders (
      business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
      total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, expected_net_usd, created_by
    )
    SELECT business_id, sale_id, sale_date, exchange_rate, 'CHK-1', 'F-1',
      100, 40, 59.98, service_fee_pct, advance_fee_pct, 50, created_by
    FROM cashea_constraint_base
  $$,
  '23514', NULL,
  'El check de suma rechaza Inicial + Monto financiado distinto del total'
);

SELECT throws_ok(
  $$
    INSERT INTO public.cashea_orders (
      business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
      total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, expected_net_usd, created_by
    )
    SELECT business_id, sale_id, sale_date, exchange_rate, 'CHK-2', 'F-2',
      0, 0, 0, service_fee_pct, advance_fee_pct, 0, created_by
    FROM cashea_constraint_base
  $$,
  '23514', NULL,
  'El check de signos rechaza total y Monto financiado en cero'
);

SELECT throws_ok(
  $$
    INSERT INTO public.cashea_orders (
      business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
      total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, expected_net_usd, created_by
    )
    SELECT business_id, sale_id, sale_date, exchange_rate, 'CHK-3', 'F-3',
      100, -10, 110, service_fee_pct, advance_fee_pct, 100, created_by
    FROM cashea_constraint_base
  $$,
  '23514', NULL,
  'El check de signos rechaza una Inicial negativa'
);

SELECT throws_ok(
  $$
    INSERT INTO public.cashea_orders (
      business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
      total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, expected_net_usd, created_by, status
    )
    SELECT business_id, sale_id, sale_date, exchange_rate, 'CHK-4', 'F-4',
      100, 40, 60, service_fee_pct, advance_fee_pct, 53.04, created_by, 'collected'
    FROM cashea_constraint_base
  $$,
  '23514', NULL,
  'La coherencia de estado exige depósito y fecha de cobro en una orden Cobrada'
);

SELECT throws_ok(
  $$
    INSERT INTO public.cashea_orders (
      business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
      total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, expected_net_usd, created_by, status, voided_at
    )
    SELECT business_id, sale_id, sale_date, exchange_rate, 'CHK-5', 'F-5',
      100, 40, 60, service_fee_pct, advance_fee_pct, 53.04, created_by, 'pending', now()
    FROM cashea_constraint_base
  $$,
  '23514', NULL,
  'La coherencia de estado exige una orden Pendiente sin datos de anulación'
);

SELECT throws_ok(
  $$
    INSERT INTO public.cashea_orders (
      business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
      total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, expected_net_usd, created_by,
      status, voided_at, voided_by, void_reason
    )
    SELECT business_id, sale_id, sale_date, exchange_rate, 'CHK-6', 'F-6',
      100, 40, 60, service_fee_pct, advance_fee_pct, 53.04, created_by,
      'voided', now(), created_by, 'customer_return'
    FROM cashea_constraint_base
  $$,
  '23514', NULL,
  'La coherencia de estado exige la nota en una orden Anulada'
);

SELECT throws_ok(
  $$
    INSERT INTO public.cashea_orders (
      business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
      total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, iva_pct, islr_pct, expected_net_usd, created_by
    )
    SELECT business_id, sale_id, sale_date, exchange_rate, 'CHK-TAX-1', 'F-T1',
      100, 40, 60, service_fee_pct, advance_fee_pct, NULL, NULL, 53.60, created_by
    FROM cashea_constraint_base
  $$,
  '23514', NULL,
  'cashea_orders_tax_rates_check rechaza una orden Pendiente con iva_pct/islr_pct nulos'
);

SELECT throws_ok(
  $$
    INSERT INTO public.cashea_orders (
      business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
      total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, iva_pct, islr_pct, expected_net_usd, created_by,
      status, voided_at, voided_by, void_reason, void_note
    )
    SELECT business_id, sale_id, sale_date, exchange_rate, 'CHK-TAX-2', 'F-T2',
      100, 40, 60, service_fee_pct, advance_fee_pct, NULL, 2, 53.60, created_by,
      'voided', now(), created_by, 'registration_error', 'Prueba'
    FROM cashea_constraint_base
  $$,
  '23514', NULL,
  'cashea_orders_tax_rates_check rechaza tasas fiscales parcialmente nulas'
);

SELECT throws_ok(
  $$
    INSERT INTO public.cashea_orders (
      business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
      total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, expected_net_usd, created_by
    )
    SELECT '39000000-0000-0000-0000-0000000000a2', sale_id, sale_date, exchange_rate, 'CHK-7', 'F-7',
      100, 40, 60, service_fee_pct, advance_fee_pct, 53.04, created_by
    FROM cashea_constraint_base
  $$,
  '23503', NULL,
  'Una Orden Cashea no puede apuntar a una Venta de otro negocio'
);

SELECT throws_ok(
  $$
    INSERT INTO public.cashea_orders (
      business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
      total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, expected_net_usd, created_by
    )
    SELECT business_id, sale_id, sale_date, exchange_rate, 'CHK-8', 'F-8',
      100, 40, 60, service_fee_pct, advance_fee_pct, 53.04, created_by
    FROM public.cashea_orders
    WHERE business_id = '39000000-0000-0000-0000-0000000000a1'
      AND order_number = '7101'
  $$,
  '23505', NULL,
  'Una Venta admite como máximo una Orden Cashea no anulada'
);

SELECT throws_ok(
  $$
    INSERT INTO public.cashea_deposits (business_id, deposit_date, received_ves, expected_net_usd, reference, created_by)
    VALUES (
      '39000000-0000-0000-0000-0000000000a1',
      (now() AT TIME ZONE 'America/Caracas')::date,
      1000, 20, '  REF-PADDED  ', 'a0000000-0000-0000-0000-000000000001'
    )
  $$,
  '23514', NULL,
  'cashea_deposits_reference_check rechaza referencias en blanco o con espacios sin recortar'
);

SELECT * FROM finish();

ROLLBACK;
