-- Cierre de caja: las ventas con Cashea aportan al Total producido directamente su inicial cobrada
-- (`paid_today_usd`, y su equivalente en Bs. a la tasa de la orden) en lugar de derivarla como
-- `transactions.total_usd - financed_usd`. Así, cuando el monto enviado a Cashea difiere del precio
-- cargado en inventario (p. ej. recargo o ajuste al pasar por Cashea), la caja cuadra exacto con el
-- dinero recibido y no aparece un descuadre ni un renglón artificial de redondeo/diferencia.
--
-- Además se corrigen en sitio los cierres ya guardados afectados (`total_usd` y `total_ves`) sin
-- modificar `closed_at` ni `closed_by`, de modo que el trigger `archive_cash_close_version` no se
-- dispara y no se registran movimientos adicionales en `cash_close_previous_versions`.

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
      cashea_order.sale_date = p_date
        and (
          cashea_order.status <> 'voided'
          or (
            cashea_order.void_reason = 'customer_return'
            and (cashea_order.voided_at at time zone 'America/Caracas')::date > cashea_order.sale_date
          )
        ) as is_receivable,
      cashea_order.status = 'voided'
        and cashea_order.void_reason = 'customer_return'
        and (cashea_order.voided_at at time zone 'America/Caracas')::date = p_date
        and cashea_order.sale_date < p_date as is_voided_return
    from public.cashea_orders cashea_order
    where cashea_order.business_id = p_business_id
      and (
        cashea_order.sale_date = p_date
        or (cashea_order.status = 'voided' and cashea_order.sale_date < p_date)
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
        + count(distinct transaction_line.return_id) filter (where transaction_line.return_id is not null)
      )::integer as billed_operations,
      count(*)::integer as total_transactions,
      coalesce(sum(transaction_line.quantity), 0)::integer as total_units_sold,
      coalesce(
        sum(transaction_line.total_usd) filter (
          where transaction_line.sale_id is null
            or transaction_line.sale_id not in (select sale_id from cashea_receivable_sales)
        ),
        0
      )::numeric as non_cashea_total_usd,
      coalesce(
        sum(transaction_line.total_ves) filter (
          where transaction_line.sale_id is null
            or transaction_line.sale_id not in (select sale_id from cashea_receivable_sales)
        ),
        0
      )::numeric as non_cashea_total_ves
    from public.transactions transaction_line
    where transaction_line.business_id = p_business_id
      and transaction_line.date = p_date
  ),
  return_summary as (
    select
      count(*)::integer as total_returns,
      coalesce(sum(customer_return.credit_usd), 0)::numeric as total_returns_usd,
      coalesce(sum(customer_return.credit_ves), 0)::numeric as total_returns_ves
    from public.returns customer_return
    where customer_return.business_id = p_business_id
      and customer_return.date = p_date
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

-- Ajuste extraordinario en sitio de los cierres ya guardados afectados: solo actualiza `total_usd` y
-- `total_ves` (sin tocar `closed_at`), por lo que no genera entradas en `cash_close_previous_versions`.
with close_tx_totals as (
  select
    cc.id as cash_close_id,
    coalesce(sum(t.total_usd), 0)::numeric as tx_total_usd,
    coalesce(sum(t.total_ves), 0)::numeric as tx_total_ves
  from public.cash_closes cc
  left join public.transactions t
    on t.business_id = cc.business_id
    and t.date = cc.date
    and (cc.closed_at is null or t.created_at <= cc.closed_at)
  where cc.cashea_receivable_usd is not null
  group by cc.id
),
close_cashea_orders as (
  select
    cc.id as cash_close_id,
    co.financed_usd + co.initial_coupon_usd as receivable_usd,
    round((co.financed_usd + co.initial_coupon_usd) * co.exchange_rate, 2) as receivable_ves,
    (co.paid_today_usd + co.financed_usd + co.initial_coupon_usd) - coalesce(sale_tx.sale_usd, 0) as delta_usd,
    (
      round(co.paid_today_usd * co.exchange_rate, 2)
      + round((co.financed_usd + co.initial_coupon_usd) * co.exchange_rate, 2)
    ) - coalesce(sale_tx.sale_ves, 0) as delta_ves
  from public.cash_closes cc
  join public.cashea_orders co
    on co.business_id = cc.business_id
    and co.sale_date = cc.date
    and (
      co.status <> 'voided'
      or (
        co.void_reason = 'customer_return'
        and (co.voided_at at time zone 'America/Caracas')::date > co.sale_date
      )
      or (cc.closed_at is not null and co.voided_at > cc.closed_at)
    )
    and (
      cc.closed_at is null
      or (
        co.created_at <= cc.closed_at
        and (co.attached_at is null or co.attached_at <= cc.closed_at)
      )
    )
  left join lateral (
    select
      coalesce(sum(t.total_usd), 0)::numeric as sale_usd,
      coalesce(sum(t.total_ves), 0)::numeric as sale_ves
    from public.transactions t
    where t.business_id = co.business_id
      and t.sale_id = co.sale_id
      and t.date = cc.date
      and (cc.closed_at is null or t.created_at <= cc.closed_at)
  ) sale_tx on true
  where cc.cashea_receivable_usd is not null
),
close_adjustments as (
  select
    cc.id as cash_close_id,
    round(
      tx.tx_total_usd
        - cc.total_returns_usd
        - cc.cashea_receivable_usd
        + coalesce(cc.cashea_voided_return_usd, 0),
      2
    ) as old_net_usd,
    round(
      tx.tx_total_ves
        - cc.total_returns_ves
        - cc.cashea_receivable_ves
        + coalesce(cc.cashea_voided_return_ves, 0),
      2
    ) as old_net_ves,
    round(sum(co.receivable_usd), 2) as orders_receivable_usd,
    round(sum(co.receivable_ves), 2) as orders_receivable_ves,
    round(sum(co.delta_usd), 2) as delta_usd,
    round(sum(co.delta_ves), 2) as delta_ves
  from public.cash_closes cc
  join close_tx_totals tx on tx.cash_close_id = cc.id
  join close_cashea_orders co on co.cash_close_id = cc.id
  group by cc.id, tx.tx_total_usd, tx.tx_total_ves
)
update public.cash_closes cc
set
  total_usd = round(cc.total_usd + adj.delta_usd, 2),
  total_ves = round(cc.total_ves + adj.delta_ves, 2)
from close_adjustments adj
where cc.id = adj.cash_close_id
  and adj.orders_receivable_usd = cc.cashea_receivable_usd
  and adj.orders_receivable_ves = cc.cashea_receivable_ves
  and cc.total_usd = adj.old_net_usd
  and cc.total_ves = adj.old_net_ves
  and (adj.delta_usd <> 0 or adj.delta_ves <> 0);
