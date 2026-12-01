create table public.cashea_order_deposit_reversals (
  business_id uuid not null,
  order_id uuid not null,
  deposit_id uuid not null,
  collected_at timestamptz not null,
  primary key (business_id, order_id, deposit_id),
  constraint cashea_order_deposit_reversals_order_fkey
    foreign key (business_id, order_id) references public.cashea_orders(business_id, id) on delete restrict,
  constraint cashea_order_deposit_reversals_deposit_fkey
    foreign key (business_id, deposit_id) references public.cashea_deposits(business_id, id) on delete restrict
);

create index cashea_order_deposit_reversals_deposit_idx
  on public.cashea_order_deposit_reversals (business_id, deposit_id);

alter table public.cashea_order_deposit_reversals enable row level security;

create policy cashea_order_deposit_reversals_select
on public.cashea_order_deposit_reversals
for select to authenticated
using (private.has_business_access(business_id));

revoke all on table public.cashea_order_deposit_reversals from public, anon, authenticated;
grant select on table public.cashea_order_deposit_reversals to authenticated;
grant all on table public.cashea_order_deposit_reversals to service_role;

-- La reversión desvincula la orden del depósito vigente. Guarda el cobro
-- original en la misma transacción y deja la fecha y nota en el depósito.
create function private.remember_cashea_order_deposit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.cashea_order_deposit_reversals (business_id, order_id, deposit_id, collected_at)
  values (old.business_id, old.id, old.deposit_id, old.collected_at);
  return null;
end;
$$;

create trigger remember_cashea_order_deposit
after update on public.cashea_orders
for each row
when (old.status = 'collected' and new.status = 'pending')
execute function private.remember_cashea_order_deposit();
