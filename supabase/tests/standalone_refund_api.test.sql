-- Devolución independiente atómica, permisos, productos inactivos, idempotencia y cero Operaciones facturadas (#148).

begin;

select no_plan();

-- 1. Superficie de privilegios en api y returns.
select ok(
  not has_function_privilege('anon', 'api.confirm_standalone_refund(uuid,uuid,jsonb,numeric,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'returns.confirm_standalone_refund(uuid,uuid,jsonb,numeric,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'api.confirm_standalone_refund(uuid,uuid,jsonb,numeric,text)', 'EXECUTE'),
  'La confirmación de devoluciones independientes requiere autenticación'
);

select ok(
  not has_table_privilege(actor, 'returns.return_requests', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE'),
  actor || ' no puede acceder directamente a returns.return_requests'
)
from (values ('anon'::name), ('authenticated'::name)) as roles(actor);

select ok(
  (select relrowsecurity from pg_catalog.pg_class where oid = 'returns.return_requests'::regclass),
  'returns.return_requests tiene RLS habilitado'
);

-- Preparar productos de prueba en Full Calzado (...0001) y Estilos (...0002), incluido un Producto inactivo.
select set_config('app.suppress_log_entry', 'true', true);

insert into public.products (id, business_id, code, description, price_usd, stock, active)
values
  ('14800000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'REF-ACT', 'Zapato activo', 16.40, 2, true),
  ('14800000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'REF-INA', 'Zapato inactivo', 25.00, 1, false),
  ('14800000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', 'REF-OTR', 'Zapato otra tienda', 30.00, 4, true);

select set_config('app.suppress_log_entry', 'false', true);

create temp table baseline_counts on commit drop as
select
  (select count(*)::integer from sales.billed_operations where business_id = '10000000-0000-0000-0000-000000000001') as billed_ops,
  (select count(*)::integer from public.sales where business_id = '10000000-0000-0000-0000-000000000001') as sales_count,
  (select count(*)::integer from public.returns where business_id = '10000000-0000-0000-0000-000000000001') as returns_count,
  (select count(*)::integer from public.inventory_movements where business_id = '10000000-0000-0000-0000-000000000001' and product_id in ('14800000-0000-0000-0000-000000000001', '14800000-0000-0000-0000-000000000002')) as movements_count;

grant select on baseline_counts to authenticated;

set local role authenticated;

-- 2. Sin sesión autenticada.
select throws_ok(
  $$select * from api.confirm_standalone_refund(
    '10000000-0000-0000-0000-000000000001',
    '14800000-0000-0000-0000-000000000100',
    '[{"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}]',
    91.2345,
    'Sin sesión'
  )$$,
  'P0001',
  'Usuario no autenticado',
  'Rechaza la devolución sin identidad autenticada'
);

-- 3. Empleado sin permiso returns.refund.
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

select throws_ok(
  $$select * from api.confirm_standalone_refund(
    '10000000-0000-0000-0000-000000000001',
    '14800000-0000-0000-0000-000000000101',
    '[{"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}]',
    91.2345,
    'Sin permiso'
  )$$,
  'P0001',
  'Solo un administrador puede procesar devoluciones',
  'El empleado sin returns.refund no puede confirmar un reembolso independiente'
);

-- 4. Administrador en negocio sin acceso / negocio inválido y validaciones de renglón con rollback total.
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

select throws_ok(
  $$select * from api.confirm_standalone_refund(
    '99999999-9999-9999-9999-999999999999',
    '14800000-0000-0000-0000-000000000102',
    '[{"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}]',
    91.2345
  )$$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'Rechaza un negocio inexistente o no autorizado'
);

select throws_ok(
  $$select * from api.confirm_standalone_refund(
    '10000000-0000-0000-0000-000000000001',
    null,
    '[{"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}]',
    91.2345
  )$$,
  'P0001',
  'Falta la clave de confirmación de la Devolución.',
  'Exige clave de confirmación'
);

select throws_ok(
  $$select * from api.confirm_standalone_refund(
    '10000000-0000-0000-0000-000000000001',
    '14800000-0000-0000-0000-000000000103',
    '[]',
    91.2345
  )$$,
  'P0001',
  'Debe indicar al menos un producto devuelto.',
  'Rechaza lista vacía de productos devueltos'
);

select throws_ok(
  format(
    'select * from api.confirm_standalone_refund(%L, %L, %L, 91.2345)',
    '10000000-0000-0000-0000-000000000001',
    '14800000-0000-0000-0000-000000000104',
    jsonb_build_array(
      '{"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}'::jsonb,
      invalid_line
    )
  ),
  'P0001',
  'Renglón 2: ' || reason,
  'Revierte el conjunto ante renglón inválido: ' || reason
)
from (values
  ('{"product_id":"14800000-0000-0000-0000-000000000003","quantity":1,"price_usd":30}'::jsonb, 'Producto devuelto inexistente o perteneciente a otro negocio.'),
  ('{"product_id":"14800000-0000-0000-0000-000000000001","quantity":0,"price_usd":16.40}'::jsonb, 'La cantidad debe ser un entero positivo.'),
  ('{"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":0}'::jsonb, 'El precio unitario debe ser mayor a 0.'),
  ('{"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.405}'::jsonb, 'El precio unitario admite como máximo dos decimales'),
  ('{"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40,"origin_sale_id":"14800000-0000-0000-0000-000000000001"}'::jsonb, 'El renglón contiene campos no admitidos.')
) as cases(invalid_line, reason);

select results_eq(
  $$select stock from public.products where id in ('14800000-0000-0000-0000-000000000001', '14800000-0000-0000-0000-000000000002') order by id$$,
  $$values (2), (1)$$,
  'Los rechazos no alteran el stock de ningún Producto'
);

select is(
  (select count(*)::integer from public.returns where business_id = '10000000-0000-0000-0000-000000000001'),
  (select returns_count from baseline_counts),
  'Los rechazos no crean filas parciales en returns'
);

-- 5. Confirmación atómica con Producto activo e inactivo admisible, precisión exacta y sin vínculo comercial inventado.
create temp table first_refund on commit drop as
select *
from api.confirm_standalone_refund(
  '10000000-0000-0000-0000-000000000001',
  '14800000-0000-0000-0000-000000000200',
  '[
    {"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40},
    {"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40},
    {"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40},
    {"product_id":"14800000-0000-0000-0000-000000000002","quantity":2,"price_usd":25.00}
  ]',
  91.2345,
  '  Cliente devolvió sin factura  '
);

select ok(
  (select
    return_id is not null
    and business_id = '10000000-0000-0000-0000-000000000001'
    and user_id = auth.uid()
    and type = 'refund'
    and credit_usd = 99.20
    and credit_ves = 9050.46
    and difference_usd = -99.20
    and difference_ves = -9050.46
    and exchange_rate = 91.2345
    and notes = 'Cliente devolvió sin factura'
    and origin_sale_id is null
    and origin_cashea_order_id is null
    and replacement_sale_id is null
    and jsonb_array_length(returned_items) = 4
    and returned_items->0 @> '{"product_code":"REF-ACT","product_description":"Zapato activo","quantity":1,"price_usd":16.40}'
    and returned_items->3 @> '{"product_code":"REF-INA","product_description":"Zapato inactivo","quantity":2,"price_usd":25.00,"total_usd":50.00}'
  from first_refund),
  'Confirma reembolso independiente con producto activo e inactivo, precisión exacta y sin vínculo comercial'
);

select is(
  (select sum((line->>'total_ves')::numeric) from first_refund, jsonb_array_elements(returned_items) as line),
  9050.46::numeric,
  'La suma de total_ves por renglón conserva exactamente el Valor de lo devuelto en bolívares'
);

select results_eq(
  $$select stock, active from public.products where id in ('14800000-0000-0000-0000-000000000001', '14800000-0000-0000-0000-000000000002') order by id$$,
  $$values (5, true), (3, false)$$,
  'Reintegra existencias de productos activos e inactivos sin reactivar el inactivo'
);

select results_eq(
  $$select m.product_id, m.type::text, m.quantity, m.stock_before, m.price_usd, m.return_id
    from public.inventory_movements m, first_refund fr
    where m.return_id = fr.return_id
    order by m.product_id, m.stock_before$$,
  $$select * from (values
    ('14800000-0000-0000-0000-000000000001'::uuid, 'return', 1, 2, 16.40::numeric, (select return_id from first_refund)),
    ('14800000-0000-0000-0000-000000000001'::uuid, 'return', 1, 3, 16.40::numeric, (select return_id from first_refund)),
    ('14800000-0000-0000-0000-000000000001'::uuid, 'return', 1, 4, 16.40::numeric, (select return_id from first_refund)),
    ('14800000-0000-0000-0000-000000000002'::uuid, 'return', 2, 1, 25.00::numeric, (select return_id from first_refund))
  ) as expected$$,
  'Registra los Movimientos de reintegro con stock_before, precio aplicado y return_id'
);

-- 6. Una devolución sin reemplazo aporta cero Operaciones facturadas y cero Ventas nuevas.
select results_eq(
  $$select
    (select count(*)::integer from sales.billed_operations where business_id = '10000000-0000-0000-0000-000000000001'),
    (select count(*)::integer from public.sales where business_id = '10000000-0000-0000-0000-000000000001'),
    (select count(*)::integer from public.returns where business_id = '10000000-0000-0000-0000-000000000001')$$,
  $$select billed_ops, sales_count, returns_count + 1 from baseline_counts$$,
  'La devolución independiente suma 1 en returns y 0 en Operaciones facturadas y Ventas'
);

-- 7. Editar el catálogo después no altera el histórico persistido ni el reintento idempotente.
reset role;
update public.products
set code = 'REF-ACT-NEW', description = 'Zapato renombrado', price_usd = 99.00
where id = '14800000-0000-0000-0000-000000000001';
set local role authenticated;

select results_eq(
  $$select product_code, product_description, price_usd from public.return_items
    where return_id = (select return_id from first_refund)
      and product_id = '14800000-0000-0000-0000-000000000001'
    limit 1$$,
  $$values ('REF-ACT'::text, 'Zapato activo'::text, 16.40::numeric)$$,
  'Conserva código, descripción y precio históricos aunque se edite el catálogo'
);

select results_eq(
  $$select * from api.confirm_standalone_refund(
    '10000000-0000-0000-0000-000000000001',
    '14800000-0000-0000-0000-000000000200',
    '[
      {"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.4},
      {"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40},
      {"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40},
      {"product_id":"14800000-0000-0000-0000-000000000002","quantity":2,"price_usd":25}
    ]',
    91.2345,
    'Cliente devolvió sin factura'
  )$$,
  $$select * from first_refund$$,
  'El reintento con la misma clave devuelve el comprobante original sin duplicar efectos'
);

select results_eq(
  $$select stock from public.products where id in ('14800000-0000-0000-0000-000000000001', '14800000-0000-0000-0000-000000000002') order by id$$,
  $$values (5), (3)$$,
  'El reintento no duplica existencias'
);

select is(
  (select count(*)::integer from public.inventory_movements where return_id = (select return_id from first_refund)),
  4,
  'El reintento no duplica Movimientos'
);

select throws_ok(
  $$select * from api.confirm_standalone_refund(
    '10000000-0000-0000-0000-000000000001',
    '14800000-0000-0000-0000-000000000200',
    '[{"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}]',
    91.2345,
    'Otro contenido'
  )$$,
  'P0001',
  'La clave de confirmación ya se usó con otra Devolución.',
  'Rechaza reutilizar la misma clave de confirmación con contenido distinto'
);

-- 8. Revocar acceso o permiso antes del reintento impide devolver el resultado.
reset role;
update public.users set is_active = false where id = 'a0000000-0000-0000-0000-000000000001';
set local role authenticated;

select throws_ok(
  $$select * from api.confirm_standalone_refund(
    '10000000-0000-0000-0000-000000000001',
    '14800000-0000-0000-0000-000000000200',
    '[
      {"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40},
      {"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40},
      {"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40},
      {"product_id":"14800000-0000-0000-0000-000000000002","quantity":2,"price_usd":25.00}
    ]',
    91.2345,
    'Cliente devolvió sin factura'
  )$$,
  'P0001',
  'Rol sin permisos operativos',
  'El reintento vuelve a comprobar la autorización vigente antes de responder'
);

-- 9. Paridad agrupado vs separado: 3 pares de $16.40 a 91.2345 Bs/USD = $49.20 y Bs 4488.74.
reset role;
update public.users set is_active = true where id = 'a0000000-0000-0000-0000-000000000001';
set local role authenticated;

create temp table grouped_refund on commit drop as
select * from api.confirm_standalone_refund(
  '10000000-0000-0000-0000-000000000001',
  '14800000-0000-0000-0000-000000000201',
  '[{"product_id":"14800000-0000-0000-0000-000000000001","quantity":3,"price_usd":16.40}]',
  91.2345
);

create temp table split_refund on commit drop as
select * from api.confirm_standalone_refund(
  '10000000-0000-0000-0000-000000000001',
  '14800000-0000-0000-0000-000000000202',
  '[
    {"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40},
    {"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40},
    {"product_id":"14800000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}
  ]',
  91.2345
);

select results_eq(
  $$select g.credit_usd, g.credit_ves, g.difference_usd, g.difference_ves,
           s.credit_usd, s.credit_ves, s.difference_usd, s.difference_ves
    from grouped_refund g cross join split_refund s$$,
  $$values (49.20::numeric, 4488.74::numeric, -49.20::numeric, -4488.74::numeric,
            49.20::numeric, 4488.74::numeric, -49.20::numeric, -4488.74::numeric)$$,
  'Tres pares de $16.40 a 91.2345 Bs/USD registran $49.20 y Bs 4488.74 juntos o separados'
);

select is(
  (select array_agg((line->>'price_ves')::numeric order by ord)
   from split_refund, jsonb_array_elements(returned_items) with ordinality as u(line, ord)),
  array[1496.25, 1496.25, 1496.24]::numeric[],
  'Distribuye céntimos residuales en renglones unitarios separados para conservar Bs 4488.74'
);

select ok(
  (select g.return_id <> s.return_id from grouped_refund g cross join split_refund s),
  'Dos confirmaciones distintas generan devoluciones distintas'
);

select * from finish();

rollback;
