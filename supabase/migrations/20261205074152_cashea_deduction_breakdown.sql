create function private.cashea_advance_discount(financed_usd numeric, advance_fee_pct numeric)
returns numeric
language sql immutable strict
set search_path = ''
as $$
  select round(financed_usd * advance_fee_pct / 100, 2)
$$;

revoke all on function private.cashea_advance_discount(numeric, numeric) from public, anon, authenticated;
grant execute on function private.cashea_advance_discount(numeric, numeric) to service_role;

alter table public.cashea_orders
  add column advance_discount_usd numeric(12,2) generated always as
    (private.cashea_advance_discount(financed_usd, advance_fee_pct)) stored not null;

create or replace function private.cashea_expected_net(
  total_usd numeric, financed_usd numeric, service_fee_pct numeric, advance_fee_pct numeric,
  iva_pct numeric, islr_pct numeric
)
returns numeric
language sql immutable strict
set search_path = ''
as $$
  select financed_usd - advance_fee - service_fee
         - round(service_fee * iva_pct / 100, 2)
         + round(service_fee * islr_pct / 100, 2)
  from (select round(total_usd * service_fee_pct / 100, 2) as service_fee,
               private.cashea_advance_discount(financed_usd, advance_fee_pct) as advance_fee) fees
$$;
