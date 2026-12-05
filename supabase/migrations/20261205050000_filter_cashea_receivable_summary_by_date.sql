-- Permite filtrar get_cashea_receivable_summary por rango de fecha de venta (p_from, p_to).
-- Sin fechas (valores por defecto null), mantiene el comportamiento global para el dashboard.

drop function public.get_cashea_receivable_summary(uuid);
drop function private.get_cashea_receivable_summary(uuid);

create index cashea_orders_business_pending_sale_date_idx
  on public.cashea_orders (business_id, sale_date)
  where status = 'pending';

create function private.get_cashea_receivable_summary(
  p_business_id uuid,
  p_from date default null,
  p_to date default null
)
returns table (
  financed_usd numeric,
  expected_net_usd numeric,
  orders_count integer,
  oldest_sale_date date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_business_access(p_business_id) then
    raise exception 'Negocio inexistente, inactivo o no autorizado';
  end if;

  return query
  select
    coalesce(sum(cashea_order.financed_usd), 0),
    coalesce(sum(cashea_order.expected_net_usd), 0),
    count(*)::integer,
    min(cashea_order.sale_date)
  from public.cashea_orders cashea_order
  where cashea_order.business_id = p_business_id
    and cashea_order.status = 'pending'
    and (p_from is null or cashea_order.sale_date >= p_from)
    and (p_to is null or cashea_order.sale_date <= p_to);
end;
$$;

create function public.get_cashea_receivable_summary(
  p_business_id uuid,
  p_from date default null,
  p_to date default null
)
returns table (
  financed_usd numeric,
  expected_net_usd numeric,
  orders_count integer,
  oldest_sale_date date
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.get_cashea_receivable_summary(p_business_id, p_from, p_to)
$$;

revoke all on function private.get_cashea_receivable_summary(uuid, date, date)
  from public, anon, authenticated, service_role;
revoke all on function public.get_cashea_receivable_summary(uuid, date, date)
  from public, anon;

grant execute on function private.get_cashea_receivable_summary(uuid, date, date)
  to authenticated, service_role;
grant execute on function public.get_cashea_receivable_summary(uuid, date, date)
  to authenticated, service_role;
