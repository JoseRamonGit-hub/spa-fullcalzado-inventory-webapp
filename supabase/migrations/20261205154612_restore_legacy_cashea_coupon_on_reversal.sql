create or replace function private.revert_cashea_deposit(
  p_business_id uuid,
  p_deposit_id uuid,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reverted_at timestamptz;
begin
  perform private.require_business_write_access(p_business_id);

  if not private.is_admin() then
    raise exception 'Solo un administrador puede revertir un Depósito Cashea';
  end if;

  if nullif(btrim(p_note), '') is null then
    raise exception 'La nota de la reversión es requerida';
  end if;

  select d.reverted_at
  into v_reverted_at
  from public.cashea_deposits d
  where d.business_id = p_business_id
    and d.id = p_deposit_id
  for update;

  if not found then
    raise exception 'Depósito Cashea inexistente o perteneciente a otro negocio';
  end if;

  if v_reverted_at is not null then
    raise exception 'El Depósito Cashea ya está revertido';
  end if;

  -- Las tasas nulas identifican órdenes cobradas antes de registrar impuestos.
  -- Una orden con tasas puede tener un cupón inicial de cero registrado explícitamente.
  with legacy_orders as (
    select o.id, o.financed_usd,
      case
        when o.initial_coupon_usd = 0 and o.coupon_usd > 0
          and o.total_usd > o.coupon_usd and o.paid_today_usd > 0
        then least(o.coupon_usd, round(o.coupon_usd * o.paid_today_usd / (o.total_usd - o.coupon_usd), 2))
        else 0
      end as inferred_initial_coupon_usd
    from public.cashea_orders o
    where o.business_id = p_business_id and o.deposit_id = p_deposit_id and o.iva_pct is null
  ),
  restored_coupons as (
    select id,
      case
        when inferred_initial_coupon_usd < financed_usd then inferred_initial_coupon_usd
        else 0
      end as initial_coupon_usd
    from legacy_orders
  )
  update public.cashea_orders o
  set iva_pct = rates.iva,
      islr_pct = rates.islr,
      initial_coupon_usd = o.initial_coupon_usd + c.initial_coupon_usd,
      financed_usd = o.financed_usd - c.initial_coupon_usd,
      expected_net_usd = private.cashea_expected_net(
        o.total_usd,
        o.financed_usd - c.initial_coupon_usd,
        o.service_fee_pct,
        o.advance_fee_pct,
        rates.iva,
        rates.islr,
        o.initial_coupon_usd + c.initial_coupon_usd
      )
  from restored_coupons c
  cross join (
    select coalesce(a.cashea_iva_pct, 16) as iva, coalesce(a.cashea_islr_pct, 2) as islr
    from public.businesses b left join public.app_settings a on a.business_id = b.id
    where b.id = p_business_id
  ) rates
  where o.id = c.id;

  update public.cashea_orders
  set status = 'pending',
      deposit_id = null,
      collected_at = null
  where business_id = p_business_id
    and deposit_id = p_deposit_id;

  update public.cashea_deposits
  set reverted_at = now(),
      reverted_by = (select auth.uid()),
      revert_note = btrim(p_note)
  where business_id = p_business_id
    and id = p_deposit_id;
end;
$$;
