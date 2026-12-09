-- Impide reasociar una nueva Orden Cashea a una Venta cuya orden previa fue
-- anulada por «Devolución del cliente» (evitando doble conteo en el día de la
-- venta original). Permite seguir reasociando si la orden previa se anuló por
-- «Error de registro».
create or replace function private.attach_cashea_order(
  p_business_id uuid,
  p_sale_id uuid,
  p_cashea jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale_date date;
  v_order_id uuid;
begin
  perform private.require_business_write_access(p_business_id);

  select s.date
  into v_sale_date
  from public.sales s
  where s.business_id = p_business_id
    and s.id = p_sale_id
  for update;

  if not found then
    raise exception 'Venta inexistente o perteneciente a otro negocio';
  end if;

  if v_sale_date <> private.business_today() and not private.is_admin() then
    raise exception 'Solo el Administrador puede asociar una Orden Cashea a una venta de otro día';
  end if;

  if exists (
    select 1
    from public.cashea_orders o
    where o.business_id = p_business_id
      and o.sale_id = p_sale_id
      and o.status <> 'voided'
  ) then
    raise exception 'Esta venta ya tiene una Orden Cashea';
  end if;

  if exists (
    select 1
    from public.cashea_orders o
    where o.business_id = p_business_id
      and o.sale_id = p_sale_id
      and o.status = 'voided'
      and o.void_reason = 'customer_return'
  ) then
    raise exception 'No se puede asociar una Orden Cashea a una venta cuya orden fue anulada por devolución del cliente';
  end if;

  v_order_id := private.insert_cashea_order(p_business_id, p_sale_id, p_cashea);

  update public.cashea_orders
  set attached_at = now()
  where business_id = p_business_id
    and id = v_order_id;

  return v_order_id;
end;
$$;
