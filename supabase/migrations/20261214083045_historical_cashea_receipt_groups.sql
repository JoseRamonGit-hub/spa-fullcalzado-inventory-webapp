-- Una venta anterior al módulo podía representar varias iniciales ya cobradas.
-- La carga de estos grupos es administrativa. El cliente solo puede crear
-- órdenes normales por las RPC existentes, que siguen exigiendo una venta.
create table private.cashea_historical_groups (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  sale_date date not null,
  order_numbers text[] not null check (cardinality(order_numbers) > 0),
  ticket_ids uuid[] not null check (cardinality(ticket_ids) > 0),
  source_sha256 text not null check (source_sha256 ~ '^[0-9a-f]{64}$'),
  evidence text not null check (btrim(evidence) <> ''),
  imported_at timestamptz not null default now(),
  unique (business_id, sale_date, source_sha256)
);
alter table private.cashea_historical_groups enable row level security;
revoke all on private.cashea_historical_groups from public, anon, authenticated;

-- NULL significa que la inicial ya está en los renglones de un grupo,
-- sin atribuirle a cada orden una venta o un producto ficticio.
alter table public.cashea_orders alter column sale_id drop not null;
comment on column public.cashea_orders.sale_id is
  'Venta individual. Solo las órdenes de grupos históricos de iniciales ya registradas carecen de venta individual.';

create function private.check_historical_cashea_group() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if old.sale_id is null and (
      new.status = 'voided' or
      (new.business_id, new.sale_id, new.sale_date, new.order_number, new.invoice_number,
       new.total_usd, new.paid_today_usd, new.financed_usd, new.exchange_rate,
       new.coupon_usd, new.initial_coupon_usd)
      is distinct from
      (old.business_id, old.sale_id, old.sale_date, old.order_number, old.invoice_number,
       old.total_usd, old.paid_today_usd, old.financed_usd, old.exchange_rate,
       old.coupon_usd, old.initial_coupon_usd)
    ) then
      raise exception 'La orden pertenece a un grupo histórico. Revisa el grupo completo antes de corregirla.';
    end if;
    if (old.sale_id, old.order_number, old.business_id, old.sale_date)
        is not distinct from (new.sale_id, new.order_number, new.business_id, new.sale_date) then
      return new;
    end if;
  end if;

  if new.sale_id is null then
    if new.status = 'voided' or not exists (
      select 1 from private.cashea_historical_groups g
      where g.business_id = new.business_id and g.sale_date = new.sale_date
        and new.order_number = any(g.order_numbers)
    ) then
      raise exception 'La orden sin venta individual requiere un grupo histórico registrado';
    end if;
  elsif exists (
    select 1 from private.cashea_historical_groups g
    where g.business_id = new.business_id and new.sale_id = any(g.ticket_ids)
  ) then
    raise exception 'Esta venta ya contiene iniciales de un grupo histórico Cashea';
  end if;
  return new;
end;
$$;
revoke all on function private.check_historical_cashea_group() from public, anon, authenticated;
create trigger check_historical_cashea_group before insert or update on public.cashea_orders
for each row execute function private.check_historical_cashea_group();

CREATE OR REPLACE FUNCTION "private"."get_sales_period_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") RETURNS TABLE("sales_count" integer, "billed_operations" integer, "total_transactions" integer, "total_units_sold" integer, "total_usd" numeric, "total_ves" numeric, "total_returns" integer, "total_returns_usd" numeric, "total_returns_ves" numeric, "net_usd" numeric, "net_ves" numeric, "cashea_receivable_usd" numeric, "cashea_receivable_ves" numeric, "cashea_voided_return_usd" numeric, "cashea_voided_return_ves" numeric)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_from date := case when p_from is not null and p_to is not null and p_from > p_to then p_to else p_from end;
  v_to date := case when p_from is not null and p_to is not null and p_from > p_to then p_from else p_to end;
