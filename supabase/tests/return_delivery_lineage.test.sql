-- Trazabilidad de entregas y Cambios sucesivos (#150 · Historias 19, 38 · ADR 0001, 0009, 0010).
-- Verifica cadena Venta(A) -> Cambio(A->B) -> Cambio(B->C) -> Devolución(C),
-- preservación de precios/códigos/descripciones con múltiples renglones y ediciones de catálogo,
-- revalidación de unidades disponibles, rechazos de vínculos incompatibles o ajenos,
-- datos heredados sin vínculo y devolución independiente.

begin;

select no_plan();

-- 1. Superficie de privilegios en api y returns.
select ok(
  not has_table_privilege('anon', 'api.returnable_deliveries', 'SELECT')
  and not has_table_privilege('anon', 'api.return_lines', 'SELECT')
  and not has_table_privilege('anon', 'returns.returnable_deliveries', 'SELECT')
  and not has_table_privilege('anon', 'returns.return_lines', 'SELECT')
  and has_table_privilege('authenticated', 'api.returnable_deliveries', 'SELECT')
  and not has_table_privilege('authenticated', 'api.returnable_deliveries', 'INSERT, UPDATE, DELETE')
  and has_table_privilege('authenticated', 'api.return_lines', 'SELECT')
  and not has_table_privilege('authenticated', 'api.return_lines', 'INSERT, UPDATE, DELETE')
  and not has_function_privilege('authenticated', 'returns.validate_returned_lines(uuid,jsonb,text,text,text,boolean)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'returns.lock_and_validate_origins(uuid,jsonb,uuid[],text,boolean)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'returns.insert_returned_items(uuid,uuid,jsonb,numeric[],numeric[],numeric,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'returns.assert_origin_sale_compatible(uuid,uuid,boolean)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'returns.enforce_return_item_origin()', 'EXECUTE'),
  'Las vistas de trazabilidad en api son de solo lectura para autenticados y los helpers internos no son ejecutables'
);

select is(
  (
    select count(*)::integer
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'api'
      and p.prosecdef
  ),
  0,
  'El esquema api no expone funciones SECURITY DEFINER'
);

-- 2. Fixtures aislados en dos negocios + una devolución heredada sin vínculo verificable.
select set_config('app.suppress_log_entry', 'true', true);

insert into public.businesses (id, name, slug, is_active)
values
  ('15000000-0000-0000-0000-000000000001', 'Trazabilidad Tienda A', 'trazabilidad-tienda-a', true),
  ('15000000-0000-0000-0000-000000000002', 'Trazabilidad Tienda B', 'trazabilidad-tienda-b', true);

insert into public.user_business_access (user_id, business_id)
values ('a0000000-0000-0000-0000-000000000002', '15000000-0000-0000-0000-000000000001');

insert into public.products (id, business_id, code, description, price_usd, stock, active)
values
  ('15000000-0000-0000-0000-000000000011', '15000000-0000-0000-0000-000000000001', 'LIN-A', 'Zapato A original', 30.00, 10, true),
  ('15000000-0000-0000-0000-000000000012', '15000000-0000-0000-0000-000000000001', 'LIN-B', 'Zapato B original', 45.00, 10, true),
  ('15000000-0000-0000-0000-000000000013', '15000000-0000-0000-0000-000000000001', 'LIN-C', 'Zapato C original', 60.00, 10, true),
  ('15000000-0000-0000-0000-000000000014', '15000000-0000-0000-0000-000000000001', 'LIN-MP', 'Zapato multiprecio', 20.00, 10, true),
  ('15000000-0000-0000-0000-000000000021', '15000000-0000-0000-0000-000000000002', 'LIN-OTR', 'Zapato tienda B', 50.00, 10, true);

-- Dato heredado: devolución histórica previa sin origin_transaction_id.
insert into public.returns (
  id, business_id, type, credit_usd, credit_ves, difference_usd, difference_ves, exchange_rate, user_id, notes
)
values (
  '15000000-0000-0000-0000-000000000090',
  '15000000-0000-0000-0000-000000000001',
  'refund',
  30.00,
  2700.00,
  -30.00,
  -2700.00,
  90.0000,
  'a0000000-0000-0000-0000-000000000001',
  'Devolución heredada sin vínculo'
);

insert into public.return_items (
  id, business_id, return_id, product_id, quantity, price_usd, price_ves
)
values (
  '15000000-0000-0000-0000-000000000091',
  '15000000-0000-0000-0000-000000000001',
  '15000000-0000-0000-0000-000000000090',
  '15000000-0000-0000-0000-000000000011',
  1,
  30.00,
  2700.00
);

-- Venta en tienda B para probar aislamiento y rechazo de vínculos ajenos.
insert into public.sales (id, business_id, user_id, exchange_rate)
values (
  '15000000-0000-0000-0000-000000000092',
  '15000000-0000-0000-0000-000000000002',
  'a0000000-0000-0000-0000-000000000001',
  90.0000
);

insert into public.transactions (
  id, business_id, sale_id, line_number, product_id, quantity, price_usd, price_ves, total_ves, exchange_rate, user_id
)
values (
  '15000000-0000-0000-0000-000000000093',
  '15000000-0000-0000-0000-000000000002',
  '15000000-0000-0000-0000-000000000092',
  1,
  '15000000-0000-0000-0000-000000000021',
  2,
  50.00,
  4500.00,
  9000.00,
  90.0000,
  'a0000000-0000-0000-0000-000000000001'
);

select set_config('app.suppress_log_entry', 'false', true);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

-- 2b. Aislamiento por negocio en api.returnable_deliveries y api.return_lines.
select is(
  (select count(*)::integer from api.returnable_deliveries where business_id = '15000000-0000-0000-0000-000000000002'),
  0,
  'Empleado sin acceso a tienda B no ve entregas de tienda B en api.returnable_deliveries'
);

select results_eq(
  $$select origin_transaction_id is null, origin_delivery_kind is null, origin_sale_id is null, origin_return_id is null
    from api.return_lines
    where id = '15000000-0000-0000-0000-000000000091'$$,
  $$values (true, true, true, true)$$,
  'Los datos heredados sin relación verificable permanecen sin vínculo'
);

-- 3. Secuencia completa: Venta(A) -> Cambio 1 (A->B) -> Cambio 2 (B->C) -> Devolución 3 (C).
-- Paso 1: Venta que entrega A ($30.00).
create temp table sale_a on commit drop as
select *
from api.confirm_sale(
  '15000000-0000-0000-0000-000000000001',
  '15000000-0000-0000-0000-000000000101',
  '[{"product_id":"15000000-0000-0000-0000-000000000011","quantity":1,"price_usd":30.00}]',
  91.2345
);

-- Paso 2: Cambio 1 de A por B ($45.00), omitiendo price_usd en entrada para comprobar resolución desde la entrega A.
create temp table exchange_ab on commit drop as
select *
from api.confirm_exchange(
  '15000000-0000-0000-0000-000000000001',
  '15000000-0000-0000-0000-000000000102',
  jsonb_build_array(
    jsonb_build_object(
      'product_id', '15000000-0000-0000-0000-000000000011',
      'quantity', 1,
      'origin_transaction_id', (select lines->0->>'id' from sale_a)
    )
  ),
  '[{"product_id":"15000000-0000-0000-0000-000000000012","quantity":1,"price_usd":45.00}]',
  91.2345,
  'Cambio A por B'
);

-- Paso 3: Cambio 2 de B por C ($60.00), referenciando la salida de B del Cambio 1.
create temp table exchange_bc on commit drop as
select *
from api.confirm_exchange(
  '15000000-0000-0000-0000-000000000001',
  '15000000-0000-0000-0000-000000000103',
  jsonb_build_array(
    jsonb_build_object(
      'product_id', '15000000-0000-0000-0000-000000000012',
      'quantity', 1,
      'price_usd', 45.00,
      'origin_transaction_id', (select exchange_items->0->>'id' from exchange_ab)
    )
  ),
  '[{"product_id":"15000000-0000-0000-0000-000000000013","quantity":1,"price_usd":60.00}]',
  91.2345,
  'Cambio B por C'
);

-- Paso 4: Devolución de C por Administrador, referenciando la salida de C del Cambio 2.
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

create temp table refund_c on commit drop as
select *
from api.confirm_standalone_refund(
  '15000000-0000-0000-0000-000000000001',
  '15000000-0000-0000-0000-000000000104',
  jsonb_build_array(
    jsonb_build_object(
      'product_id', '15000000-0000-0000-0000-000000000013',
      'quantity', 1,
      'origin_transaction_id', (select exchange_items->0->>'id' from exchange_bc)
    )
  ),
  91.2345,
  'Devolución final de C'
);

-- Verificar procedencia efectiva en cada paso.
select ok(
  (select
    e1.origin_sale_id = s.sale_id
    and e1.replacement_sale_id is null
    and e1.credit_usd = 30.00
    and e1.new_purchase_usd = 45.00
    and e1.returned_items->0->>'origin_transaction_id' = s.lines->0->>'id'
    and e1.returned_items->0->>'origin_delivery_kind' = 'sale'
    and e1.returned_items->0->>'origin_sale_id' = s.sale_id::text
    and e1.returned_items->0->'origin_return_id' = 'null'::jsonb
  from sale_a s, exchange_ab e1),
  'Cambio 1 (A->B) identifica la entrega efectiva en Venta S sin crear Venta ficticia'
);

select ok(
  (select
    e2.origin_sale_id is null
    and e2.replacement_sale_id is null
    and e2.credit_usd = 45.00
    and e2.new_purchase_usd = 60.00
    and e2.returned_items->0->>'origin_transaction_id' = e1.exchange_items->0->>'id'
    and e2.returned_items->0->>'origin_delivery_kind' = 'exchange'
    and e2.returned_items->0->'origin_sale_id' = 'null'::jsonb
    and e2.returned_items->0->>'origin_return_id' = e1.return_id::text
  from exchange_ab e1, exchange_bc e2),
  'Cambio 2 (B->C) identifica la salida efectiva de B en Cambio 1 sin crear Venta ficticia'
);

select ok(
  (select
    r3.origin_sale_id is null
    and r3.replacement_sale_id is null
    and r3.credit_usd = 60.00
    and r3.returned_items->0->>'origin_transaction_id' = e2.exchange_items->0->>'id'
    and r3.returned_items->0->>'origin_delivery_kind' = 'exchange'
    and r3.returned_items->0->'origin_sale_id' = 'null'::jsonb
    and r3.returned_items->0->>'origin_return_id' = e2.return_id::text
  from exchange_bc e2, refund_c r3),
  'Devolución 3 (C) identifica la salida efectiva de C en Cambio 2 sin crear Venta ficticia'
);

-- Conteos: exactamente 1 Venta (Sale A) y 3 Operaciones facturadas (Sale A + Cambio 1 + Cambio 2).
select results_eq(
  $$select
    (select count(*)::integer from api.sales where business_id = '15000000-0000-0000-0000-000000000001'),
    (select count(*)::integer from api.billed_operations where business_id = '15000000-0000-0000-0000-000000000001'),
    (select count(*)::integer from public.sales where business_id = '15000000-0000-0000-0000-000000000001')$$,
  $$values (1, 3, 1)$$,
  'La cadena completa genera 1 Venta real y 3 Operaciones facturadas sin Ventas ficticias'
);

select results_eq(
  $$select origin_return_id from api.sales where sale_id = (select sale_id from sale_a)$$,
  $$select return_id from exchange_ab$$,
  'api.sales expone el vínculo a Cambio 1 en la Venta original'
);

-- Todas las entregas de la cadena quedaron con 0 unidades disponibles.
select results_eq(
  $$select product_code, delivery_kind, delivered_quantity, returned_quantity, available_quantity, price_usd
    from api.returnable_deliveries
    where business_id = '15000000-0000-0000-0000-000000000001'
    order by product_code$$,
  $$values
    ('LIN-A'::text, 'sale'::text, 1, 1, 0, 30.00::numeric),
    ('LIN-B'::text, 'exchange'::text, 1, 1, 0, 45.00::numeric),
    ('LIN-C'::text, 'exchange'::text, 1, 1, 0, 60.00::numeric)$$,
  'api.returnable_deliveries refleja entrega, devuelto y disponibilidad 0 en cada eslabón'
);

-- Reintento idempotente de devolución vinculada aún cuando available_quantity ya es 0.
select results_eq(
  $$select * from api.confirm_standalone_refund(
    '15000000-0000-0000-0000-000000000001',
    '15000000-0000-0000-0000-000000000104',
    jsonb_build_array(
      jsonb_build_object(
        'product_id', '15000000-0000-0000-0000-000000000013',
        'quantity', 1,
        'price_usd', 60.00,
        'origin_transaction_id', (select exchange_items->0->>'id' from exchange_bc)
      )
    ),
    91.2345,
    'Devolución final de C'
  )$$,
  $$select * from refund_c$$,
  'Reintentar una devolución vinculada agotada con la misma clave devuelve el comprobante original'
);

-- 4. Mismo Producto en dos renglones a precios distintos + edición de catálogo antes y después.
create temp table multi_price_sale on commit drop as
select *
from api.confirm_sale(
  '15000000-0000-0000-0000-000000000001',
  '15000000-0000-0000-0000-000000000201',
  '[
    {"product_id":"15000000-0000-0000-0000-000000000014","quantity":2,"price_usd":20.00},
    {"product_id":"15000000-0000-0000-0000-000000000014","quantity":1,"price_usd":28.50}
  ]',
  91.2345
);

