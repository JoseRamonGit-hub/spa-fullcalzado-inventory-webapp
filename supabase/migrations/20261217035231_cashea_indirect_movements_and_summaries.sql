-- Link inventory_movements to sales so Product History and Movements can surface Cashea context
-- and distinguish Cashea replacement exits, record actual sale/return prices, keep deterministic
-- ordering on same-timestamp return+exit pairs, and expose breakdown totals from get_sales_summary.

alter table public.inventory_movements
  add column if not exists sale_id uuid;

alter table public.inventory_movements
  add constraint inventory_movements_business_sale_fkey
  foreign key (business_id, sale_id)
  references public.sales (business_id, id);

alter table public.inventory_movements
  add constraint inventory_movements_sale_type_check
  check (sale_id is null or (type = 'exit' and return_id is null));

create index if not exists inventory_movements_business_sale_idx
  on public.inventory_movements (business_id, sale_id)
  where sale_id is not null;

create index if not exists cashea_orders_business_sale_idx
  on public.cashea_orders (business_id, sale_id)
  where sale_id is not null;

with ranked_movements as (
  select
    m.id,
    m.business_id,
    m.product_id,
    m.quantity,
    m.user_id,
    m.date,
    m.time,
    m.created_at,
    row_number() over (
      partition by m.business_id, m.product_id, m.quantity, m.user_id, m.date, m.time, m.created_at
      order by m.id
    ) as rn
  from public.inventory_movements m
  where m.type = 'exit'
    and m.sale_id is null
    and m.return_id is null
),
ranked_transactions as (
  select
    t.sale_id,
    t.business_id,
    t.product_id,
    t.quantity,
    t.user_id,
    t.date,
    t.time,
    t.created_at,
    row_number() over (
      partition by t.business_id, t.product_id, t.quantity, t.user_id, t.date, t.time, t.created_at
      order by t.id
    ) as rn
  from public.transactions t
  where t.sale_id is not null
    and t.return_id is null
)
update public.inventory_movements m
set sale_id = rt.sale_id
from ranked_movements rm
join ranked_transactions rt
  on rt.business_id = rm.business_id
  and rt.product_id = rm.product_id
  and rt.quantity = rm.quantity
  and rt.user_id = rm.user_id
  and rt.date = rm.date
  and rt.time = rm.time
  and rt.created_at is not distinct from rm.created_at
  and rt.rn = rm.rn
where m.id = rm.id;

create or replace function private.process_sale_transaction() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products%rowtype;
begin
  select *
  into v_product
  from public.products
  where business_id = new.business_id
    and id = new.product_id
  for update;

  if not found then
    raise exception 'Producto inexistente o perteneciente a otro negocio';
  end if;

  if v_product.stock < new.quantity then
    raise exception 'Existencia insuficiente para el producto %', v_product.code;
  end if;

  update public.products
  set stock = stock - new.quantity,
      updated_at = now()
  where business_id = new.business_id
    and id = new.product_id;

  insert into public.inventory_movements (
    business_id,
    type,
    product_id,
    quantity,
    user_id,
    date,
    time,
    created_at,
    sale_id,
    return_id,
    stock_before,
    price_usd
  )
  values (
    new.business_id,
    'exit',
    new.product_id,
    new.quantity,
    new.user_id,
    new.date,
    new.time,
    new.created_at,
    new.sale_id,
    new.return_id,
    v_product.stock,
    new.price_usd
  );

  return new;
end;
$$;

create or replace function private.process_return_item() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_return public.returns%rowtype;
  v_product public.products%rowtype;
