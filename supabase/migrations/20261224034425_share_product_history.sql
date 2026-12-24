create function inventory.get_product_history(
  p_business_id uuid, p_product_id uuid, p_start_date date default null,
  p_end_date date default null, p_show_all boolean default false
) returns table (
  id uuid, business_id uuid, product_id uuid, user_id uuid, type public.movement_types,
  quantity integer, date date, "time" time, created_at timestamptz, sale_id uuid, return_id uuid,
  stock_before integer, price_usd numeric, price_usd_before numeric, description_before text,
  adjustment_reason text, user_fullname text, is_replacement_exit boolean,
  cashea_order_id uuid, cashea_order_number text, cashea_order_status public.cashea_order_status,
  cashea_order_void_reason public.cashea_void_reason, code_before text, code_after text, description_after text
)
language sql stable security invoker set search_path = ''
as $$
  with date_bounds as (
    select
      case
        when p_show_all then null
        else coalesce(p_start_date, (now() at time zone 'America/Caracas')::date - 29)
      end as start_date,
      case
        when p_show_all then null
        else coalesce(p_end_date, (now() at time zone 'America/Caracas')::date)
      end as end_date
  )
  select
    movement.id,
    movement.business_id,
    movement.product_id,
    movement.user_id,
    movement.type,
    movement.quantity,
    movement.date,
    movement.time,
    movement.created_at,
    movement.sale_id,
    movement.return_id,
    movement.stock_before,
    movement.price_usd,
    movement.price_usd_before,
    movement.description_before,
    movement.adjustment_reason,
    movement_user.fullname,
    (
      movement.type = 'exit'
      and movement.sale_id is not null
      and exists (
        select 1
        from public.returns replacement_return
        where replacement_return.business_id = movement.business_id
          and replacement_return.replacement_sale_id = movement.sale_id
      )
    ) as is_replacement_exit,
    cashea_order.id as cashea_order_id,
    cashea_order.order_number as cashea_order_number,
    cashea_order.status as cashea_order_status,
    cashea_order.void_reason as cashea_order_void_reason,
    movement.code_before, movement.code_after, movement.description_after
  from public.inventory_movements movement
  join public.users movement_user on movement_user.id = movement.user_id
  left join public.returns linked_return
    on linked_return.business_id = movement.business_id
    and linked_return.id = movement.return_id
  left join lateral (
    select
      co.id,
      co.order_number,
      co.status,
      co.void_reason
    from public.cashea_orders co
    where co.business_id = movement.business_id
      and (co.status <> 'voided' or co.void_reason = 'customer_return')
      and (
        (movement.sale_id is not null and co.sale_id = movement.sale_id)
        or (
          movement.return_id is not null
          and (
            (linked_return.origin_cashea_order_id is not null and co.id = linked_return.origin_cashea_order_id)
            or (
              linked_return.origin_cashea_order_id is null
              and linked_return.origin_sale_id is not null
              and co.sale_id = linked_return.origin_sale_id
            )
          )
        )
      )
    order by (co.status <> 'voided') desc, co.created_at desc, co.id desc
    limit 1
  ) cashea_order on true
  cross join date_bounds
  where movement.business_id = p_business_id
    and movement.product_id = p_product_id
    and (date_bounds.start_date is null or movement.date >= date_bounds.start_date)
    and (date_bounds.end_date is null or movement.date <= date_bounds.end_date)
  order by
    movement.created_at desc nulls last,
    case
      when movement.type = 'exit' then 0
      when movement.type = 'return' then 1
      else 2
    end asc,
    movement.id desc;
$$;

revoke all on function inventory.get_product_history(uuid, uuid, date, date, boolean) from public, anon;
grant execute on function inventory.get_product_history(uuid, uuid, date, date, boolean) to authenticated, service_role;
grant usage on schema inventory to service_role;

create or replace function api.get_product_history(
  p_business_id uuid, p_product_id uuid, p_start_date date default null,
  p_end_date date default null, p_show_all boolean default false
) returns table (
  id uuid, business_id uuid, product_id uuid, user_id uuid, type public.movement_types,
  quantity integer, date date, "time" time, created_at timestamptz, sale_id uuid, return_id uuid,
  stock_before integer, price_usd numeric, price_usd_before numeric, description_before text,
  adjustment_reason text, user_fullname text, is_replacement_exit boolean,
  cashea_order_id uuid, cashea_order_number text, cashea_order_status public.cashea_order_status,
  cashea_order_void_reason public.cashea_void_reason, code_before text, code_after text, description_after text
)
language sql stable security invoker set search_path = ''
as $$
  select * from inventory.get_product_history($1, $2, $3, $4, $5);
$$;

create or replace function public.get_product_history(
  p_business_id uuid, p_product_id uuid, p_start_date date default null,
  p_end_date date default null, p_show_all boolean default false
) returns table (
  id uuid, business_id uuid, product_id uuid, user_id uuid, type public.movement_types,
  quantity integer, date date, "time" time, created_at timestamptz, sale_id uuid, return_id uuid,
  stock_before integer, price_usd numeric, price_usd_before numeric, description_before text,
  adjustment_reason text, user_fullname text, is_replacement_exit boolean,
  cashea_order_id uuid, cashea_order_number text, cashea_order_status public.cashea_order_status,
  cashea_order_void_reason public.cashea_void_reason
)
language sql stable security invoker set search_path = ''
as $$
  select h.id, h.business_id, h.product_id, h.user_id, h.type, h.quantity, h.date, h.time,
    h.created_at, h.sale_id, h.return_id, h.stock_before, h.price_usd, h.price_usd_before,
    h.description_before, h.adjustment_reason, h.user_fullname, h.is_replacement_exit,
    h.cashea_order_id, h.cashea_order_number, h.cashea_order_status, h.cashea_order_void_reason
  from inventory.get_product_history($1, $2, $3, $4, $5) h;
$$;
