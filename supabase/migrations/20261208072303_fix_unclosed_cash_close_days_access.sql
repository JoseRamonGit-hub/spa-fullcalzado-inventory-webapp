CREATE OR REPLACE FUNCTION "private"."get_unclosed_cash_close_days"("p_business_id" "uuid") RETURNS TABLE(
  "date" "date",
  "billed_operations" integer,
  "total_transactions" integer,
  "total_units_sold" integer,
  "total_usd" numeric,
  "total_ves" numeric,
  "total_returns" integer,
  "total_returns_usd" numeric,
  "total_returns_ves" numeric,
  "net_usd" numeric,
  "net_ves" numeric,
  "cashea_receivable_usd" numeric,
  "cashea_receivable_ves" numeric,
  "cashea_voided_return_usd" numeric,
  "cashea_voided_return_ves" numeric
)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_today date := (now() at time zone 'America/Caracas')::date;
begin
  perform private.require_business_read_access(p_business_id);

  return query
  with unclosed_days as (
    select distinct transaction_line.date
    from public.transactions transaction_line
    where transaction_line.business_id = p_business_id
      and transaction_line.date < v_today
      and not exists (
        select 1
        from public.cash_closes cash_close
        where cash_close.business_id = p_business_id
          and cash_close.date = transaction_line.date
      )
  ),
  cashea_receivable_lines as (
    select
      cashea_order.sale_date as date,
      cashea_order.sale_id,
      cashea_order.paid_today_usd,
      round(cashea_order.paid_today_usd * cashea_order.exchange_rate, 2) as paid_today_ves,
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
        or (
          cashea_order.void_reason = 'customer_return'
          and (cashea_order.voided_at at time zone 'America/Caracas')::date > cashea_order.sale_date
        )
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
        sum(round((cashea_order.financed_usd + cashea_order.initial_coupon_usd) * cashea_order.exchange_rate, 2)),
        0
      )::numeric as voided_return_ves
    from public.cashea_orders cashea_order
    join unclosed_days day on day.date = (cashea_order.voided_at at time zone 'America/Caracas')::date
    where cashea_order.business_id = p_business_id
      and cashea_order.status = 'voided'
      and cashea_order.void_reason = 'customer_return'
      and cashea_order.sale_date < (cashea_order.voided_at at time zone 'America/Caracas')::date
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