-- Editar catálogo de A, B, C y LIN-MP ANTES de devolver LIN-MP.
select api.edit_product(
  '15000000-0000-0000-0000-000000000001',
  '15000000-0000-0000-0000-000000000014',
  'LIN-MP-EDIT',
  'Zapato multiprecio editado',
  99.00
);
select api.edit_product(
  '15000000-0000-0000-0000-000000000001',
  '15000000-0000-0000-0000-000000000011',
  'LIN-A-EDIT',
  'Zapato A editado',
  88.00
);
select api.edit_product(
  '15000000-0000-0000-0000-000000000001',
  '15000000-0000-0000-0000-000000000012',
  'LIN-B-EDIT',
  'Zapato B editado',
  77.00
);
select api.edit_product(
  '15000000-0000-0000-0000-000000000001',
  '15000000-0000-0000-0000-000000000013',
  'LIN-C-EDIT',
  'Zapato C editado',
  66.00
);

-- Rechaza pasar el precio editado del catálogo ($99.00) para el renglón entregado a $20.00.
select throws_ok(
  $$select * from api.confirm_standalone_refund(
    '15000000-0000-0000-0000-000000000001',
    '15000000-0000-0000-0000-000000000202',
    jsonb_build_array(
      jsonb_build_object(
        'product_id', '15000000-0000-0000-0000-000000000014',
        'quantity', 1,
        'price_usd', 99.00,
        'origin_transaction_id', (select lines->0->>'id' from multi_price_sale)
      )
    ),
    91.2345
  )$$,
  'P0001',
  'Renglón 1: El precio unitario no coincide con la entrega de origen.',
  'Rechaza un precio distinto al del renglón entregado tras editar el catálogo'
);

