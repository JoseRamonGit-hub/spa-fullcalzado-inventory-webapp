BEGIN;

SELECT plan(31);

SELECT set_config('test.today', ((now() AT TIME ZONE 'America/Caracas')::date)::text, true);
SELECT set_config('app.suppress_log_entry', 'true', true);

-- Negocios aislados para probar cada escenario sin interferencia en get_cash_close_summary.
INSERT INTO public.businesses (id, name, slug, is_active)
VALUES
  ('3d000000-0000-0000-0000-000000000001', 'Cashea Dev Mismo Día', 'cashea-dev-mismo-dia', true),
  ('3d000000-0000-0000-0000-000000000002', 'Cashea Dev Día Posterior', 'cashea-dev-dia-posterior', true),
  ('3d000000-0000-0000-0000-000000000003', 'Cashea Dev 3 Unidades', 'cashea-dev-3-unidades', true),
  ('3d000000-0000-0000-0000-000000000004', 'Cashea Dev Encadenada', 'cashea-dev-encadenada', true),
  ('3d000000-0000-0000-0000-000000000005', 'Cashea Dev Restricciones', 'cashea-dev-restricciones', true),
  ('3d000000-0000-0000-0000-000000000006', 'Cashea Dev Inactivo', 'cashea-dev-inactivo', false);

INSERT INTO public.user_business_access (user_id, business_id)
VALUES
  ('a0000000-0000-0000-0000-000000000002', '3d000000-0000-0000-0000-000000000005');

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES
  ('3d000000-0000-0000-0000-000000000011', '3d000000-0000-0000-0000-000000000001', 'CR-SD-01', 'Zapato Mismo Día', 10, 100, true),
  ('3d000000-0000-0000-0000-000000000021', '3d000000-0000-0000-0000-000000000002', 'CR-ND-01', 'Zapato Día Posterior', 10, 89, true),
  ('3d000000-0000-0000-0000-000000000031', '3d000000-0000-0000-0000-000000000003', 'CR-3U-01', 'Zapato 3 Unidades', 10, 30, true),
  ('3d000000-0000-0000-0000-000000000041', '3d000000-0000-0000-0000-000000000004', 'CR-CH-01', 'Zapato Original', 10, 50, true),
  ('3d000000-0000-0000-0000-000000000042', '3d000000-0000-0000-0000-000000000004', 'CR-CH-02', 'Zapato Cambio Previo', 5, 40, false),
  ('3d000000-0000-0000-0000-000000000051', '3d000000-0000-0000-0000-000000000005', 'CR-RS-01', 'Zapato Restricciones', 10, 60, true),
  ('3d000000-0000-0000-0000-000000000061', '3d000000-0000-0000-0000-000000000006', 'CR-IN-01', 'Zapato Inactivo', 10, 60, true);

