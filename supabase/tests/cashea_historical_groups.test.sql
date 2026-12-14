begin;
select plan(7);

select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
insert into public.businesses (id, name, slug, is_active)
values ('8b000000-0000-0000-0000-000000000001', 'Grupos', 'prueba-grupos', true);
insert into public.user_business_access (user_id, business_id)
values (auth.uid(), '8b000000-0000-0000-0000-000000000001');
insert into public.products (id, business_id, code, description, stock, price_usd, active)
values ('8b000000-0000-0000-0000-000000000002', '8b000000-0000-0000-0000-000000000001',
        'HIST', 'Producto de prueba', 10, 67, true);
insert into public.sales (id, business_id, user_id, date)
values ('8b000000-0000-0000-0000-000000000003', '8b000000-0000-0000-0000-000000000001', auth.uid(), current_date - 5);
insert into public.transactions (business_id, sale_id, product_id, user_id, date, quantity, price_usd, price_ves, exchange_rate)
select business_id, id, '8b000000-0000-0000-0000-000000000002', user_id, date, 1, 67, 670, 10
from public.sales where id = '8b000000-0000-0000-0000-000000000003';

create function pg_temp.add_order(n text, amount numeric, ticket uuid default null) returns void language sql as $$
  insert into public.cashea_orders (
    business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
    total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, expected_net_usd, created_by
  ) values (
    '8b000000-0000-0000-0000-000000000001', ticket, current_date - 5, 10, n, 'Sin factura',
    amount, amount * 0.6, amount * 0.4, 4, 4,
    private.cashea_expected_net(amount, amount * 0.4, 4, 4, 16, 2, 0), auth.uid()
  );
$$;
select throws_ok($$select pg_temp.add_order('H-1', 38)$$, 'P0001',
  'La orden sin venta individual requiere un grupo histórico registrado', 'La excepción requiere respaldo');
insert into private.cashea_historical_groups (business_id, sale_date, order_numbers, ticket_ids, source_sha256, evidence)
select business_id, date, array['H-1', 'H-2'], array[id], repeat('a',64), 'Iniciales redondeadas'
from public.sales where id = '8b000000-0000-0000-0000-000000000003';
select pg_temp.add_order('H-1', 38);
select pg_temp.add_order('H-2', 73);
select throws_ok($$select pg_temp.add_order('H-3', 67, '8b000000-0000-0000-0000-000000000003')$$,
  'P0001', 'Esta venta ya contiene iniciales de un grupo histórico Cashea', 'Impide reutilizar el ticket');
select throws_ok($$update public.cashea_orders set invoice_number = 'otra' where order_number = 'H-1'$$,
  'P0001', 'La orden pertenece a un grupo histórico. Revisa el grupo completo antes de corregirla.',
  'Impide cambiar una orden histórica por separado');
create temporary view summary as select * from private.get_sales_period_summary(
  '8b000000-0000-0000-0000-000000000001', current_date - 5, current_date - 5);
select is((select net_usd from summary), 67::numeric, 'Conserva la inicial redondeada una sola vez');
select is((select total_usd from summary), 111.40, 'Incluye ambas financiaciones en la facturación');
select is((select cashea_receivable_ves from summary), 444::numeric, 'Calcula el crédito a la tasa original');
select is((select net_ves from private.get_unclosed_cash_close_days('8b000000-0000-0000-0000-000000000001')),
          670::numeric, 'El día por cerrar conserva la misma caja');
select * from finish();
rollback;
