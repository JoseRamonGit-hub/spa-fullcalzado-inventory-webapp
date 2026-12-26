-- Cambio ordinario atómico: diferencias, permisos, rollback total, productos inactivos,
-- identidad de Cambio, Operación facturada sin Venta nueva, crédito único en caja e idempotencia (#149).

begin;

select no_plan();

-- 1. Superficie de privilegios en api y returns.
select ok(
  not has_function_privilege('anon', 'api.confirm_exchange(uuid,uuid,jsonb,jsonb,numeric,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'returns.confirm_exchange(uuid,uuid,jsonb,jsonb,numeric,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'api.confirm_exchange(uuid,uuid,jsonb,jsonb,numeric,text)', 'EXECUTE'),
  'La confirmación de cambios ordinarios requiere autenticación'
);

-- Preparar productos de prueba en Full Calzado (...0001) y Estilos (...0002), incluido un Producto inactivo con stock.
select set_config('app.suppress_log_entry', 'true', true);

insert into public.products (id, business_id, code, description, price_usd, stock, active)
values
  ('14900000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'EXC-ACT', 'Zapato cambio activo', 16.40, 3, true),
  ('14900000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'EXC-INA', 'Zapato cambio inactivo', 60.00, 2, false),
  ('14900000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'EXC-LOW', 'Zapato stock limitado', 49.20, 1, true),
  ('14900000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000002', 'EXC-OTR', 'Zapato otra tienda', 30.00, 5, true);

select set_config('app.suppress_log_entry', 'false', true);

create temp table baseline_counts on commit drop as
select
  (select count(*)::integer from sales.billed_operations where business_id = '10000000-0000-0000-0000-000000000001') as billed_ops,
  (select count(*)::integer from public.sales where business_id = '10000000-0000-0000-0000-000000000001') as sales_count,
  (select count(*)::integer from public.returns where business_id = '10000000-0000-0000-0000-000000000001') as returns_count,
  (select count(*)::integer from public.transactions where business_id = '10000000-0000-0000-0000-000000000001') as tx_count;

grant select on baseline_counts to authenticated;

set local role authenticated;

-- 2. Sin sesión autenticada.
select throws_ok(
  $$select * from api.confirm_exchange(
    '10000000-0000-0000-0000-000000000001',
    '14900000-0000-0000-0000-000000000100',
    '[{"product_id":"14900000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}]',
    '[{"product_id":"14900000-0000-0000-0000-000000000002","quantity":1,"price_usd":60.00}]',
    91.2345
  )$$,
  'P0001',
  'Usuario no autenticado',
  'Rechaza el Cambio sin identidad autenticada'
);

-- 3. Empleado (solo operations.use): puede confirmar diferencia positiva y Cambio exacto, pero NO saldo a favor.
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

-- 3a. Saldo a favor del cliente (diferencia negativa) bloqueado sin returns.refund.
select throws_ok(
  $$select * from api.confirm_exchange(
    '10000000-0000-0000-0000-000000000001',
    '14900000-0000-0000-0000-000000000101',
    '[{"product_id":"14900000-0000-0000-0000-000000000002","quantity":1,"price_usd":60.00}]',
    '[{"product_id":"14900000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}]',
    91.2345,
    'Saldo a favor empleado'
  )$$,
  'P0001',
  'Solo un administrador puede procesar cambios con saldo a favor',
  'Empleado sin returns.refund no puede confirmar un Cambio con saldo a favor'
);

-- 3b. Validaciones y rollback total: stock insuficiente, renglón ajeno y campos no admitidos (como surcharge).
select throws_ok(
  $$select * from api.confirm_exchange(
    '10000000-0000-0000-0000-000000000001',
    '14900000-0000-0000-0000-000000000102',
    '[{"product_id":"14900000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}]',
    '[
      {"product_id":"14900000-0000-0000-0000-000000000002","quantity":1,"price_usd":60.00},
      {"product_id":"14900000-0000-0000-0000-000000000003","quantity":2,"price_usd":49.20}
    ]',
    91.2345
  )$$,
  'P0001',
  'Existencia insuficiente para el producto EXC-LOW',
  'Si falta stock en un renglón de salida se revierte todo el Cambio'
);

select throws_ok(
  $$select * from api.confirm_exchange(
    '10000000-0000-0000-0000-000000000001',
    '14900000-0000-0000-0000-000000000103',
    '[{"product_id":"14900000-0000-0000-0000-000000000004","quantity":1,"price_usd":30.00}]',
    '[{"product_id":"14900000-0000-0000-0000-000000000002","quantity":1,"price_usd":60.00}]',
    91.2345
  )$$,
  'P0001',
  'Renglón 1 de entrada: Producto devuelto inexistente o perteneciente a otro negocio.',
  'Rechaza un producto devuelto perteneciente a otro negocio'
);

select throws_ok(
  $$select * from api.confirm_exchange(
    '10000000-0000-0000-0000-000000000001',
    '14900000-0000-0000-0000-000000000104',
    '[{"product_id":"14900000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}]',
    '[{"product_id":"14900000-0000-0000-0000-000000000004","quantity":1,"price_usd":30.00}]',
    91.2345
  )$$,
  'P0001',
  'Renglón 1 de salida: Producto de cambio inexistente o perteneciente a otro negocio.',
  'Rechaza un producto de salida perteneciente a otro negocio'
);

select throws_ok(
  $$select * from api.confirm_exchange(
    '10000000-0000-0000-0000-000000000001',
    '14900000-0000-0000-0000-000000000105',
    '[{"product_id":"14900000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}]',
    '[{"product_id":"14900000-0000-0000-0000-000000000002","quantity":1,"price_usd":60.00,"surcharge_usd":5}]',
    91.2345
  )$$,
  'P0001',
  'Renglón 1 de salida: El renglón contiene campos no admitidos.',
  'Rechaza campos de recargo u otros campos no admitidos en un Cambio'
);

select throws_ok(
  $$select * from api.confirm_exchange(
    '10000000-0000-0000-0000-000000000001',
    '14900000-0000-0000-0000-000000000106',
    '[{"product_id":"14900000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}]',
    '[]',
    91.2345
  )$$,
  'P0001',
  'Debe indicar al menos un producto de salida para el Cambio.',
  'Exige al menos un producto de salida en un Cambio'
);

select results_eq(
  $$select stock from public.products where id in (
    '14900000-0000-0000-0000-000000000001',
    '14900000-0000-0000-0000-000000000002',
    '14900000-0000-0000-0000-000000000003'
  ) order by id$$,
  $$values (3), (2), (1)$$,
  'Los rechazos y rollbacks no dejan efectos parciales en el stock'
);

select results_eq(
  $$select
    (select count(*)::integer from public.returns where business_id = '10000000-0000-0000-0000-000000000001'),
    (select count(*)::integer from public.transactions where business_id = '10000000-0000-0000-0000-000000000001')$$,
  $$select returns_count, tx_count from baseline_counts$$,
  'Los rechazos no crean filas parciales en returns ni en transactions'
);

-- 4. Diferencia positiva (Cliente paga) por Empleado entregando Producto inactivo con stock disponible.
create temp table pos_exchange on commit drop as
select *
from api.confirm_exchange(
  '10000000-0000-0000-0000-000000000001',
  '14900000-0000-0000-0000-000000000201',
  '[
    {"product_id":"14900000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40},
    {"product_id":"14900000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40},
    {"product_id":"14900000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}
  ]',
  '[
    {"product_id":"14900000-0000-0000-0000-000000000002","quantity":1,"price_usd":60.00}
  ]',
  91.2345,
  '  Cambio por talla mayor  '
);

select ok(
  (select
    return_id is not null
    and business_id = '10000000-0000-0000-0000-000000000001'
    and user_id = auth.uid()
    and type = 'exchange'
    and credit_usd = 49.20
    and credit_ves = 4488.74
    and new_purchase_usd = 60.00
    and new_purchase_ves = 5474.07
    and difference_usd = 10.80
    and difference_ves = 985.33
    and exchange_rate = 91.2345
    and notes = 'Cambio por talla mayor'
    and origin_sale_id is null
    and origin_cashea_order_id is null
    and replacement_sale_id is null
    and jsonb_array_length(returned_items) = 3
    and jsonb_array_length(exchange_items) = 1
    and exchange_items->0 @> '{"line_number":1,"product_code":"EXC-INA","product_description":"Zapato cambio inactivo","quantity":1,"price_usd":60.00,"total_usd":60.00,"total_ves":5474.07}'
  from pos_exchange),
  'Confirma Cambio con diferencia positiva y entrega Producto inactivo disponible con precisión ADR 0008'
);

select results_eq(
  $$select stock, active from public.products where id in (
    '14900000-0000-0000-0000-000000000001',
    '14900000-0000-0000-0000-000000000002'
  ) order by id$$,
  $$values (6, true), (1, false)$$,
  'Actualiza existencias de entrada y salida sin reactivar el Producto inactivo'
);

-- 5. Salidas con identidad propia de Cambio: 1 Operación facturada (sin recargo) y 0 Ventas nuevas.
select results_eq(
  $$select
    (select count(*)::integer from sales.billed_operations where business_id = '10000000-0000-0000-0000-000000000001'),
    (select count(*)::integer from public.sales where business_id = '10000000-0000-0000-0000-000000000001'),
    (select count(*)::integer from public.returns where business_id = '10000000-0000-0000-0000-000000000001')$$,
  $$select billed_ops + 1, sales_count, returns_count + 1 from baseline_counts$$,
  'El Cambio aporta 1 Operación facturada, 0 Ventas nuevas y 1 registro en returns'
);

select results_eq(
  $$select operation_kind, counts_as_sale, sale_id is null, return_id, total_usd, total_ves, surcharge_usd, surcharge_ves
    from api.billed_operations
    where return_id = (select return_id from pos_exchange)$$,
  $$select 'exchange'::text, false, true, return_id, 60.00::numeric, 5474.07::numeric, 0.00::numeric, 0.00::numeric
    from pos_exchange$$,
  'api.billed_operations proyecta el Cambio con identidad propia, Nueva compra exacta y recargo 0'
);

select is(
  (select count(*)::integer from api.sales where business_id = '10000000-0000-0000-0000-000000000001'
    and id like '%' || (select return_id::text from pos_exchange) || '%'),
  0,
  'Las salidas por Cambio no aparecen como Ventas en api.sales'
);

-- 6. Cambio exacto (diferencia = 0) por Empleado devolviendo y entregando el mismo día.
create temp table exact_exchange on commit drop as
select *
from api.confirm_exchange(
  '10000000-0000-0000-0000-000000000001',
  '14900000-0000-0000-0000-000000000202',
  '[{"product_id":"14900000-0000-0000-0000-000000000001","quantity":3,"price_usd":16.40}]',
  '[{"product_id":"14900000-0000-0000-0000-000000000003","quantity":1,"price_usd":49.20}]',
  91.2345,
  'Cambio exacto'
);

select ok(
  (select
    type = 'exchange'
    and credit_usd = 49.20
    and credit_ves = 4488.74
    and new_purchase_usd = 49.20
    and new_purchase_ves = 4488.74
    and difference_usd = 0.00
    and difference_ves = 0.00
  from exact_exchange),
  'Empleado confirma Cambio exacto con diferencia 0 en USD y Bs'
);

-- 7. Diferencia negativa (saldo a favor / Tienda devuelve) por Administrador con returns.refund.
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

create temp table neg_exchange on commit drop as
select *
from api.confirm_exchange(
  '10000000-0000-0000-0000-000000000001',
  '14900000-0000-0000-0000-000000000203',
  '[{"product_id":"14900000-0000-0000-0000-000000000002","quantity":1,"price_usd":60.00}]',
  '[
    {"product_id":"14900000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40},
    {"product_id":"14900000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40},
    {"product_id":"14900000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}
  ]',
  91.2345,
  'Cambio con saldo a favor'
);

select ok(
  (select
    type = 'exchange'
    and credit_usd = 60.00
    and credit_ves = 5474.07
    and new_purchase_usd = 49.20
    and new_purchase_ves = 4488.74
    and difference_usd = -10.80
    and difference_ves = -985.33
    and jsonb_array_length(exchange_items) = 3
  from neg_exchange),
  'Administrador confirma Cambio con saldo a favor y distribución exacta de bolívares'
);

select is(
  (select sum((line->>'total_ves')::numeric) from neg_exchange, jsonb_array_elements(exchange_items) as line),
  4488.74::numeric,
  'La suma de total_ves de las salidas por Cambio iguala exactamente la Nueva compra en bolívares'
);

-- 8. En caja se descuenta el crédito una sola vez (suma de 3 cambios: +10.80 + 0.00 - 10.80 = 0.00).
-- Aislamos la comprobación en Estilos (...0002) que empieza sin operaciones de hoy.
create temp table store2_exchange on commit drop as
select *
from api.confirm_exchange(
  '10000000-0000-0000-0000-000000000002',
  '14900000-0000-0000-0000-000000000204',
  '[{"product_id":"14900000-0000-0000-0000-000000000004","quantity":1,"price_usd":30.00}]',
  '[{"product_id":"14900000-0000-0000-0000-000000000004","quantity":2,"price_usd":30.00}]',
  91.2345,
  'Cambio mismo producto'
);

select results_eq(
  $$select sales_count, total_usd, total_ves, total_returns_usd, total_returns_ves, net_usd, net_ves
    from api.get_sales_summary(
      '10000000-0000-0000-0000-000000000002',
      (now() at time zone 'America/Caracas')::date,
      (now() at time zone 'America/Caracas')::date
    )$$,
  $$values (0, 60.00::numeric, 5474.07::numeric, 30.00::numeric, 2737.04::numeric, 30.00::numeric, 2737.03::numeric)$$,
  'api.get_sales_summary descuenta el crédito una sola vez y mantiene sales_count en 0'
);

select results_eq(
  $$select billed_operations, total_usd, total_ves, total_returns, total_returns_usd, total_returns_ves, net_usd, net_ves
    from public.get_cash_close_summary(
      '10000000-0000-0000-0000-000000000002',
      (now() at time zone 'America/Caracas')::date
    )$$,
  $$values (1, 60.00::numeric, 5474.07::numeric, 1, 30.00::numeric, 2737.04::numeric, 30.00::numeric, 2737.03::numeric)$$,
  'get_cash_close_summary cuenta 1 Operación facturada y descuenta el crédito una sola vez'
);

-- 8b. Mismo instante para reintegro y salida del mismo Producto: salida primero en lista más reciente.
select results_eq(
  $$select type::text, quantity, stock_before
    from api.get_product_history(
      '10000000-0000-0000-0000-000000000002',
      '14900000-0000-0000-0000-000000000004',
      p_show_all => true
    )
    where return_id = (select return_id from store2_exchange)$$,
  $$values ('exit'::text, 2, 6), ('return'::text, 1, 5)$$,
  'Si reintegro y salida comparten instante, el historial muestra primero la salida (más reciente) y luego el reintegro'
);

-- 9. Edición de catálogo posterior no altera los renglones ni el reintento idempotente.
reset role;
update public.products
set code = 'EXC-INA-ED', description = 'Inactivo editado', price_usd = 99.00
where id = '14900000-0000-0000-0000-000000000002';
set local role authenticated;

select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

select results_eq(
  $$select * from api.confirm_exchange(
    '10000000-0000-0000-0000-000000000001',
    '14900000-0000-0000-0000-000000000201',
    '[
      {"product_id":"14900000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.4},
      {"product_id":"14900000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40},
      {"product_id":"14900000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}
    ]',
    '[{"product_id":"14900000-0000-0000-0000-000000000002","quantity":1,"price_usd":60}]',
    91.2345,
    'Cambio por talla mayor'
  )$$,
  $$select * from pos_exchange$$,
  'Reintentar con la misma clave devuelve el comprobante original sin duplicar existencias ni alterar snapshots'
);

-- 10. Clave de confirmación reutilizada con otro contenido o en otra operación se rechaza.
select throws_ok(
  $$select * from api.confirm_exchange(
    '10000000-0000-0000-0000-000000000001',
    '14900000-0000-0000-0000-000000000201',
    '[{"product_id":"14900000-0000-0000-0000-000000000001","quantity":1,"price_usd":16.40}]',
    '[{"product_id":"14900000-0000-0000-0000-000000000002","quantity":1,"price_usd":60.00}]',
    91.2345,
    'Cambio por talla mayor'
  )$$,
  'P0001',
  'La clave de confirmación ya se usó con otro Cambio o Devolución.',
  'Rechaza reutilizar la misma clave de confirmación con contenido distinto'
);

select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

select throws_ok(
  $$select * from api.confirm_standalone_refund(
    '10000000-0000-0000-0000-000000000001',
    '14900000-0000-0000-0000-000000000203',
    '[{"product_id":"14900000-0000-0000-0000-000000000002","quantity":1,"price_usd":60.00}]',
    91.2345
  )$$,
  'P0001',
  'La clave de confirmación ya se usó con otra Devolución.',
  'Rechaza reutilizar una clave de Cambio en confirm_standalone_refund'
);

select * from finish();

rollback;