-- Ventas históricas y de soporte
INSERT INTO public.sales (id, business_id, user_id, date)
VALUES
  ('3d000000-0000-0000-0000-000000000201', '3d000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 3),
  ('3d000000-0000-0000-0000-000000000301', '3d000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2),
  ('3d000000-0000-0000-0000-000000000401', '3d000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2),
  ('3d000000-0000-0000-0000-000000000501', '3d000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2),
  ('3d000000-0000-0000-0000-000000000502', '3d000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2),
  ('3d000000-0000-0000-0000-000000000503', '3d000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2),
  ('3d000000-0000-0000-0000-000000000601', '3d000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 1);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, exchange_rate, user_id, date)
VALUES
  -- Negocio 2: venta de $89 hace 3 días a tasa 80
  ('3d000000-0000-0000-0000-000000000002', '3d000000-0000-0000-0000-000000000201', '3d000000-0000-0000-0000-000000000021', 1, 89, 7120, 80, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 3),
  -- Negocio 3: venta de 3 unidades a $30 ($90) mientras la Orden Cashea tiene total $89
  ('3d000000-0000-0000-0000-000000000003', '3d000000-0000-0000-0000-000000000301', '3d000000-0000-0000-0000-000000000031', 3, 30, 2400, 80, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2),
  -- Negocio 4: venta de 2 unidades a $50 ($100) hace 2 días
  ('3d000000-0000-0000-0000-000000000004', '3d000000-0000-0000-0000-000000000401', '3d000000-0000-0000-0000-000000000041', 2, 50, 4000, 80, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2),
  -- Negocio 5: ventas para pruebas de restricciones, permisos y atomicidad
  ('3d000000-0000-0000-0000-000000000005', '3d000000-0000-0000-0000-000000000501', '3d000000-0000-0000-0000-000000000051', 1, 60, 4800, 80, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2),
  ('3d000000-0000-0000-0000-000000000005', '3d000000-0000-0000-0000-000000000502', '3d000000-0000-0000-0000-000000000051', 1, 60, 4800, 80, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2),
  ('3d000000-0000-0000-0000-000000000005', '3d000000-0000-0000-0000-000000000503', '3d000000-0000-0000-0000-000000000051', 1, 60, 4800, 80, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2),
  -- Negocio 6 (inactivo)
  ('3d000000-0000-0000-0000-000000000006', '3d000000-0000-0000-0000-000000000601', '3d000000-0000-0000-0000-000000000061', 1, 60, 4800, 80, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 1);

-- Depósito para la orden Cobrada del negocio 5
INSERT INTO public.cashea_deposits (id, business_id, deposit_date, received_ves, expected_net_usd, created_by)
VALUES ('3d000000-0000-0000-0000-000000000599', '3d000000-0000-0000-0000-000000000005', current_setting('test.today')::date - 1, 2500, 30, 'a0000000-0000-0000-0000-000000000001');

INSERT INTO public.cashea_orders (
  id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
  total_usd, paid_today_usd, financed_usd, coupon_usd, initial_coupon_usd,
  service_fee_pct, advance_fee_pct, iva_pct, islr_pct, expected_net_usd,
  status, deposit_id, collected_at, voided_at, voided_by, void_reason, void_note, created_by
)
VALUES
  -- Negocio 2: pendiente con Cupón de cuota inicial ($4), tasa 80
  (
    '3d000000-0000-0000-0000-000000000211', '3d000000-0000-0000-0000-000000000002', '3d000000-0000-0000-0000-000000000201',
    current_setting('test.today')::date - 3, 80, 'CR-ORD-ND', 'F-ND-1',
    89, 31.60, 53.40, 10, 4, 4, 4, 16, 2, private.cashea_expected_net(89, 53.40, 4, 4, 16, 2, 4),
    'pending', NULL, NULL, NULL, NULL, NULL, NULL, 'a0000000-0000-0000-0000-000000000001'
  ),
  -- Negocio 3: orden de $89 sobre venta de 3 × $30 = $90 (Inicial $35.60, Financiado $53.40)
  (
    '3d000000-0000-0000-0000-000000000311', '3d000000-0000-0000-0000-000000000003', '3d000000-0000-0000-0000-000000000301',
    current_setting('test.today')::date - 2, 80, 'CR-ORD-3U', 'F-3U-1',
    89, 35.60, 53.40, 0, 0, 4, 4, 16, 2, private.cashea_expected_net(89, 53.40, 4, 4, 16, 2, 0),
    'pending', NULL, NULL, NULL, NULL, NULL, NULL, 'a0000000-0000-0000-0000-000000000001'
  ),
  -- Negocio 4: orden de $100 (Inicial $40, Financiado $60) para devolución encadenada
  (
    '3d000000-0000-0000-0000-000000000411', '3d000000-0000-0000-0000-000000000004', '3d000000-0000-0000-0000-000000000401',
    current_setting('test.today')::date - 2, 80, 'CR-ORD-CH', 'F-CH-1',
    100, 40, 60, 0, 0, 4, 4, 16, 2, private.cashea_expected_net(100, 60, 4, 4, 16, 2, 0),
    'pending', NULL, NULL, NULL, NULL, NULL, NULL, 'a0000000-0000-0000-0000-000000000001'
  ),
  -- Negocio 5: orden pendiente, orden cobrada y orden anulada
  (
    '3d000000-0000-0000-0000-000000000511', '3d000000-0000-0000-0000-000000000005', '3d000000-0000-0000-0000-000000000501',
    current_setting('test.today')::date - 2, 80, 'CR-ORD-PEND', 'F-RS-1',
    60, 24, 36, 0, 0, 4, 4, 16, 2, private.cashea_expected_net(60, 36, 4, 4, 16, 2, 0),
    'pending', NULL, NULL, NULL, NULL, NULL, NULL, 'a0000000-0000-0000-0000-000000000001'
  ),
  (
    '3d000000-0000-0000-0000-000000000512', '3d000000-0000-0000-0000-000000000005', '3d000000-0000-0000-0000-000000000502',
    current_setting('test.today')::date - 2, 80, 'CR-ORD-COL', 'F-RS-2',
    60, 24, 36, 0, 0, 4, 4, 16, 2, private.cashea_expected_net(60, 36, 4, 4, 16, 2, 0),
    'collected', '3d000000-0000-0000-0000-000000000599', now(), NULL, NULL, NULL, NULL, 'a0000000-0000-0000-0000-000000000001'
  ),
  (
    '3d000000-0000-0000-0000-000000000513', '3d000000-0000-0000-0000-000000000005', '3d000000-0000-0000-0000-000000000503',
    current_setting('test.today')::date - 2, 80, 'CR-ORD-VOID', 'F-RS-3',
    60, 24, 36, 0, 0, 4, 4, 16, 2, private.cashea_expected_net(60, 36, 4, 4, 16, 2, 0),
    'voided', NULL, NULL, now(), 'a0000000-0000-0000-0000-000000000001', 'registration_error', 'Anulada previamente', 'a0000000-0000-0000-0000-000000000001'
  ),
  -- Negocio 6 (inactivo)
  (
    '3d000000-0000-0000-0000-000000000611', '3d000000-0000-0000-0000-000000000006', '3d000000-0000-0000-0000-000000000601',
    current_setting('test.today')::date - 1, 80, 'CR-ORD-INACT', 'F-IN-1',
    60, 24, 36, 0, 0, 4, 4, 16, 2, private.cashea_expected_net(60, 36, 4, 4, 16, 2, 0),
    'pending', NULL, NULL, NULL, NULL, NULL, NULL, 'a0000000-0000-0000-0000-000000000001'
  );

-- Devolución previa ligada a la venta del negocio 4 (para escenario encadenado)
INSERT INTO public.returns (
  business_id, type, credit_usd, credit_ves, difference_usd, difference_ves,
  exchange_rate, user_id, date, notes, origin_sale_id
)
VALUES (
  '3d000000-0000-0000-0000-000000000004', 'exchange', 50, 4000, -10, -800,
  80, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 1,
  'Cambio previo con orden Cashea vigente', '3d000000-0000-0000-0000-000000000401'
);

-- Cambio de precio posterior en catálogo para verificar inmunidad al precio histórico en negocio 4
UPDATE public.products
SET price_usd = 75
WHERE id = '3d000000-0000-0000-0000-000000000041';

SELECT set_config('app.suppress_log_entry', 'false', true);

-- 1. Restricciones de integridad, llaves foráneas compuestas e índices parciales en public.returns
SELECT has_index('public', 'returns', 'returns_business_origin_sale_idx', 'Existe índice parcial returns_business_origin_sale_idx');
SELECT has_index('public', 'returns', 'returns_business_origin_cashea_order_idx', 'Existe índice parcial returns_business_origin_cashea_order_idx');
SELECT has_index('public', 'returns', 'returns_business_replacement_sale_idx', 'Existe índice parcial returns_business_replacement_sale_idx');

SELECT throws_ok(
  $$
    INSERT INTO public.returns (
      business_id, type, credit_usd, credit_ves, difference_usd, difference_ves,
      exchange_rate, user_id, origin_cashea_order_id
    ) VALUES (
      '3d000000-0000-0000-0000-000000000005', 'refund', 60, 4800, -60, -4800,
      80, 'a0000000-0000-0000-0000-000000000001', '3d000000-0000-0000-0000-000000000511'
    )
  $$,
  '23514',
  NULL,
  'origin_cashea_order_id exige origin_sale_id NOT NULL'
);

SELECT throws_ok(
  $$
    INSERT INTO public.returns (
      business_id, type, credit_usd, credit_ves, difference_usd, difference_ves,
      exchange_rate, user_id, origin_sale_id, replacement_sale_id
    ) VALUES (
      '3d000000-0000-0000-0000-000000000005', 'refund', 60, 4800, -60, -4800,
      80, 'a0000000-0000-0000-0000-000000000001',
      '3d000000-0000-0000-0000-000000000501', '3d000000-0000-0000-0000-000000000502'
    )
  $$,
  '23514',
  NULL,
  'replacement_sale_id exige origin_cashea_order_id NOT NULL'
);

SELECT throws_ok(
  $$
    INSERT INTO public.returns (
      business_id, type, credit_usd, credit_ves, difference_usd, difference_ves,
      exchange_rate, user_id, origin_sale_id, origin_cashea_order_id, replacement_sale_id
    ) VALUES (
      '3d000000-0000-0000-0000-000000000005', 'refund', 60, 4800, -60, -4800,
      80, 'a0000000-0000-0000-0000-000000000001',
      '3d000000-0000-0000-0000-000000000501',
      '3d000000-0000-0000-0000-000000000511',
      '3d000000-0000-0000-0000-000000000501'
    )
  $$,
  '23514',
  NULL,
  'replacement_sale_id debe diferir de origin_sale_id'
);

SELECT throws_ok(
  $$
    INSERT INTO public.returns (
      business_id, type, credit_usd, credit_ves, difference_usd, difference_ves,
      exchange_rate, user_id, origin_sale_id
    ) VALUES (
      '3d000000-0000-0000-0000-000000000005', 'refund', 60, 4800, -60, -4800,
      80, 'a0000000-0000-0000-0000-000000000001', '3d000000-0000-0000-0000-000000000201'
    )
  $$,
  '23503',
  NULL,
  'La llave foránea compuesta rechaza origin_sale_id de otro negocio'
);

-- 2. Permisos: anon y employee no pueden invocar process_cashea_return
SELECT ok(
  NOT has_function_privilege('anon', 'public.process_cashea_return(uuid,uuid,text,jsonb,numeric,text,jsonb,jsonb,boolean)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'private.process_cashea_return(uuid,uuid,text,jsonb,numeric,text,jsonb,jsonb,boolean)', 'EXECUTE'),
  'anon no tiene permisos para ejecutar process_cashea_return'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT throws_ok(
  $$
    SELECT public.process_cashea_return(
      '3d000000-0000-0000-0000-000000000005',
      '3d000000-0000-0000-0000-000000000511',
      'full_refund',
      '[{"product_id":"3d000000-0000-0000-0000-000000000051","quantity":1}]'::jsonb,
      90,
      'Intento empleado'
    )
  $$,
  'P0001',
  'Solo un administrador puede procesar una devolución desde una Orden Cashea',
  'Un empleado no puede ejecutar process_cashea_return'
);

-- Cambiar a admin para el resto de pruebas
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

-- 3. Negocio inactivo y aislamiento multi-negocio
SELECT throws_ok(
  $$
    SELECT public.process_cashea_return(
      '3d000000-0000-0000-0000-000000000006',
      '3d000000-0000-0000-0000-000000000611',
      'full_refund',
      '[{"product_id":"3d000000-0000-0000-0000-000000000061","quantity":1}]'::jsonb,
      90,
      'Negocio inactivo'
    )
  $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'Rechaza process_cashea_return en un negocio inactivo'
);

SELECT throws_ok(
  $$
    SELECT public.process_cashea_return(
      '3d000000-0000-0000-0000-000000000005',
      '3d000000-0000-0000-0000-000000000211',
      'full_refund',
      '[{"product_id":"3d000000-0000-0000-0000-000000000051","quantity":1}]'::jsonb,
      90,
      'Orden de otro negocio'
    )
  $$,
  'P0001',
  'Orden Cashea inexistente o perteneciente a otro negocio',
  'Rechaza procesar una Orden Cashea perteneciente a otro negocio'
);

-- 4. Rechazo de órdenes Cobrada y Anulada, y validaciones de entrada
SELECT throws_ok(
  $$
    SELECT public.process_cashea_return(
      '3d000000-0000-0000-0000-000000000005',
      '3d000000-0000-0000-0000-000000000512',
      'full_refund',
      '[{"product_id":"3d000000-0000-0000-0000-000000000051","quantity":1}]'::jsonb,
      90,
      'Intento sobre Cobrada'
    )
  $$,
  'P0001',
  'No se permiten devoluciones sobre una Orden Cashea Cobrada',
  'Rechaza devolución sobre una Orden Cashea Cobrada'
);

SELECT throws_ok(
  $$
    SELECT public.process_cashea_return(
      '3d000000-0000-0000-0000-000000000005',
      '3d000000-0000-0000-0000-000000000513',
      'full_refund',
      '[{"product_id":"3d000000-0000-0000-0000-000000000051","quantity":1}]'::jsonb,
      90,
      'Intento sobre Anulada'
    )
  $$,
  'P0001',
  'La Orden Cashea ya está anulada',
  'Rechaza devolución sobre una Orden Cashea ya anulada'
);

SELECT throws_ok(
  $$
    SELECT public.process_cashea_return(
      '3d000000-0000-0000-0000-000000000005',
      '3d000000-0000-0000-0000-000000000511',
      'full_refund',
      '[{"product_id":"3d000000-0000-0000-0000-000000000051","quantity":1}]'::jsonb,
      90,
      '   '
    )
  $$,
  'P0001',
  'La nota de la devolución es requerida',
  'Exige nota obligatoria no vacía'
);

SELECT throws_ok(
  $$
    SELECT public.process_cashea_return(
      '3d000000-0000-0000-0000-000000000005',
      '3d000000-0000-0000-0000-000000000511',
      'full_refund',
      '[{"product_id":"3d000000-0000-0000-0000-000000000051","quantity":1}]'::jsonb,
      0,
      'Tasa inválida'
    )
  $$,
  'P0001',
  'La tasa de cambio es requerida y debe ser mayor a 0',
  'Exige tasa de cambio estrictamente positiva'
);

-- Atomicidad ante error de validación (producto mezclado de otro negocio): no anula orden, no crea devolución, no toca stock
SELECT throws_ok(
  $$
    SELECT public.process_cashea_return(
      '3d000000-0000-0000-0000-000000000005',
      '3d000000-0000-0000-0000-000000000511',
      'full_refund',
      '[{"product_id":"3d000000-0000-0000-0000-000000000051","quantity":1},{"product_id":"3d000000-0000-0000-0000-000000000021","quantity":1}]'::jsonb,
      90,
      'Error parcial que debe revertir todo'
    )
  $$,
  'P0001',
  'Producto devuelto inexistente o perteneciente a otro negocio',
  'Rechaza lista que incluye un producto de otro negocio'
);

SELECT results_eq(
  $$
    SELECT
      (SELECT status FROM public.cashea_orders WHERE id = '3d000000-0000-0000-0000-000000000511'),
      (SELECT count(*)::integer FROM public.returns WHERE business_id = '3d000000-0000-0000-0000-000000000005'),
      (SELECT stock FROM public.products WHERE id = '3d000000-0000-0000-0000-000000000051')
  $$,
  $$ VALUES ('pending'::public.cashea_order_status, 0::integer, 7::integer) $$,
  'Ante error de validación, orden, devoluciones e inventario permanecen intactos (atomicidad)'
);

-- 5. Devolución total atómica el mismo día con cambio de tasa intradía (T1=40 -> T2=50) y Cupón de cuota inicial ($4)
SELECT set_config(
  'test.sd_sale_id',
  public.create_cashea_sale(
    '3d000000-0000-0000-0000-000000000001',
    '[{"product_id":"3d000000-0000-0000-0000-000000000011","quantity":1,"price_usd":100,"price_ves":4000}]'::jsonb,
    40,
    '{"order_number":"CR-ORD-SD","invoice_number":"F-SD-1","coupon_usd":10,"initial_coupon_usd":4,"total_usd":100,"paid_today_usd":36,"financed_usd":60}'::jsonb
  )::text,
  true
);

SELECT set_config(
  'test.sd_order_id',
  (
    SELECT id::text FROM public.cashea_orders
    WHERE business_id = '3d000000-0000-0000-0000-000000000001'
      AND sale_id = current_setting('test.sd_sale_id')::uuid
  ),
  true
);

-- Sube el precio en catálogo a $130 después de la venta: la devolución debe conservar $100 histórico
RESET ROLE;
UPDATE public.products SET price_usd = 130 WHERE id = '3d000000-0000-0000-0000-000000000011';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT set_config(
  'test.sd_result',
  public.process_cashea_return(
    '3d000000-0000-0000-0000-000000000001',
    current_setting('test.sd_order_id')::uuid,
    'full_refund',
    '[{"product_id":"3d000000-0000-0000-0000-000000000011","quantity":1}]'::jsonb,
    50,
    '  Cliente desistió el mismo día  '
  )::text,
  true
);

SELECT results_eq(
  $$
    SELECT
      (current_setting('test.sd_result')::jsonb->>'credit_usd')::numeric,
      (current_setting('test.sd_result')::jsonb->>'credit_ves')::numeric,
      (current_setting('test.sd_result')::jsonb->>'voided_receivable_usd')::numeric,
      (current_setting('test.sd_result')::jsonb->>'voided_receivable_ves')::numeric,
      (current_setting('test.sd_result')::jsonb->>'cash_delta_usd')::numeric,
      (current_setting('test.sd_result')::jsonb->>'cash_delta_ves')::numeric,
      (current_setting('test.sd_result')::jsonb->>'replacement_sale_id')
  $$,
  $$ VALUES (100.00::numeric, 5000.00::numeric, 64.00::numeric, 3200.00::numeric, -36.00::numeric, -1800.00::numeric, NULL::text) $$,
  'Mismo día con tasa 50 y cupón inicial $4 devuelve movimiento real en caja -$36 (-1800 Bs.) y crédito histórico $100'
);

SELECT results_eq(
  $$
    SELECT status, void_reason, void_note, void_exchange_rate
    FROM public.cashea_orders
    WHERE id = current_setting('test.sd_order_id')::uuid
  $$,
  $$ VALUES ('voided'::public.cashea_order_status, 'customer_return'::public.cashea_void_reason, 'Cliente desistió el mismo día'::text, 50.0000::numeric(12,4)) $$,
  'La Orden Cashea queda anulada con motivo Devolución del cliente, nota recortada y tasa vigente'
);

SELECT results_eq(
  $$
    SELECT r.type, r.origin_sale_id, r.origin_cashea_order_id, r.replacement_sale_id,
           ri.price_usd, ri.price_ves, p.stock
    FROM public.returns r
    JOIN public.return_items ri ON ri.return_id = r.id
    JOIN public.products p ON p.id = ri.product_id
    WHERE r.id = (current_setting('test.sd_result')::jsonb->>'return_id')::uuid
  $$,
  $$
    VALUES (
      'refund'::public.return_types,
      current_setting('test.sd_sale_id')::uuid,
      current_setting('test.sd_order_id')::uuid,
      NULL::uuid,
      100.00::numeric(12,2),
      5000.00::numeric(12,2),
      10::integer
    )
  $$,
  'La devolución enlaza venta y orden, conserva precio histórico $100 y reintegra existencias a 10'
);

SELECT is(
  (
    SELECT count(*)::integer
    FROM public.inventory_movements
    WHERE business_id = '3d000000-0000-0000-0000-000000000001'
      AND return_id = (current_setting('test.sd_result')::jsonb->>'return_id')::uuid
      AND type = 'return'
      AND quantity = 1
  ),
  1,
  'Registra evento return en el Historial de producto'
);

SELECT results_eq(
  $$
    SELECT total_usd, total_ves, total_returns_usd, total_returns_ves,
           cashea_receivable_usd, cashea_receivable_ves,
           cashea_voided_return_usd, cashea_voided_return_ves,
           net_usd, net_ves
    FROM public.get_cash_close_summary('3d000000-0000-0000-0000-000000000001')
  $$,
  $$
    VALUES (
      100.00::numeric, 4000.00::numeric, 100.00::numeric, 5000.00::numeric,
      64.00::numeric, 2560.00::numeric, 64.00::numeric, 3200.00::numeric,
      0.00::numeric, -360.00::numeric
    )
  $$,
  'get_cash_close_summary cuadra el mismo día con cambio de tasa intradía (neto Bs. = 36*40 - 36*50 = -360)'
);

-- 6. Devolución total atómica en día posterior con cambio de tasa (T1=80 -> T2=100) y Cupón de cuota inicial ($4)
SELECT set_config(
  'test.nd_result',
  public.process_cashea_return(
    '3d000000-0000-0000-0000-000000000002',
    '3d000000-0000-0000-0000-000000000211',
    'full_refund',
    '[{"product_id":"3d000000-0000-0000-0000-000000000021","quantity":1}]'::jsonb,
    100,
    'Devolución 3 días después'
  )::text,
  true
);

SELECT results_eq(
  $$
    SELECT
      (current_setting('test.nd_result')::jsonb->>'credit_usd')::numeric,
      (current_setting('test.nd_result')::jsonb->>'voided_receivable_usd')::numeric,
      (current_setting('test.nd_result')::jsonb->>'cash_delta_usd')::numeric,
      (current_setting('test.nd_result')::jsonb->>'cash_delta_ves')::numeric
  $$,
  $$ VALUES (89.00::numeric, 57.40::numeric, -31.60::numeric, -3160.00::numeric) $$,
  'Día posterior con tasa 100 y cupón inicial $4 devuelve movimiento en caja -$31.60 (-3160 Bs.)'
);

SELECT results_eq(
  $$
    SELECT total_returns_usd, total_returns_ves, cashea_voided_return_usd, cashea_voided_return_ves, net_usd, net_ves
    FROM public.get_cash_close_summary('3d000000-0000-0000-0000-000000000002')
  $$,
  $$ VALUES (89.00::numeric, 8900.00::numeric, 57.40::numeric, 5740.00::numeric, -31.60::numeric, -3160.00::numeric) $$,
  'get_cash_close_summary en día posterior coincide exacto con el movimiento real en caja'
);

-- 7. Diferencia entre total de Venta ($90 = 3 × $30) y total de Orden Cashea ($89) sin deriva de centavos
-- Primero: p_use_order_total_credit = true debe rechazarse si los ítems fueron alterados (2 unidades en vez de 3)
SELECT throws_ok(
  $$
    SELECT public.process_cashea_return(
      '3d000000-0000-0000-0000-000000000003',
      '3d000000-0000-0000-0000-000000000311',
      'full_refund',
      '[{"product_id":"3d000000-0000-0000-0000-000000000031","quantity":2}]'::jsonb,
      95.5,
      'Alterado con flag de total de orden',
      NULL,
      NULL,
      true
    )
  $$,
  'P0001',
  'El ajuste al total de la Orden Cashea solo aplica cuando los productos devueltos coinciden con la Venta original',
  'Rechaza p_use_order_total_credit=true cuando los productos devueltos difieren de la Venta original'
);

-- Ahora devolución completa exacta de las 3 unidades con p_use_order_total_credit = true
SELECT set_config(
  'test.u3_result',
  public.process_cashea_return(
    '3d000000-0000-0000-0000-000000000003',
    '3d000000-0000-0000-0000-000000000311',
    'full_refund',
    '[{"product_id":"3d000000-0000-0000-0000-000000000031","quantity":3}]'::jsonb,
    95.5,
    'Devolución completa de 3 unidades cuadrando con orden $89',
    NULL,
    NULL,
    true
  )::text,
  true
);

SELECT results_eq(
  $$
    SELECT
      (current_setting('test.u3_result')::jsonb->>'credit_usd')::numeric,
      (current_setting('test.u3_result')::jsonb->>'credit_ves')::numeric,
      (current_setting('test.u3_result')::jsonb->>'voided_receivable_usd')::numeric,
      (current_setting('test.u3_result')::jsonb->>'voided_receivable_ves')::numeric,
      (current_setting('test.u3_result')::jsonb->>'cash_delta_usd')::numeric,
      (current_setting('test.u3_result')::jsonb->>'cash_delta_ves')::numeric
  $$,
  $$ VALUES (89.00::numeric, 8499.50::numeric, 53.40::numeric, 5099.70::numeric, -35.60::numeric, -3399.80::numeric) $$,
  'Con 3 unidades ($90) y Orden Cashea $89, cuadra al centavo sin deriva (-$35.60 / -3399.80 Bs.)'
);

SELECT results_eq(
  $$
    SELECT ri.quantity, ri.price_usd, r.credit_usd, r.credit_ves
    FROM public.returns r
    JOIN public.return_items ri ON ri.return_id = r.id
    WHERE r.id = (current_setting('test.u3_result')::jsonb->>'return_id')::uuid
  $$,
  $$ VALUES (3::integer, 30.00::numeric(12,2), 89.00::numeric(12,2), 8499.50::numeric(12,2)) $$,
  'return_items preserva el precio unitario real ($30) mientras returns.credit_usd toma el total de la Orden Cashea ($89)'
);

SELECT results_eq(
  $$
    SELECT net_usd, net_ves
    FROM public.get_cash_close_summary('3d000000-0000-0000-0000-000000000003')
  $$,
  $$ VALUES (-35.60::numeric, -3399.80::numeric) $$,
  'get_cash_close_summary refleja exactamente la Inicial reembolsada sin deriva de centavos'
);

-- 8. Devolución encadenada: lista editada mezclando producto original (precio histórico $50, catálogo actual $75) + producto distinto inactivo (catálogo $40)
SELECT set_config(
  'test.ch_result',
  public.process_cashea_return(
    '3d000000-0000-0000-0000-000000000004',
    '3d000000-0000-0000-0000-000000000411',
    'full_refund',
    '[{"product_id":"3d000000-0000-0000-0000-000000000041","quantity":1},{"product_id":"3d000000-0000-0000-0000-000000000042","quantity":1}]'::jsonb,
    100,
    'Devolución final tras cambio previo',
    NULL,
    NULL,
    false
  )::text,
  true
);

SELECT results_eq(
  $$
    SELECT
      (current_setting('test.ch_result')::jsonb->>'credit_usd')::numeric,
      (current_setting('test.ch_result')::jsonb->>'voided_receivable_usd')::numeric,
      (current_setting('test.ch_result')::jsonb->>'cash_delta_usd')::numeric,
      (current_setting('test.ch_result')::jsonb->>'cash_delta_ves')::numeric
  $$,
  $$ VALUES (90.00::numeric, 60.00::numeric, -30.00::numeric, -3000.00::numeric) $$,
  'En devolución encadenada, aplica precio histórico ($50) al original y catálogo ($40) al agregado, devolviendo -$30 en caja'
);

SELECT results_eq(
  $$
    SELECT ri.product_id, ri.quantity, ri.price_usd
    FROM public.return_items ri
    WHERE ri.return_id = (current_setting('test.ch_result')::jsonb->>'return_id')::uuid
    ORDER BY ri.product_id
  $$,
  $$
    VALUES
      ('3d000000-0000-0000-0000-000000000041'::uuid, 1::integer, 50.00::numeric(12,2)),
      ('3d000000-0000-0000-0000-000000000042'::uuid, 1::integer, 40.00::numeric(12,2))
  $$,
  'return_items registra precio histórico ($50) para el producto original y catálogo ($40) para el distinto'
);

SELECT results_eq(
  $$
    SELECT id, stock
    FROM public.products
    WHERE id IN ('3d000000-0000-0000-0000-000000000041', '3d000000-0000-0000-0000-000000000042')
    ORDER BY id
  $$,
  $$
    VALUES
      ('3d000000-0000-0000-0000-000000000041'::uuid, 9::integer),
      ('3d000000-0000-0000-0000-000000000042'::uuid, 6::integer)
  $$,
  'Reintegra existencias tanto del producto original (10 - 2 + 1 = 9) como del producto inactivo agregado (5 + 1 = 6)'
);

SELECT * FROM finish();
ROLLBACK;