begin
  perform private.require_business_read_access(p_business_id);

  return query
  with cashea_order_line as (
    select
      cashea_order.sale_id,
      -- El ticket de un grupo histórico ya aporta la inicial al total regular.
      case when cashea_order.sale_id is not null then cashea_order.paid_today_usd else 0 end as paid_today_usd,
      case when cashea_order.sale_id is not null
        then round(cashea_order.paid_today_usd * cashea_order.exchange_rate, 2)
        else 0 end as paid_today_ves,
      cashea_order.financed_usd + cashea_order.initial_coupon_usd as receivable_usd,
      round(
        (cashea_order.financed_usd + cashea_order.initial_coupon_usd) * cashea_order.exchange_rate,
        2
      ) as receivable_ves,
      round(
        (cashea_order.financed_usd + cashea_order.initial_coupon_usd)
          * coalesce(cashea_order.void_exchange_rate, cashea_order.exchange_rate),
        2
      ) as voided_return_ves,
      (v_from is null or cashea_order.sale_date >= v_from)
        and (v_to is null or cashea_order.sale_date <= v_to)
        and (
          cashea_order.status <> 'voided'
          or cashea_order.void_reason = 'customer_return'
        ) as is_receivable,
      cashea_order.status = 'voided'
        and cashea_order.void_reason = 'customer_return'
        and (v_from is null or (cashea_order.voided_at at time zone 'America/Caracas')::date >= v_from)
        and (v_to is null or (cashea_order.voided_at at time zone 'America/Caracas')::date <= v_to)
        as is_voided_return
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
      coalesce(sum(transaction_line.total_usd) filter (where crs.sale_id is null), 0)::numeric as non_cashea_total_usd,
      coalesce(sum(transaction_line.total_ves) filter (where crs.sale_id is null), 0)::numeric as non_cashea_total_ves
    from public.transactions transaction_line
    left join cashea_receivable_sales crs on crs.sale_id = transaction_line.sale_id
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
      coalesce(sum(line.voided_return_ves) filter (where line.is_voided_return), 0)::numeric as cashea_voided_return_ves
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

CREATE OR REPLACE FUNCTION "private"."get_unclosed_cash_close_days"("p_business_id" "uuid") RETURNS TABLE("date" "date", "billed_operations" integer, "total_transactions" integer, "total_units_sold" integer, "total_usd" numeric, "total_ves" numeric, "total_returns" integer, "total_returns_usd" numeric, "total_returns_ves" numeric, "net_usd" numeric, "net_ves" numeric, "cashea_receivable_usd" numeric, "cashea_receivable_ves" numeric, "cashea_voided_return_usd" numeric, "cashea_voided_return_ves" numeric)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_today date := (now() at time zone 'America/Caracas')::date;
begin
  perform private.require_business_read_access(p_business_id);

  return query
  with activity_days as (
    select transaction_line.date
    from public.transactions transaction_line
    where transaction_line.business_id = p_business_id
      and transaction_line.date < v_today

    union

    select customer_return.date
    from public.returns customer_return
    where customer_return.business_id = p_business_id
      and customer_return.date < v_today

    union

    select (cashea_order.voided_at at time zone 'America/Caracas')::date as date
    from public.cashea_orders cashea_order
    where cashea_order.business_id = p_business_id
      and cashea_order.status = 'voided'
      and cashea_order.void_reason = 'customer_return'
      and (cashea_order.voided_at at time zone 'America/Caracas')::date < v_today
  ),
  unclosed_days as (
    select activity_day.date
    from activity_days activity_day
    where not exists (
      select 1
      from public.cash_closes cash_close
      where cash_close.business_id = p_business_id
        and cash_close.date = activity_day.date
    )
  ),
  cashea_receivable_lines as (
    select
      cashea_order.sale_date as date,
      cashea_order.sale_id,
      -- El ticket de un grupo histórico ya aporta la inicial al total regular.
      case when cashea_order.sale_id is not null then cashea_order.paid_today_usd else 0 end as paid_today_usd,
      case when cashea_order.sale_id is not null
        then round(cashea_order.paid_today_usd * cashea_order.exchange_rate, 2)
        else 0 end as paid_today_ves,
      cashea_order.financed_usd + cashea_order.initial_coupon_usd as receivable_usd,
      round(
        (cashea_order.financed_usd + cashea_order.initial_coupon_usd) * cashea_order.exchange_rate,
        2
      ) as receivable_ves
    from public.cashea_orders cashea_order
    join unclosed_days day on day.date = cashea_order.sale_date
    where cashea_order.business_id = p_business_id
      and (
        cashea_order.status <> 'voided'
        or cashea_order.void_reason = 'customer_return'
      )
  ),
  cashea_receivable_sales as (
    select distinct line.date, line.sale_id
    from cashea_receivable_lines line
  ),
  cashea_receivable_by_day as (
    select
      line.date,
      coalesce(sum(line.paid_today_usd), 0)::numeric as paid_today_usd,
      coalesce(sum(line.paid_today_ves), 0)::numeric as paid_today_ves,
      coalesce(sum(line.receivable_usd), 0)::numeric as receivable_usd,
      coalesce(sum(line.receivable_ves), 0)::numeric as receivable_ves
    from cashea_receivable_lines line
    group by line.date
  ),
  cashea_voided_by_day as (
    select
      (cashea_order.voided_at at time zone 'America/Caracas')::date as date,
      coalesce(sum(cashea_order.financed_usd + cashea_order.initial_coupon_usd), 0)::numeric as voided_return_usd,
      coalesce(
        sum(
          round(
            (cashea_order.financed_usd + cashea_order.initial_coupon_usd)
              * coalesce(cashea_order.void_exchange_rate, cashea_order.exchange_rate),
            2
          )
        ),
        0
      )::numeric as voided_return_ves
    from public.cashea_orders cashea_order
    join unclosed_days day on day.date = (cashea_order.voided_at at time zone 'America/Caracas')::date
    where cashea_order.business_id = p_business_id
      and cashea_order.status = 'voided'
      and cashea_order.void_reason = 'customer_return'
    group by (cashea_order.voided_at at time zone 'America/Caracas')::date
  ),
  tx_by_day as (
    select
      transaction_line.date,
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
      coalesce(sum(transaction_line.total_usd) filter (where crs.sale_id is null), 0)::numeric as non_cashea_total_usd,
      coalesce(sum(transaction_line.total_ves) filter (where crs.sale_id is null), 0)::numeric as non_cashea_total_ves
    from public.transactions transaction_line
    join unclosed_days day on day.date = transaction_line.date
    left join cashea_receivable_sales crs
      on crs.date = transaction_line.date
      and crs.sale_id = transaction_line.sale_id
    where transaction_line.business_id = p_business_id
    group by transaction_line.date
  ),
  returns_by_day as (
    select
      customer_return.date,
      count(*)::integer as total_returns,
      coalesce(sum(customer_return.credit_usd), 0)::numeric as total_returns_usd,
      coalesce(sum(customer_return.credit_ves), 0)::numeric as total_returns_ves
    from public.returns customer_return
    join unclosed_days day on day.date = customer_return.date
    where customer_return.business_id = p_business_id
    group by customer_return.date
  )
  select
    day.date,
    coalesce(tx.billed_operations, 0)::integer,
    coalesce(tx.total_transactions, 0)::integer,
    coalesce(tx.total_units_sold, 0)::integer,
    coalesce(tx.non_cashea_total_usd, 0)
      + coalesce(cr.paid_today_usd, 0)
      + coalesce(cr.receivable_usd, 0) as total_usd,
    coalesce(tx.non_cashea_total_ves, 0)
      + coalesce(cr.paid_today_ves, 0)
      + coalesce(cr.receivable_ves, 0) as total_ves,
    coalesce(ret.total_returns, 0)::integer,
    coalesce(ret.total_returns_usd, 0)::numeric,
    coalesce(ret.total_returns_ves, 0)::numeric,
    coalesce(tx.non_cashea_total_usd, 0)
      + coalesce(cr.paid_today_usd, 0)
      - coalesce(ret.total_returns_usd, 0)
      + coalesce(cv.voided_return_usd, 0) as net_usd,
    coalesce(tx.non_cashea_total_ves, 0)
      + coalesce(cr.paid_today_ves, 0)
      - coalesce(ret.total_returns_ves, 0)
      + coalesce(cv.voided_return_ves, 0) as net_ves,
    coalesce(cr.receivable_usd, 0)::numeric,
    coalesce(cr.receivable_ves, 0)::numeric,
    coalesce(cv.voided_return_usd, 0)::numeric,
    coalesce(cv.voided_return_ves, 0)::numeric
  from unclosed_days day
  left join tx_by_day tx on tx.date = day.date
  left join returns_by_day ret on ret.date = day.date
  left join cashea_receivable_by_day cr on cr.date = day.date
  left join cashea_voided_by_day cv on cv.date = day.date
  order by day.date desc;
end;
$$;