-- Devolver 1 unidad del renglón de $20.00 y 1 unidad del renglón de $28.50 tras editar el catálogo.
create temp table multi_price_refund on commit drop as
select *
from api.confirm_standalone_refund(
  '15000000-0000-0000-0000-000000000001',
  '15000000-0000-0000-0000-000000000203',
  jsonb_build_array(
    jsonb_build_object(
      'product_id', '15000000-0000-0000-0000-000000000014',
      'quantity', 1,
      'price_usd', 20.00,
      'origin_transaction_id', (select lines->0->>'id' from multi_price_sale)
    ),
    jsonb_build_object(
      'product_id', '15000000-0000-0000-0000-000000000014',
      'quantity', 1,
      'price_usd', 28.50,
      'origin_transaction_id', (select lines->1->>'id' from multi_price_sale)
    )
  ),
  91.2345,
  'Devolución parcial multiprecio'
);

select ok(
  (select
    credit_usd = 48.50
    and origin_sale_id = (select sale_id from multi_price_sale)
    and returned_items->0->>'product_code' = 'LIN-MP'
    and returned_items->0->>'product_description' = 'Zapato multiprecio'
    and (returned_items->0->>'price_usd')::numeric = 20.00
    and returned_items->1->>'product_code' = 'LIN-MP'
    and (returned_items->1->>'price_usd')::numeric = 28.50
  from multi_price_refund),
  'Conserva código, descripción y precios distintos por renglón entregado tras editar el catálogo'
);

