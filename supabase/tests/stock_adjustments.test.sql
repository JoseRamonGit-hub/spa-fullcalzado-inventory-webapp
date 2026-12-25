begin;
select no_plan();
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
set local role authenticated;

create temporary table original_entry as
select * from api.confirm_inventory_entry('10000000-0000-0000-0000-000000000001', gen_random_uuid(),
  '[{"code":"COUNT-141","description":"Bota","price_usd":15,"quantity":8}]');

reset role;
update public.inventory_movements set date = (now() at time zone 'America/Caracas')::date - 35,
  created_at = now() - interval '35 days'
where id = (select (lines->0->>'movement_id')::uuid from original_entry);
set local role authenticated;

create temporary table adjustment as
select a.* from original_entry e cross join lateral api.adjust_product_stock(
  e.business_id, '14100000-0000-0000-0000-000000000001', (e.lines->0->>'product_id')::uuid,
  8, 3, '  Conteo de cierre  ') a;

select ok((select a.business_id = e.business_id and a.product_id = (e.lines->0->>'product_id')::uuid
  and a.user_id = auth.uid() and a.created_at is not null and a.stock_before = 8 and a.stock_after = 3
  and a.quantity = -5 and a.reason = 'Conteo de cierre' from adjustment a, original_entry e),
  'El ajuste devuelve responsable, momento, motivo y saldos confirmados');

select results_eq(
  $$select h.id, h.stock_before, h.quantity, h.user_id, h.created_at, h.adjustment_reason
    from adjustment a cross join lateral api.get_product_history(a.business_id, a.product_id) h
    where h.type = 'edit'$$,
  $$select movement_id, 8, -5, user_id, created_at, 'Conteo de cierre'::text from adjustment$$,
  'El Historial explica el saldo con un único ajuste');

select results_eq(
  $$select d.lines from original_entry e cross join lateral
    api.get_inventory_entry(e.business_id, (e.lines->0->>'movement_id')::uuid) d$$,
  $$select lines from original_entry$$, 'La Entrada conserva su Movimiento y sus cantidades');

select results_eq(
  $$select s.alert_type, s.stock, s.stagnant_days from adjustment a cross join lateral
    api.get_product_stock_alerts(a.business_id, null) s
    where s.product_id = a.product_id and s.business_id = a.business_id order by s.alert_type$$,
  $$values ('low_stock', 3, null::integer), ('stagnant', 3, 34)$$,
  'El ajuste activa Stock bajo sin reiniciar el plazo de Producto estancado');

select * from api.adjust_product_stock(
  (select business_id from adjustment), gen_random_uuid(), (select product_id from adjustment),
  3, 8, 'Segundo conteo');

select results_eq(
  $$select r.* from adjustment a cross join lateral api.adjust_product_stock(a.business_id,
    '14100000-0000-0000-0000-000000000001', a.product_id, 8, 3, 'Conteo de cierre') r$$,
  $$select * from adjustment$$,
  'Una respuesta perdida se recupera incluso si el saldo volvió al original');
select throws_ok(
  format('select api.adjust_product_stock(%L,%L,%L,8,3,%L)', business_id,
    '14100000-0000-0000-0000-000000000001', product_id, 'Otro motivo'),
  'P0001', 'La clave de confirmación ya se usó con otro ajuste.', 'La clave no admite otro motivo')
from adjustment;
select throws_ok(
  format('select api.adjust_product_stock(%L,gen_random_uuid(),%L,8,-1,%L)', business_id, product_id, reason),
  '22023', 'Las existencias no pueden ser negativas', 'Rechaza un saldo negativo') from adjustment;
select throws_ok(
  format('select api.adjust_product_stock(%L,gen_random_uuid(),%L,3,1,%L)', business_id, product_id, reason),
  '40001', null, 'Rechaza un saldo desactualizado') from adjustment;
select throws_ok(
  format('select api.adjust_product_stock(%L,gen_random_uuid(),%L,8,2,%L)',
    '10000000-0000-0000-0000-000000000002', product_id, reason),
  'P0001', 'Producto no encontrado', 'No aplica la variación en otro Negocio') from adjustment;

select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
select throws_ok(
  format('select api.adjust_product_stock(%L,gen_random_uuid(),%L,8,2,%L)', business_id, product_id, reason),
  'P0001', 'Solo un administrador puede ajustar existencias', 'El empleado no puede ajustar') from adjustment;

select results_eq(
  $$select m.type::text, m.stock_before, m.quantity, p.stock
    from adjustment a join api.entry_products p on p.id = a.product_id
    join public.inventory_movements m on m.product_id = p.id and m.business_id = p.business_id
    order by m.stock_before$$,
  $$values ('entry',0,8,8), ('edit',3,5,8), ('edit',8,-5,8)$$,
  'Los reintentos y rechazos no alteran el saldo ni duplican Movimientos');

reset role;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
set local role authenticated;
select public.create_sale(business_id, jsonb_build_array(jsonb_build_object(
  'product_id', product_id, 'quantity', 2, 'price_usd', 15, 'price_ves', 600)), 40)
from adjustment;
select api.adjust_product_stock(business_id, gen_random_uuid(), product_id, 6, 4, 'Conteo tras Venta')
from adjustment;

select results_eq(
  $$select h.type::text, h.stock_before, h.quantity from adjustment a
    cross join lateral api.get_product_history(a.business_id, a.product_id) h$$,
  $$values ('edit',6,-2), ('exit',8,2), ('edit',3,5), ('edit',8,-5)$$,
  'Con el mismo inicio de transacción el Historial respeta el orden ajuste, Venta, ajuste');
select ok((select count(distinct m.created_at) = 4
    and bool_and(m.date + m.time = (m.created_at at time zone 'America/Caracas'))
  from adjustment a join public.inventory_movements m
    on m.business_id = a.business_id and m.product_id = a.product_id
  where m.type in ('edit', 'exit')), 'Los Movimientos tienen instantes distintos y hora local coherente');

select results_eq(
  $$select s.stock, s.is_low_stock, s.is_stagnant, s.stagnant_days, s.last_sale_at is not null
    from adjustment a cross join lateral api.get_product_stock_status(a.business_id, a.product_id) s$$,
  $$values (4, false, false, 0, true)$$,
  'La Venta reinicia el plazo y al quedar cuatro unidades la ficha no muestra alertas');

reset role;
update public.users set is_active = false where id = auth.uid();
set local role authenticated;
select throws_ok(
  format('select api.adjust_product_stock(%L,%L,%L,8,3,%L)', business_id,
    '14100000-0000-0000-0000-000000000001', product_id, reason),
  'P0001', 'Rol sin permisos operativos', 'Revalida el acceso antes de recuperar un ajuste') from adjustment;

reset role;
select ok(
  not has_function_privilege('anon', 'api.adjust_product_stock(uuid,uuid,uuid,integer,integer,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'inventory.adjust_product_stock(uuid,uuid,uuid,integer,integer,text)', 'EXECUTE')
  and not has_table_privilege('authenticated', 'inventory.stock_adjustment_requests', 'SELECT,INSERT,UPDATE,DELETE'),
  'Confirmación autenticada sin acceso directo a las claves');
select * from finish();
rollback;
