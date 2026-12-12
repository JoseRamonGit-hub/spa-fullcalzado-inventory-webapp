-- A report adjustment belongs to the deposit, never to its orders or the store's tax rates.
alter table public.cashea_deposits
  add column original_net_usd numeric(12,2),
  add column report_adjustments jsonb,
  add column adjustment_note text,
  add constraint cashea_deposit_adjustment_check check (
    (original_net_usd is null and report_adjustments is null and adjustment_note is null)
    or (original_net_usd is not null and report_adjustments is not null
        and jsonb_typeof(report_adjustments) = 'object' and report_adjustments <> '{}'::jsonb
        and length(adjustment_note) <= 500)
  );

create function private.register_adjusted_cashea_deposits(
  p_entries jsonb, p_total_received_ves numeric, p_deposit_date date, p_report_business_id uuid,
  p_adjustments jsonb, p_note text default null, p_applied_rate numeric default null, p_reference text default null
) returns table(business_id uuid, deposit_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_part record;
  v_entry jsonb;
  v_allocated jsonb := '{}'::jsonb;
  v_delta numeric;
  v_original numeric;
  v_net numeric;
  v_rate numeric;
  v_iva numeric;
begin
  perform private.require_business_admin_access(p_report_business_id);
  if jsonb_typeof(p_adjustments) is distinct from 'object' or p_adjustments = '{}'::jsonb
      or length(btrim(p_note)) > 500 then
    raise exception 'Ajuste de reporte Cashea inválido';
  end if;
  for v_part in select * from jsonb_each(p_adjustments) loop
    if v_part.key not in ('iva_withheld', 'prior_cancellations', 'service_refund', 'bank_errors', 'coupon_reversal')
        or jsonb_typeof(v_part.value) <> 'number' then
      raise exception 'Ajuste de reporte Cashea inválido';
    end if;
    v_delta := v_part.value::numeric;
    if v_delta = 0 or v_delta <> round(v_delta, 2) or abs(v_delta) >= 10000000000
        or (v_part.key in ('iva_withheld', 'service_refund') and v_delta < 0)
        or (v_part.key = 'coupon_reversal' and v_delta > 0) then
      raise exception 'Ajuste de reporte Cashea inválido';
    end if;
  end loop;

  -- Reuse the existing checks, row locks and registration in this same transaction.
  for business_id, deposit_id in
    select r.business_id, r.deposit_id from private.register_cashea_deposits_across_businesses(
      p_entries, p_total_received_ves, p_deposit_date, p_applied_rate, p_reference, p_report_business_id
    ) r
  loop
    select e into strict v_entry from jsonb_array_elements(p_entries) e
      where (e->>'business_id')::uuid = business_id;
    select d.expected_net_usd into strict v_original from public.cashea_deposits d
      where d.id = deposit_id;
    if jsonb_typeof(v_entry->'original_net_usd') is distinct from 'number'
        or (v_entry->>'original_net_usd')::numeric is distinct from v_original then
      raise exception 'El neto original cambió. Actualiza la conciliación';
    end if;
    if jsonb_typeof(v_entry->'adjustments') is distinct from 'object' then
      raise exception 'Ajuste de reporte Cashea inválido';
    end if;
    if jsonb_array_length(p_entries) > 1 and v_original <= 0 then
      raise exception 'El prorrateo requiere netos originales positivos';
    end if;
    if (v_entry->'adjustments') ? 'iva_withheld' then
      -- Recompute on the collected rows while the registration still holds their locks.
      select coalesce(sum(b.iva_usd), 0) into v_iva
      from (
        select sum(o.total_usd) as total_usd, sum(o.financed_usd) as financed_usd,
          o.service_fee_pct, o.advance_fee_pct, o.iva_pct, o.islr_pct
        from public.cashea_orders o
        where o.deposit_id = register_adjusted_cashea_deposits.deposit_id
        group by o.service_fee_pct, o.advance_fee_pct, o.iva_pct, o.islr_pct
      ) g
      cross join lateral private.cashea_deduction_breakdown(
        g.total_usd, g.financed_usd, g.service_fee_pct, g.advance_fee_pct, g.iva_pct, g.islr_pct
      ) b;
      if (v_entry->'adjustments'->>'iva_withheld')::numeric > v_iva then
        raise exception 'La retención supera el IVA de las órdenes';
      end if;
    end if;
    v_net := v_original;
    for v_part in select * from jsonb_each(v_entry->'adjustments') loop
      if not (p_adjustments ? v_part.key) or jsonb_typeof(v_part.value) <> 'number' then
        raise exception 'Ajuste de reporte Cashea inválido';
      end if;
      v_delta := v_part.value::numeric;
      if v_delta <> round(v_delta, 2) or sign(v_delta) <> sign((p_adjustments->>v_part.key)::numeric) then
        raise exception 'Ajuste de reporte Cashea inválido';
      end if;
      v_allocated := jsonb_set(v_allocated, array[v_part.key],
        to_jsonb(coalesce((v_allocated->>v_part.key)::numeric, 0) + v_delta));
      v_net := v_net + v_delta;
    end loop;

    if v_entry->'adjustments' <> '{}'::jsonb then
      if v_net <= 0 then raise exception 'El neto ajustado debe ser positivo'; end if;
      v_rate := nullif(round((v_entry->>'received_ves')::numeric / v_net, 4), 0);
      update public.cashea_deposits d set
        original_net_usd = v_original,
        report_adjustments = v_entry->'adjustments',
        adjustment_note = nullif(btrim(p_note), ''),
        expected_net_usd = v_net,
        implied_rate = case when v_rate < 100000000 then v_rate end,
        difference_usd = v_net - round(d.received_ves / d.applied_rate, 2)
      where d.id = deposit_id;
    end if;
    return next;
  end loop;
  if v_allocated <> p_adjustments then
    raise exception 'Los ajustes por negocio no coinciden con el reporte';
  end if;
end;
$$;

create function public.register_adjusted_cashea_deposits(
  p_entries jsonb, p_total_received_ves numeric, p_deposit_date date, p_report_business_id uuid,
  p_adjustments jsonb, p_note text default null, p_applied_rate numeric default null, p_reference text default null
) returns table(business_id uuid, deposit_id uuid)
language sql security invoker set search_path = '' as $$
  select * from private.register_adjusted_cashea_deposits($1, $2, $3, $4, $5, $6, $7, $8)
$$;

revoke all on function private.register_adjusted_cashea_deposits from public, anon;
revoke all on function public.register_adjusted_cashea_deposits from public, anon;
grant execute on function private.register_adjusted_cashea_deposits to authenticated, service_role;
grant execute on function public.register_adjusted_cashea_deposits to authenticated, service_role;