select results_eq(
  $$select line_number, price_usd, delivered_quantity, returned_quantity, available_quantity
    from api.returnable_deliveries
    where sale_id = (select sale_id from multi_price_sale)
    order by line_number$$,
  $$values
    (1, 20.00::numeric, 2, 1, 1),
    (2, 28.50::numeric, 1, 1, 0)$$,
  'Actualiza con precisión las unidades disponibles de cada renglón del mismo Producto'
);

-- Verificar que api.return_lines conserva el snapshot histórico de toda la cadena A->B->C tras editar el catálogo.
select results_eq(
  $$select product_code, origin_delivery_kind, origin_product_code, origin_delivered_quantity, origin_price_usd
    from api.return_lines
    where return_id in (
      (select return_id from exchange_ab),
      (select return_id from exchange_bc),
      (select return_id from refund_c)
    )
    order by product_code$$,
  $$values
    ('LIN-A'::text, 'sale'::text, 'LIN-A'::text, 1, 30.00::numeric),
    ('LIN-B'::text, 'exchange'::text, 'LIN-B'::text, 1, 45.00::numeric),
    ('LIN-C'::text, 'exchange'::text, 'LIN-C'::text, 1, 60.00::numeric)$$,
  'api.return_lines preserva código, cantidades y precios originales de cada eslabón tras editar el catálogo'
);

