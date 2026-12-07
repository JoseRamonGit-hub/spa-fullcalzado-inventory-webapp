create or replace function private.get_sales_period_summary(
  p_business_id uuid,
  p_from date,
  p_to date
)
returns table (
  sales_count integer,
  billed_operations integer,
  total_transactions integer,
  total_units_sold integer,
  total_usd numeric,
  total_ves numeric,
  total_returns integer,
  total_returns_usd numeric,
  total_returns_ves numeric,
  net_usd numeric,
  net_ves numeric,
  cashea_receivable_usd numeric,
  cashea_receivable_ves numeric,
  cashea_voided_return_usd numeric,
  cashea_voided_return_ves numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from date := case when p_from is not null and p_to is not null and p_from > p_to then p_to else p_from end;
  v_to date := case when p_from is not null and p_to is not null and p_from > p_to then p_from else p_to end;
begin
  perform private.require_business_read_access(p_business_id);

  return query
  with cashea_order_line as (
    select
      cashea_order.sale_id,
      cashea_order.paid_today_usd,
      round(cashea_order.paid_today_usd * cashea_order.exchange_rate, 2) as paid_today_ves,
      cashea_order.financed_usd + cashea_order.initial_coupon_usd as receivable_usd,
      round(
        (cashea_order.financed_usd + cashea_order.initial_coupon_usd) * cashea_order.exchange_rate,
        2
      ) as receivable_ves,
      (v_from is null or cashea_order.sale_date >= v_from)
        and (v_to is null or cashea_order.sale_date <= v_to)
        and (
          cashea_order.status <> 'voided'
          or (
            cashea_order.void_reason = 'customer_return'
            and (cashea_order.voided_at at time zone 'America/Caracas')::date > cashea_order.sale_date
          )
        ) as is_receivable,
      cashea_order.status = 'voided'
        and cashea_order.void_reason = 'customer_return'
        and (v_from is null or (cashea_order.voided_at at time zone 'America/Caracas')::date >= v_from)
        and (v_to is null or (cashea_order.voided_at at time zone 'America/Caracas')::date <= v_to)
        and cashea_order.sale_date < (cashea_order.voided_at at time zone 'America/Caracas')::date as is_voided_return
    from public.cashea_orders cashea_order
    where cashea_order.business_id = p_business_id
      and (
        (
          (v_from is null or cashea_order.sale_date >= v_from)
          and (v_to is null or cashea_order.sale_date <= v_to)
        )
        or (
          cashea_order.status = 'voided'
          and cashea_order.void_reason = 'customer_return'
          and (v_from is null or (cashea_order.voided_at at time zone 'America/Caracas')::date >= v_from)
          and (v_to is null or (cashea_order.voided_at at time zone 'America/Caracas')::date <= v_to)
          and cashea_order.sale_date < (cashea_order.voided_at at time zone 'America/Caracas')::date
        )
      )
  ),
  cashea_receivable_sales as (
    select distinct line.sale_id
    from cashea_order_line line
    where line.is_receivable
  ),
  transaction_summary as (
    select
      (
        count(distinct transaction_line.sale_id) filter (where transaction_line.sale_id is not null)
        + count(*) filter (
          where transaction_line.sale_id is null
            and transaction_line.return_id is null
        )
      )::integer as sales_count,
      (
        count(distinct transaction_line.sale_id) filter (where transaction_line.sale_id is not null)
        + count(*) filter (
          where transaction_line.sale_id is null
            and transaction_line.return_id is null
        )
        + count(distinct transaction_line.return_id) filter (where transaction_line.return_id is not null)
      )::integer as billed_operations,
      count(*)::integer as total_transactions,
      coalesce(sum(transaction_line.quantity), 0)::integer as total_units_sold,
      coalesce(
        sum(transaction_line.total_usd) filter (
          where transaction_line.sale_id is null
            or not exists (
              select 1
              from cashea_receivable_sales crs
              where crs.sale_id = transaction_line.sale_id
            )
        ),
        0
      )::numeric as non_cashea_total_usd,
      coalesce(
        sum(transaction_line.total_ves) filter (
          where transaction_line.sale_id is null
            or not exists (
              select 1
              from cashea_receivable_sales crs
              where crs.sale_id = transaction_line.sale_id
            )
        ),
        0
      )::numeric as non_cashea_total_ves
    from public.transactions transaction_line
    where transaction_line.business_id = p_business_id
      and (v_from is null or transaction_line.date >= v_from)
      and (v_to is null or transaction_line.date <= v_to)
  ),
  return_summary as (
    select
      count(*)::integer as total_returns,
      coalesce(sum(customer_return.credit_usd), 0)::numeric as total_returns_usd,
      coalesce(sum(customer_return.credit_ves), 0)::numeric as total_returns_ves
    from public.returns customer_return
    where customer_return.business_id = p_business_id
      and (v_from is null or customer_return.date >= v_from)
      and (v_to is null or customer_return.date <= v_to)
  ),
  cashea_summary as (
    select
      coalesce(sum(line.paid_today_usd) filter (where line.is_receivable), 0)::numeric as cashea_paid_today_usd,
      coalesce(sum(line.paid_today_ves) filter (where line.is_receivable), 0)::numeric as cashea_paid_today_ves,
      coalesce(sum(line.receivable_usd) filter (where line.is_receivable), 0)::numeric as cashea_receivable_usd,
      coalesce(sum(line.receivable_ves) filter (where line.is_receivable), 0)::numeric as cashea_receivable_ves,
      coalesce(sum(line.receivable_usd) filter (where line.is_voided_return), 0)::numeric as cashea_voided_return_usd,
      coalesce(sum(line.receivable_ves) filter (where line.is_voided_return), 0)::numeric as cashea_voided_return_ves
    from cashea_order_line line
  )
  select
    transaction_summary.sales_count,
    transaction_summary.billed_operations,
    transaction_summary.total_transactions,
    transaction_summary.total_units_sold,
    transaction_summary.non_cashea_total_usd
      + cashea_summary.cashea_paid_today_usd
      + cashea_summary.cashea_receivable_usd as total_usd,
    transaction_summary.non_cashea_total_ves
      + cashea_summary.cashea_paid_today_ves
      + cashea_summary.cashea_receivable_ves as total_ves,
    return_summary.total_returns,
    return_summary.total_returns_usd,
    return_summary.total_returns_ves,
    transaction_summary.non_cashea_total_usd
      + cashea_summary.cashea_paid_today_usd
      - return_summary.total_returns_usd
      + cashea_summary.cashea_voided_return_usd as net_usd,
    transaction_summary.non_cashea_total_ves
      + cashea_summary.cashea_paid_today_ves
      - return_summary.total_returns_ves
      + cashea_summary.cashea_voided_return_ves as net_ves,
    cashea_summary.cashea_receivable_usd,
    cashea_summary.cashea_receivable_ves,
    cashea_summary.cashea_voided_return_usd,
    cashea_summary.cashea_voided_return_ves
  from transaction_summary
  cross join return_summary
  cross join cashea_summary;
end;
$$;

create or replace function private.get_cash_close_summary(
  p_business_id uuid,
  p_date date
)
returns table (
  billed_operations integer,
  total_transactions integer,
  total_units_sold integer,
  total_usd numeric,
  total_ves numeric,
  total_returns integer,
  total_returns_usd numeric,
  total_returns_ves numeric,
  net_usd numeric,
  net_ves numeric,
  cashea_receivable_usd numeric,
  cashea_receivable_ves numeric,
  cashea_voided_return_usd numeric,
  cashea_voided_return_ves numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    summary.billed_operations,
    summary.total_transactions,
    summary.total_units_sold,
    summary.total_usd,
    summary.total_ves,
    summary.total_returns,
    summary.total_returns_usd,
    summary.total_returns_ves,
    summary.net_usd,
    summary.net_ves,
    summary.cashea_receivable_usd,
    summary.cashea_receivable_ves,
    summary.cashea_voided_return_usd,
    summary.cashea_voided_return_ves
  from private.get_sales_period_summary(p_business_id, p_date, p_date) summary
$$;

create or replace function private.get_sales_summary(
  p_business_id uuid,
  p_from date default null,
  p_to date default null
)
returns table (
  sales_count integer,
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
    summary.net_usd,
    summary.net_ves
  from private.get_sales_period_summary(p_business_id, v_from, v_to) summary;
end;
$$;

create or replace function public.get_sales_summary(
  p_business_id uuid,
  p_from date default null,
  p_to date default null
)
returns table (
  sales_count integer,
  net_usd numeric,
  net_ves numeric
)
language sql
stable
set search_path = ''
as $$
  select * from private.get_sales_summary(p_business_id, p_from, p_to)
$$;

revoke all on function private.get_sales_period_summary(uuid, date, date)
  from public, anon, authenticated, service_role;

revoke all on function private.get_sales_summary(uuid, date, date)
  from public, anon;
grant execute on function private.get_sales_summary(uuid, date, date)
  to authenticated, service_role;

revoke all on function public.get_sales_summary(uuid, date, date)
  from public, anon;
grant execute on function public.get_sales_summary(uuid, date, date)
  to authenticated, service_role;
