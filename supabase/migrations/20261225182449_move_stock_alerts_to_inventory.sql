alter function private.get_product_stock_alerts(uuid, text, integer, date) set schema inventory;

create or replace function api.get_product_stock_alerts(
  p_business_id uuid, p_alert_type text, p_limit integer default null
) returns table (
  alert_type text, alert_rank integer, product_id uuid, business_id uuid, code text,
  description text, stock integer, price_usd numeric, active boolean, created_at timestamptz,
  updated_at timestamptz, stagnant_since date, stagnant_days integer
) language sql stable security invoker set search_path = ''
as $$
  select * from inventory.get_product_stock_alerts(p_business_id, p_alert_type, p_limit)
$$;

create function private.get_product_stock_alerts(
  p_business_id uuid, p_alert_type text default null, p_limit integer default 5, p_anchor_date date default null
) returns table (
  alert_type text, alert_rank integer, product_id uuid, business_id uuid, code text,
  description text, stock integer, price_usd numeric, active boolean, created_at timestamptz,
  updated_at timestamptz, stagnant_since date, stagnant_days integer
) language sql stable security invoker set search_path = ''
as $$
  select * from inventory.get_product_stock_alerts(p_business_id, p_alert_type, p_limit, p_anchor_date)
$$;

revoke all on function private.get_product_stock_alerts(uuid, text, integer, date) from public;
grant execute on function private.get_product_stock_alerts(uuid, text, integer, date) to authenticated, service_role;

drop function api.get_product_stock_status(uuid, uuid);
create function api.get_product_stock_status(p_business_id uuid, p_product_id uuid)
returns table (
  id uuid, business_id uuid, code text, description text, stock integer, price_usd numeric,
  active boolean, created_at timestamptz, updated_at timestamptz, stagnant_since date,
  stagnant_days integer, has_commercial_exit boolean, is_low_stock boolean, is_stagnant boolean,
  last_sale_at timestamptz
) language sql stable security invoker set search_path = ''
as $$
  select s.*, (
    select m.created_at
    from public.inventory_movements m
    where m.business_id = s.business_id and m.product_id = s.id and m.type = 'exit'
      and m.return_id is null
      and not exists (
        select 1 from public.returns r
        where r.business_id = m.business_id and r.replacement_sale_id = m.sale_id
      )
    order by m.created_at desc, m.id desc limit 1
  )
  from inventory.get_product_stock_status(p_business_id, p_product_id, null) s
  where s.id = p_product_id
$$;

revoke all on function api.get_product_stock_status(uuid, uuid) from public;
grant execute on function api.get_product_stock_status(uuid, uuid) to authenticated;