-- 5. Rechazos de vínculos incompatibles, ajenos o que excedan unidades disponibles.
-- 5a. Vínculo perteneciente a otro negocio (tienda B).
select throws_ok(
  $$select * from api.confirm_standalone_refund(
    '15000000-0000-0000-0000-000000000001',
    '15000000-0000-0000-0000-000000000301',
    '[{"product_id":"15000000-0000-0000-0000-000000000011","quantity":1,"origin_transaction_id":"15000000-0000-0000-0000-000000000093"}]',
    91.2345
  )$$,
  'P0001',
  'Renglón 1: La entrega de origen no existe o pertenece a otro negocio.',
  'Rechaza un vínculo de entrega perteneciente a otro negocio'
);

-- 5b. Producto incompatible con la entrega de origen.
select throws_ok(
  $$select * from api.confirm_standalone_refund(
    '15000000-0000-0000-0000-000000000001',
    '15000000-0000-0000-0000-000000000302',
    jsonb_build_array(
      jsonb_build_object(
        'product_id', '15000000-0000-0000-0000-000000000012',
        'quantity', 1,
        'origin_transaction_id', (select lines->0->>'id' from multi_price_sale)
      )
    ),
    91.2345
  )$$,
  'P0001',
  'Renglón 1: El producto no coincide con la entrega de origen.',
  'Rechaza un vínculo cuyo Producto no coincide con la entrega de origen'
);