begin
  select *
  into v_return
  from public.returns
  where business_id = new.business_id
    and id = new.return_id;

  if not found then
    raise exception 'Devolución inexistente o perteneciente a otro negocio';
  end if;

  select *
  into v_product
  from public.products
  where business_id = new.business_id
    and id = new.product_id
  for update;

  if not found then
    raise exception 'Producto inexistente o perteneciente a otro negocio';
  end if;

  update public.products
  set stock = stock + new.quantity,
      updated_at = now()
  where business_id = new.business_id
    and id = new.product_id;

  insert into public.inventory_movements (
    business_id,
    type,
    product_id,
    quantity,
    user_id,
    date,
    time,
    created_at,
    return_id,
    stock_before,
    price_usd
  )
  values (
    new.business_id,
    'return',
    new.product_id,
    new.quantity,
    v_return.user_id,
    v_return.date,
    v_return.time,
    now(),
    new.return_id,
    v_product.stock,
    new.price_usd
  );

  return new;
end;
$$;

drop function public.get_product_history(uuid, uuid, date, date, boolean);

create or replace function public.get_product_history(
  p_business_id uuid,
  p_product_id uuid,
  p_start_date date default null,
  p_end_date date default null,
  p_show_all boolean default false
) returns table (
  id uuid,
  business_id uuid,
  product_id uuid,
  user_id uuid,
  type public.movement_types,
  quantity integer,
  date date,
  "time" time without time zone,
  created_at timestamp with time zone,
  sale_id uuid,
  return_id uuid,
  stock_before integer,
  price_usd numeric,
  price_usd_before numeric,
  description_before text,
  adjustment_reason text,
  user_fullname text,
  is_replacement_exit boolean,
  cashea_order_id uuid,
  cashea_order_number text,
  cashea_order_status public.cashea_order_status,
  cashea_order_void_reason public.cashea_void_reason
)
language sql
stable
set search_path = ''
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
    cashea_order.void_reason as cashea_order_void_reason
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

revoke all on function public.get_product_history(uuid, uuid, date, date, boolean) from public;
grant all on function public.get_product_history(uuid, uuid, date, date, boolean) to authenticated;
grant all on function public.get_product_history(uuid, uuid, date, date, boolean) to service_role;

drop function public.get_sales_summary(uuid, date, date);
drop function private.get_sales_summary(uuid, date, date);

create or replace function private.get_sales_summary(
  p_business_id uuid,
  p_from date default null,
  p_to date default null
) returns table (
  sales_count integer,
  total_usd numeric,
  total_ves numeric,
  total_returns_usd numeric,
  total_returns_ves numeric,
  cashea_receivable_usd numeric,
  cashea_receivable_ves numeric,
  cashea_voided_return_usd numeric,
  cashea_voided_return_ves numeric,
  net_usd numeric,
  net_ves numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.business_today();
  v_from date := case when p_from is null and p_to is null then v_today else p_from end;
  v_to date := case when p_from is null and p_to is null then v_today else p_to end;
begin
  return query
  select
    summary.sales_count,
    summary.total_usd,
    summary.total_ves,
    summary.total_returns_usd,
    summary.total_returns_ves,
    summary.cashea_receivable_usd,
    summary.cashea_receivable_ves,
    summary.cashea_voided_return_usd,
    summary.cashea_voided_return_ves,
    summary.net_usd,
    summary.net_ves
  from private.get_sales_period_summary(p_business_id, v_from, v_to) summary;
end;
$$;

revoke all on function private.get_sales_summary(uuid, date, date) from public;
grant all on function private.get_sales_summary(uuid, date, date) to authenticated;
grant all on function private.get_sales_summary(uuid, date, date) to service_role;

create or replace function public.get_sales_summary(
  p_business_id uuid,
  p_from date default null,
  p_to date default null
) returns table (
  sales_count integer,
  total_usd numeric,
  total_ves numeric,
  total_returns_usd numeric,
  total_returns_ves numeric,
  cashea_receivable_usd numeric,
  cashea_receivable_ves numeric,
  cashea_voided_return_usd numeric,
  cashea_voided_return_ves numeric,
  net_usd numeric,
  net_ves numeric
)
language sql
stable
set search_path = ''
as $$
  select * from private.get_sales_summary(p_business_id, p_from, p_to)
$$;

revoke all on function public.get_sales_summary(uuid, date, date) from public;
grant all on function public.get_sales_summary(uuid, date, date) to authenticated;
grant all on function public.get_sales_summary(uuid, date, date) to service_role;
