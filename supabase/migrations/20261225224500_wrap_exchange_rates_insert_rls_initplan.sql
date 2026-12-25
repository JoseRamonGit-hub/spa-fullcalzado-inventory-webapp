-- Envolver private.has_permission en InitPlan dentro de exchange_rates_insert (docs/rbac.md).

drop policy if exists "exchange_rates_insert" on public.exchange_rates;

create policy "exchange_rates_insert"
  on public.exchange_rates
  for insert
  to authenticated
  with check (
    (select private.has_permission('operations.use'))
    and private.can_write_business(business_id)
    and (select auth.uid()) is not null
    and updated_by = (select auth.uid())
  );