-- 5c. Duplicar unidades ya reconocidas (entrega agotada C -> disponibles: 0).
select throws_ok(
  $$select * from api.confirm_standalone_refund(
    '15000000-0000-0000-0000-000000000001',
    '15000000-0000-0000-0000-000000000303',
    jsonb_build_array(
      jsonb_build_object(
        'product_id', '15000000-0000-0000-0000-000000000013',
        'quantity', 1,
        'origin_transaction_id', (select exchange_items->0->>'id' from exchange_bc)
      )
    ),
    91.2345
  )$$,
  'P0001',
  'Renglón 1: La cantidad devuelta excede las unidades disponibles de la entrega de origen (disponibles: 0).',
  'Rechaza volver a devolver una entrega que ya fue devuelta por completo'
);

-- 5d. Exceder unidades disponibles dividiendo la misma entrega en dos renglones del mismo Cambio (disponibles: 1).
select throws_ok(
  $$select * from api.confirm_exchange(
    '15000000-0000-0000-0000-000000000001',
    '15000000-0000-0000-0000-000000000304',
    jsonb_build_array(
      jsonb_build_object(
        'product_id', '15000000-0000-0000-0000-000000000014',
        'quantity', 1,
        'price_usd', 20.00,
        'origin_transaction_id', (select lines->0->>'id' from multi_price_sale)
      ),
      jsonb_build_object(
        'product_id', '15000000-0000-0000-0000-000000000014',
        'quantity', 1,
        'price_usd', 20.00,
        'origin_transaction_id', (select lines->0->>'id' from multi_price_sale)
      )
    ),
    '[{"product_id":"15000000-0000-0000-0000-000000000011","quantity":1,"price_usd":88.00}]',
    91.2345
  )$$,
  'P0001',
  'Renglón 2 de entrada: La cantidad devuelta excede las unidades disponibles de la entrega de origen (disponibles: 0).',
  'Rechaza duplicar la misma entrega en varios renglones de un mismo Cambio y revierte el conjunto'
);

-- 5e. origin_transaction_id no se admite en renglones de salida de un Cambio.
select throws_ok(
  $$select * from api.confirm_exchange(
    '15000000-0000-0000-0000-000000000001',
    '15000000-0000-0000-0000-000000000305',
    '[{"product_id":"15000000-0000-0000-0000-000000000011","quantity":1,"price_usd":30.00}]',
    jsonb_build_array(
      jsonb_build_object(
        'product_id', '15000000-0000-0000-0000-000000000012',
        'quantity', 1,
        'price_usd', 77.00,
        'origin_transaction_id', (select lines->0->>'id' from multi_price_sale)
      )
    ),
    91.2345
  )$$,
  'P0001',
  'Renglón 1 de salida: El renglón contiene campos no admitidos.',
  'Rechaza origin_transaction_id en renglones de salida de un Cambio'
);

-- 5f. Ventas con Orden Cashea pendiente o anulada por devolución no pueden re-devolverse por la API ordinaria.
select set_config(
  'test.cashea_pending_sale_id',
  public.create_cashea_sale(
    '15000000-0000-0000-0000-000000000001',
    '[{"product_id":"15000000-0000-0000-0000-000000000011","quantity":1,"price_usd":88.00,"price_ves":8028.64}]'::jsonb,
    91.2345,
    '{"order_number":"CAS-150-P","invoice_number":"FAC-150-P","total_usd":88.00,"paid_today_usd":38.00,"financed_usd":50.00}'::jsonb
  )::text,
  true
);

select throws_ok(
  $$select * from api.confirm_exchange(
    '15000000-0000-0000-0000-000000000001',
    '15000000-0000-0000-0000-000000000306',
    jsonb_build_array(
      jsonb_build_object(
        'product_id', '15000000-0000-0000-0000-000000000011',
        'quantity', 1,
        'origin_transaction_id', (
          select id from public.transactions
          where sale_id = current_setting('test.cashea_pending_sale_id')::uuid
          limit 1
        )
      )
    ),
    '[{"product_id":"15000000-0000-0000-0000-000000000012","quantity":1,"price_usd":77.00}]',
    91.2345
  )$$,
  'P0001',
  'Renglón 1 de entrada: Las devoluciones de Ventas con Orden Cashea pendiente deben registrarse desde Cashea.',
  'Rechaza vincular una devolución ordinaria a una Venta con Orden Cashea pendiente'
);

select public.process_cashea_return(
  '15000000-0000-0000-0000-000000000001',
  (select id from public.cashea_orders where sale_id = current_setting('test.cashea_pending_sale_id')::uuid),
  'full_refund',
  '[{"product_id":"15000000-0000-0000-0000-000000000011","quantity":1,"price_usd":88.00,"price_ves":8028.64}]'::jsonb,
  91.2345,
  'Anulación Cashea previa'
);

select is(
  (select available_quantity from api.returnable_deliveries
   where sale_id = current_setting('test.cashea_pending_sale_id')::uuid),
  0,
  'api.returnable_deliveries reporta 0 disponibles cuando la Orden Cashea de la Venta ya fue anulada por devolución'
);

select throws_ok(
  $$select * from api.confirm_standalone_refund(
    '15000000-0000-0000-0000-000000000001',
    '15000000-0000-0000-0000-000000000307',
    jsonb_build_array(
      jsonb_build_object(
        'product_id', '15000000-0000-0000-0000-000000000011',
        'quantity', 1,
        'origin_transaction_id', (
          select id from public.transactions
          where sale_id = current_setting('test.cashea_pending_sale_id')::uuid
          limit 1
        )
      )
    ),
    91.2345
  )$$,
  'P0001',
  'Renglón 1: La Venta de origen ya fue devuelta mediante anulación de su Orden Cashea.',
  'Rechaza volver a devolver una Venta cuya Orden Cashea ya fue anulada por devolución'
);

-- 6. Devolución independiente sin búsqueda ni vínculo sigue funcionando.
create temp table standalone_after_chain on commit drop as
select *
from api.confirm_standalone_refund(
  '15000000-0000-0000-0000-000000000001',
  '15000000-0000-0000-0000-000000000401',
  '[{"product_id":"15000000-0000-0000-0000-000000000011","quantity":1,"price_usd":88.00}]',
  91.2345,
  'Devolución independiente sin factura'
);

select ok(
  (select
    origin_sale_id is null
    and returned_items->0->'origin_transaction_id' = 'null'::jsonb
    and returned_items->0->'origin_delivery_kind' = 'null'::jsonb
    and credit_usd = 88.00
  from standalone_after_chain),
  'La devolución independiente sigue funcionando sin vínculo obligatorio'
);

-- 7. Trigger de tabla impide autorreferencia y sobredevolución directa.
reset role;

select throws_ok(
  $$insert into public.return_items (
    business_id, return_id, product_id, origin_transaction_id, quantity, price_usd, price_ves
  )
  select
    '15000000-0000-0000-0000-000000000001',
    e1.return_id,
    '15000000-0000-0000-0000-000000000012',
    (e1.exchange_items->0->>'id')::uuid,
    1,
    45.00,
    4105.55
  from exchange_ab e1$$,
  'P0001',
  'Una devolución no puede vincularse a una salida generada por ella misma.',
  'El trigger de tabla impide que un Cambio se vincule a su propia salida'
);

select * from finish();

rollback;
