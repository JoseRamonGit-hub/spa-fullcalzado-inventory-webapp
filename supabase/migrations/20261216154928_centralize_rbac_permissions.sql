create type public.app_permission as enum (
  'operations.use',
  'businesses.all',
  'users.manage',
  'products.manage',
  'returns.refund',
  'cashea.manage',
  'cashea.configure',
  'cashea.attach_past'
);

create function private.permissions_for(p_role public.roles)
returns public.app_permission[]
language sql immutable set search_path = ''
as $$
  select case p_role
    when 'employee' then array['operations.use']::public.app_permission[]
    when 'admin' then array[
      'operations.use', 'businesses.all', 'users.manage', 'products.manage',
      'returns.refund', 'cashea.manage', 'cashea.configure', 'cashea.attach_past'
    ]::public.app_permission[]
    else '{}'::public.app_permission[]
  end
$$;
revoke all on function private.permissions_for(public.roles) from public, anon, authenticated;

create function private.has_permission(p_permission public.app_permission)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.users u
    where u.id = (select auth.uid()) and u.is_active
      and p_permission = any(private.permissions_for(u.role))
  )
$$;
revoke all on function private.has_permission(public.app_permission) from public, anon;
grant execute on function private.has_permission(public.app_permission) to authenticated;

create or replace function private.accessible_business_ids()
returns uuid[]
language sql stable security definer set search_path = ''
as $$
  select array(
    select b.id from public.businesses b
    where b.is_active and (select private.has_permission('operations.use'))
      and (
        (select private.has_permission('businesses.all'))
        or b.id in (
          select a.business_id from public.user_business_access a
          where a.user_id = (select auth.uid())
        )
      )
    order by b.id
  )
$$;

create or replace function private.has_business_access(p_business_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select coalesce(p_business_id = any(private.accessible_business_ids()), false)
$$;

create or replace function private.can_write_business(p_business_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select private.has_business_access(p_business_id)
$$;

alter policy app_settings_select on public.app_settings
  using (business_id = any((select private.accessible_business_ids())::uuid[]));
alter policy cash_close_previous_versions_select on public.cash_close_previous_versions
  using (business_id = any((select private.accessible_business_ids())::uuid[]));
alter policy cash_closes_select on public.cash_closes
  using (business_id = any((select private.accessible_business_ids())::uuid[]));
alter policy cashea_deposits_select on public.cashea_deposits
  using (business_id = any((select private.accessible_business_ids())::uuid[]));
alter policy cashea_order_adjustments_select on public.cashea_order_adjustments
  using (business_id = any((select private.accessible_business_ids())::uuid[]));
alter policy cashea_order_deposit_reversals_select on public.cashea_order_deposit_reversals
  using (business_id = any((select private.accessible_business_ids())::uuid[]));
alter policy cashea_orders_select on public.cashea_orders
  using (business_id = any((select private.accessible_business_ids())::uuid[]));
alter policy exchange_rates_select on public.exchange_rates
  using (business_id = any((select private.accessible_business_ids())::uuid[]));
alter policy inventory_movements_select on public.inventory_movements
  using (business_id = any((select private.accessible_business_ids())::uuid[]));
alter policy products_select on public.products
  using (business_id = any((select private.accessible_business_ids())::uuid[]));
alter policy return_items_select on public.return_items
  using (business_id = any((select private.accessible_business_ids())::uuid[]));
alter policy returns_select on public.returns
  using (business_id = any((select private.accessible_business_ids())::uuid[]));
alter policy sales_select on public.sales
  using (business_id = any((select private.accessible_business_ids())::uuid[]));
alter policy transactions_select on public.transactions
  using (business_id = any((select private.accessible_business_ids())::uuid[]));

alter policy businesses_select on public.businesses
  using (id = any((select private.accessible_business_ids())::uuid[]));

alter policy user_business_access_select on public.user_business_access
  using ((select private.has_permission('users.manage'))
    or ((select private.has_permission('operations.use')) and user_id = (select auth.uid())));

alter policy users_select on public.users using ((select private.has_permission('operations.use')));
revoke select on public.users from authenticated;
grant select (id, fullname) on public.users to authenticated;

create function private.my_access()
returns table(profile public.users, permissions public.app_permission[], business_ids uuid[])
language sql stable security definer set search_path = ''
as $$
  select u, private.permissions_for(u.role), private.accessible_business_ids()
  from public.users u
  where u.id = (select auth.uid()) and u.is_active
    and 'operations.use' = any(private.permissions_for(u.role))
$$;

create function public.my_access()
returns table(profile public.users, permissions public.app_permission[], business_ids uuid[])
language sql stable security invoker set search_path = ''
as $$
  select * from private.my_access()
$$;

create function private.list_managed_users()
returns setof public.users
language sql stable security definer set search_path = ''
as $$
  select u.* from public.users u
  where (select private.has_permission('users.manage'))
  order by u.created_at desc, u.id
$$;

create function public.list_managed_users()
returns setof public.users
language sql stable security invoker set search_path = ''
as $$
  select * from private.list_managed_users()
$$;

revoke all on function private.my_access(), public.my_access(),
  private.list_managed_users(), public.list_managed_users() from public, anon;
grant execute on function private.my_access(), public.my_access(),
  private.list_managed_users(), public.list_managed_users() to authenticated;

create function private.require_business_permission(
  p_business_id uuid, p_permission public.app_permission,
  p_error_message text default 'Solo un administrador puede realizar esta acción'
) returns void
language plpgsql stable set search_path = ''
as $$
begin
  perform private.require_business_write_access(p_business_id);
  if not private.has_permission(p_permission) then
    raise exception '%', p_error_message;
  end if;
end;
$$;
revoke all on function private.require_business_permission(uuid, public.app_permission, text)
  from public, anon, authenticated;

CREATE OR REPLACE FUNCTION "private"."adjust_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_order_number" "text", "p_invoice_number" "text", "p_total_usd" numeric, "p_paid_today_usd" numeric, "p_financed_usd" numeric, "p_note" "text", "p_coupon_usd" numeric DEFAULT NULL::numeric, "p_initial_coupon_usd" numeric DEFAULT NULL::numeric) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_order public.cashea_orders%rowtype;
  v_order_number text := btrim(p_order_number);
  v_invoice_number text := btrim(p_invoice_number);
  v_coupon_usd numeric;
  v_initial_coupon_usd numeric;
  v_sale_total_usd numeric;
  v_constraint text;
begin
  perform private.require_business_permission(
    p_business_id, 'cashea.manage',
    'Solo un administrador puede ajustar una Orden Cashea'
  );

  if nullif(btrim(p_note), '') is null then
    raise exception 'La nota del ajuste es requerida';
  end if;

  select *
  into v_order
  from public.cashea_orders o
  where o.business_id = p_business_id
    and o.id = p_order_id
  for update;

  if not found then
    raise exception 'Orden Cashea inexistente o perteneciente a otro negocio';
  end if;

  v_coupon_usd := coalesce(p_coupon_usd, v_order.coupon_usd);
  v_initial_coupon_usd := coalesce(p_initial_coupon_usd, v_order.initial_coupon_usd);

  perform private.validate_cashea_order_values(
    p_order_number,
    p_invoice_number,
    p_total_usd,
    p_paid_today_usd,
    p_financed_usd,
    v_coupon_usd,
    v_initial_coupon_usd
  );

  if v_order.status = 'collected' then
    raise exception 'Una Orden Cashea Cobrada no se ajusta: primero revierte su depósito';
  end if;

  if v_order.status = 'voided' then
    raise exception 'Una Orden Cashea Anulada no se ajusta';
  end if;

  if (v_order.order_number, v_order.invoice_number, v_order.total_usd, v_order.paid_today_usd, v_order.financed_usd)
    = (v_order_number, v_invoice_number, p_total_usd, p_paid_today_usd, p_financed_usd)
    and v_order.coupon_usd = v_coupon_usd
    and v_order.initial_coupon_usd = v_initial_coupon_usd
  then
    raise exception 'El ajuste no cambia ningún dato de la Orden Cashea';
  end if;

  select coalesce(sum(t.total_usd), 0)
  into v_sale_total_usd
  from public.transactions t
  where t.business_id = p_business_id
    and t.sale_id = v_order.sale_id;

  perform private.validate_cashea_receivable_cap(p_financed_usd, v_initial_coupon_usd, v_sale_total_usd);

  begin
    update public.cashea_orders
    set order_number = v_order_number,
        invoice_number = v_invoice_number,
        coupon_usd = v_coupon_usd,
        initial_coupon_usd = v_initial_coupon_usd,
        total_usd = p_total_usd,
        paid_today_usd = p_paid_today_usd,
        financed_usd = p_financed_usd,
        expected_net_usd = private.cashea_expected_net(
          p_total_usd,
          p_financed_usd,
          v_order.service_fee_pct,
          v_order.advance_fee_pct,
          v_order.iva_pct,
          v_order.islr_pct,
          v_initial_coupon_usd
        )
    where business_id = p_business_id
      and id = p_order_id;
  exception
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;

      if v_constraint = 'cashea_orders_business_order_number_active_key' then
        raise exception 'Ya existe una Orden Cashea con ese número en este negocio';
      end if;

      raise;
  end;

  insert into public.cashea_order_adjustments (
    business_id,
    order_id,
    previous_order_number,
    new_order_number,
    previous_invoice_number,
    new_invoice_number,
    previous_coupon_usd,
    new_coupon_usd,
    previous_initial_coupon_usd,
    new_initial_coupon_usd,
    previous_total_usd,
    new_total_usd,
    previous_paid_today_usd,
    new_paid_today_usd,
    previous_financed_usd,
    new_financed_usd,
    note,
    created_by
  )
  values (
    p_business_id,
    p_order_id,
    v_order.order_number,
    v_order_number,
    v_order.invoice_number,
    v_invoice_number,
    v_order.coupon_usd,
    v_coupon_usd,
    v_order.initial_coupon_usd,
    v_initial_coupon_usd,
    v_order.total_usd,
    p_total_usd,
    v_order.paid_today_usd,
    p_paid_today_usd,
    v_order.financed_usd,
    p_financed_usd,
    btrim(p_note),
    (select auth.uid())
  );
end;
$$;

CREATE OR REPLACE FUNCTION "private"."adjust_product_stock"("p_business_id" "uuid", "p_product_id" "uuid", "p_expected_stock" integer, "p_new_stock" integer, "p_reason" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_old public.products%rowtype;
  v_reason text := btrim(p_reason);
  v_date date := (now() at time zone 'America/Caracas')::date;
  v_time time := (now() at time zone 'America/Caracas')::time;
begin
  perform private.require_business_permission(
    p_business_id, 'products.manage',
    'Solo un administrador puede ajustar existencias'
  );

  if p_expected_stock is null or p_expected_stock < 0 then
    raise exception using errcode = '22023', message = 'El stock esperado no es válido';
  end if;

  if p_new_stock is null or p_new_stock < 0 then
    raise exception using errcode = '22023', message = 'Las existencias no pueden ser negativas';
  end if;

  if v_reason is null or char_length(v_reason) < 3 then
    raise exception using errcode = '22023', message = 'Indica un motivo de al menos 3 caracteres';
  end if;

  if char_length(v_reason) > 240 then
    raise exception using errcode = '22023', message = 'El motivo no puede superar 240 caracteres';
  end if;

  select *
  into v_old
  from public.products
  where business_id = p_business_id
    and id = p_product_id
  for update;

  if not found then
    raise exception 'Producto no encontrado';
  end if;

  if v_old.stock <> p_expected_stock then
    raise exception using
      errcode = '40001',
      message = format(
        'Las existencias cambiaron de %s a %s mientras revisabas el ajuste. Actualiza el producto e inténtalo nuevamente.',
        p_expected_stock,
        v_old.stock
      );
  end if;

  if p_new_stock = v_old.stock then
    raise exception using errcode = '22023', message = 'Las nuevas existencias deben ser diferentes a las actuales';
  end if;

  perform set_config('app.suppress_log_entry', 'true', true);

  update public.products
  set stock = p_new_stock,
      updated_at = now()
  where business_id = p_business_id
    and id = p_product_id;

  insert into public.inventory_movements (
    business_id,
    type,
    product_id,
    quantity,
    user_id,
    date,
    time,
    created_at,
    stock_before,
    price_usd,
    adjustment_reason
  )
  values (
    p_business_id,
    'edit',
    p_product_id,
    p_new_stock - v_old.stock,
    v_actor,
    v_date,
    v_time,
    now(),
    v_old.stock,
    v_old.price_usd,
    v_reason
  );

  return jsonb_build_object(
    'id', p_product_id,
    'business_id', p_business_id,
    'stock_before', v_old.stock,
    'stock_after', p_new_stock,
    'quantity', p_new_stock - v_old.stock,
    'reason', v_reason
  );
end;
$$;

CREATE OR REPLACE FUNCTION "private"."admin_set_user_business_access"("p_user_id" "uuid", "p_business_ids" "uuid"[], "p_default_business_id" "uuid") RETURNS "public"."users"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_target public.users%rowtype;
  v_business_ids uuid[];
  v_result public.users;
begin
  if (select auth.uid()) is null or not private.has_permission('users.manage') then
    raise exception 'Solo un administrador puede gestionar accesos de usuarios';
  end if;

  select *
  into v_target
  from public.users
  where id = p_user_id
  for update;

  if not found then
    raise exception 'Usuario no encontrado';
  end if;

  v_business_ids := private.validate_business_access_payload(v_target.role, p_business_ids, p_default_business_id);

  delete from public.user_business_access
  where user_id = p_user_id;

  insert into public.user_business_access (user_id, business_id)
  select p_user_id, business_id
  from unnest(v_business_ids) as business_id;

  update public.users
  set default_business_id = p_default_business_id,
      updated_at = now()
  where id = p_user_id
  returning *
  into v_result;

  return v_result;
end;
$$;

CREATE OR REPLACE FUNCTION "private"."admin_update_user"("p_user_id" "uuid", "p_fullname" "text", "p_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") RETURNS "public"."users"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_target public.users%rowtype;
  v_business_ids uuid[];
  v_result public.users;
begin
  if v_actor is null or not private.has_permission('users.manage') then
    raise exception 'Solo un administrador puede actualizar usuarios';
  end if;

  perform 1 from public.users where role = 'admin' and is_active order by id for update;
  if not private.has_permission('users.manage') then
    raise exception 'Solo un administrador puede actualizar usuarios';
  end if;

  select *
  into v_target
  from public.users
  where id = p_user_id
  for update;

  if not found then
    raise exception 'Usuario no encontrado';
  end if;

  if p_fullname is null or length(trim(p_fullname)) < 2 then
    raise exception 'El nombre del usuario es requerido';
  end if;

  if p_role is null then
    raise exception 'El rol del usuario es requerido';
  end if;

  if p_is_active is null then
    raise exception 'El estado del usuario es requerido';
  end if;

  if v_target.is_active and v_target.role = 'admin'
     and (not p_is_active or p_role <> 'admin')
     and not exists (
       select 1 from public.users
       where id <> p_user_id and role = 'admin' and is_active
     ) then
    if not p_is_active then
      raise exception 'No puedes desactivar el último administrador activo';
    end if;
    raise exception 'Debe existir al menos un administrador activo';
  end if;

  v_business_ids := private.validate_business_access_payload(p_role, p_business_ids, p_default_business_id);

  delete from public.user_business_access
  where user_id = p_user_id;

  insert into public.user_business_access (user_id, business_id)
  select p_user_id, business_id
  from unnest(v_business_ids) as business_id;

  update public.users
  set fullname = trim(p_fullname),
      role = p_role,
      is_active = p_is_active,
      default_business_id = p_default_business_id,
      updated_at = now()
  where id = p_user_id
  returning *
  into v_result;

  return v_result;
end;
$$;

CREATE OR REPLACE FUNCTION "private"."attach_cashea_order"("p_business_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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

  if v_sale_date <> private.business_today() and not private.has_permission('cashea.attach_past') then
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

CREATE OR REPLACE FUNCTION "private"."edit_product"("p_business_id" "uuid", "p_product_id" "uuid", "p_code" character varying DEFAULT NULL::character varying, "p_description" character varying DEFAULT NULL::character varying, "p_price_usd" numeric DEFAULT NULL::numeric, "p_stock" integer DEFAULT NULL::integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_old public.products%rowtype;
  v_new_code varchar;
  v_new_description varchar;
  v_new_price numeric;
  v_date date := (now() at time zone 'America/Caracas')::date;
  v_time time := (now() at time zone 'America/Caracas')::time;
begin
  perform private.require_business_permission(
    p_business_id, 'products.manage',
    'Solo un administrador puede editar productos'
  );

  select *
  into v_old
  from public.products
  where business_id = p_business_id
    and id = p_product_id
  for update;

  if not found then
    raise exception 'Producto no encontrado';
  end if;

  if p_stock is not null and p_stock <> v_old.stock then
    raise exception using
      errcode = '22023',
      message = 'Las existencias deben modificarse mediante un ajuste de inventario';
  end if;

  if p_code is not null and btrim(p_code) = '' then
    raise exception using errcode = '22023', message = 'El código es obligatorio';
  end if;

  if p_description is not null and btrim(p_description) = '' then
    raise exception using errcode = '22023', message = 'La descripción es obligatoria';
  end if;

  if p_price_usd is not null and p_price_usd < 0 then
    raise exception using errcode = '22023', message = 'El precio no puede ser negativo';
  end if;

  v_new_code := coalesce(btrim(p_code), v_old.code);
  v_new_description := coalesce(btrim(p_description), v_old.description);
  v_new_price := coalesce(p_price_usd, v_old.price_usd);

  if char_length(v_new_code) > 20 then
    raise exception using errcode = '22023', message = 'El código no puede superar 20 caracteres';
  end if;

  if char_length(v_new_description) > 120 then
    raise exception using errcode = '22023', message = 'La descripción no puede superar 120 caracteres';
  end if;

  if v_new_code = v_old.code
    and v_new_description = v_old.description
    and v_new_price = v_old.price_usd then
    raise exception using errcode = '22023', message = 'No se detectaron cambios en los datos del producto';
  end if;

  perform set_config('app.suppress_log_entry', 'true', true);

  update public.products
  set
    code = v_new_code,
    description = v_new_description,
    price_usd = v_new_price,
    updated_at = now()
  where business_id = p_business_id
    and id = p_product_id;

  insert into public.inventory_movements (
    business_id,
    type,
    product_id,
    quantity,
    user_id,
    date,
    time,
    created_at,
    stock_before,
    price_usd,
    price_usd_before,
    description_before,
    adjustment_reason
  )
  values (
    p_business_id,
    'edit',
    p_product_id,
    0,
    v_actor,
    v_date,
    v_time,
    now(),
    v_old.stock,
    v_new_price,
    case when v_new_price <> v_old.price_usd then v_old.price_usd else null end,
    case when v_new_description <> v_old.description then v_old.description else null end,
    null
  );

  return jsonb_build_object(
    'id', p_product_id,
    'business_id', p_business_id,
    'stock_before', v_old.stock,
    'stock_after', v_old.stock,
    'price_usd_before', v_old.price_usd,
    'price_usd_after', v_new_price
  );
end;
$$;

CREATE OR REPLACE FUNCTION "private"."process_cashea_return"("p_business_id" "uuid", "p_order_id" "uuid", "p_mode" "text", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_note" "text", "p_new_items" "jsonb" DEFAULT NULL::"jsonb", "p_new_cashea" "jsonb" DEFAULT NULL::"jsonb", "p_use_order_total_credit" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_order public.cashea_orders%rowtype;
  v_note text := nullif(btrim(p_note), '');
  v_exchange_rate numeric(12,4);
  v_date date := (now() at time zone 'America/Caracas')::date;
  v_time time := (now() at time zone 'America/Caracas')::time;
  v_return_id uuid;
  v_replacement_sale_id uuid;
  v_resolved_items jsonb;
  v_items_credit_usd numeric(12,2);
  v_all_prices_positive boolean;
  v_matches_original_sale boolean;
  v_credit_usd numeric(12,2);
  v_credit_ves numeric(12,2);
  v_diff_usd numeric(12,2);
  v_diff_ves numeric(12,2);
  v_receivable_usd numeric(12,2);
  v_receivable_ves numeric(12,2);
  v_new_cash_usd numeric := 0;
  v_new_cash_ves numeric := 0;
begin
  perform private.require_business_permission(
    p_business_id, 'cashea.manage',
    'Solo un administrador puede procesar una devolución desde una Orden Cashea'
  );

  if p_mode is null or p_mode not in ('full_refund', 'replace_cash', 'replace_cashea') then
    raise exception 'Modalidad de devolución Cashea inválida o no soportada';
  end if;

  if p_mode = 'full_refund' and (p_new_items is not null or p_new_cashea is not null) then
    raise exception 'Una devolución total no admite productos ni Orden Cashea de reemplazo';
  end if;

  if p_mode = 'replace_cash' and p_new_cashea is not null then
    raise exception 'Un reemplazo de contado no admite una Orden Cashea de reemplazo';
  end if;

  if p_mode <> 'full_refund' and jsonb_typeof(p_new_items) is distinct from 'array' then
    raise exception 'La Venta debe contener una lista de Renglones';
  end if;

  if p_exchange_rate is null or p_exchange_rate <= 0 then
    raise exception 'La tasa de cambio es requerida y debe ser mayor a 0';
  end if;

  v_exchange_rate := round(p_exchange_rate, 4);
  if v_exchange_rate <= 0 then
    raise exception 'La tasa de cambio es requerida y debe ser mayor a 0';
  end if;

  if v_note is null then
    raise exception 'La nota de la devolución es requerida';
  end if;

  if p_returned_items is null
     or jsonb_typeof(p_returned_items) <> 'array'
     or jsonb_array_length(p_returned_items) = 0 then
    raise exception 'Debe indicar al menos un producto devuelto';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_returned_items) as items(item)
    where jsonb_typeof(item) is distinct from 'object'
      or jsonb_typeof(item->'product_id') is distinct from 'string'
      or jsonb_typeof(item->'quantity') is distinct from 'number'
  ) then
    raise exception 'Cada producto devuelto debe incluir producto y cantidad válidos';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_returned_items) as items(item)
    where (item->>'quantity')::numeric <= 0
      or (item->>'quantity')::numeric <> trunc((item->>'quantity')::numeric)
  ) then
    raise exception 'Las cantidades deben ser enteros mayores a cero';
  end if;

  select *
  into v_order
  from public.cashea_orders o
  where o.business_id = p_business_id
    and o.id = p_order_id
  for update;

  if not found then
    raise exception 'Orden Cashea inexistente o perteneciente a otro negocio';
  end if;

  if v_order.status = 'collected' then
    raise exception 'No se permiten devoluciones sobre una Orden Cashea Cobrada';
  end if;

  if v_order.status = 'voided' then
    raise exception 'La Orden Cashea ya está anulada';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_returned_items) as items(item)
    left join public.products p
      on p.business_id = p_business_id
      and p.id = (item->>'product_id')::uuid
    where p.id is null
  ) then
    raise exception 'Producto devuelto inexistente o perteneciente a otro negocio';
  end if;

  with returned_agg as (
    select
      (item->>'product_id')::uuid as product_id,
      sum((item->>'quantity')::integer)::integer as quantity
    from jsonb_array_elements(p_returned_items) as items(item)
    group by (item->>'product_id')::uuid
  ),
  sale_agg as (
    select
      t.product_id,
      sum(t.quantity)::integer as quantity,
      (array_agg(t.price_usd order by t.created_at, t.id))[1] as historical_price_usd
    from public.transactions t
    where t.business_id = p_business_id
      and t.sale_id = v_order.sale_id
    group by t.product_id
  ),
  resolved_items as (
    select
      r.product_id,
      r.quantity,
      coalesce(s.historical_price_usd, p.price_usd) as unit_price_usd,
      round(coalesce(s.historical_price_usd, p.price_usd) * v_exchange_rate, 2) as unit_price_ves
    from returned_agg r
    join public.products p
      on p.business_id = p_business_id
      and p.id = r.product_id
    left join sale_agg s
      on s.product_id = r.product_id
  )
  select
    jsonb_agg(
      jsonb_build_object(
        'product_id', ri.product_id,
        'quantity', ri.quantity,
        'price_usd', ri.unit_price_usd,
        'price_ves', ri.unit_price_ves
      )
      order by ri.product_id
    ),
    coalesce(sum(ri.unit_price_usd * ri.quantity), 0)::numeric(12,2),
    bool_and(ri.unit_price_usd > 0 and ri.unit_price_ves > 0),
    not exists (
      select 1
      from returned_agg r
      full outer join sale_agg s on s.product_id = r.product_id
      where r.product_id is null
        or s.product_id is null
        or r.quantity <> s.quantity
    )
  into v_resolved_items, v_items_credit_usd, v_all_prices_positive, v_matches_original_sale
  from resolved_items ri;

  if not coalesce(v_all_prices_positive, false) then
    raise exception 'Todos los productos devueltos deben tener un precio positivo';
  end if;

  if coalesce(p_use_order_total_credit, false) and not v_matches_original_sale then
    raise exception 'El ajuste al total de la Orden Cashea solo aplica cuando los productos devueltos coinciden con la Venta original';
  end if;

  if coalesce(p_use_order_total_credit, false) then
    v_credit_usd := v_order.total_usd;
  else
    v_credit_usd := v_items_credit_usd;
  end if;

  v_credit_ves := round(v_credit_usd * v_exchange_rate, 2);
  v_diff_usd := -v_credit_usd;
  v_diff_ves := -v_credit_ves;

  v_receivable_usd := v_order.financed_usd + v_order.initial_coupon_usd;
  v_receivable_ves := round(v_receivable_usd * v_exchange_rate, 2);

  if p_mode <> 'full_refund' then
    perform 1
    from public.products p
    where p.business_id = p_business_id
      and p.id in (
        select (item->>'product_id')::uuid from jsonb_array_elements(v_resolved_items) as items(item)
        union
        select (item->>'product_id')::uuid from jsonb_array_elements(p_new_items) as items(item)
      )
    order by p.id
    for update;
  end if;

  update public.cashea_orders
  set status = 'voided',
      voided_at = now(),
      voided_by = v_actor,
      void_reason = 'customer_return',
      void_note = v_note,
      void_exchange_rate = v_exchange_rate
  where business_id = p_business_id
    and id = v_order.id;

  insert into public.returns (
    business_id,
    type,
    credit_usd,
    credit_ves,
    difference_usd,
    difference_ves,
    exchange_rate,
    user_id,
    date,
    time,
    notes,
    origin_sale_id,
    origin_cashea_order_id,
    replacement_sale_id
  )
  values (
    p_business_id,
    'refund',
    v_credit_usd,
    v_credit_ves,
    v_diff_usd,
    v_diff_ves,
    v_exchange_rate,
    v_actor,
    v_date,
    v_time,
    v_note,
    v_order.sale_id,
    v_order.id,
    null
  )
  returning id into v_return_id;

  insert into public.return_items (
    business_id,
    return_id,
    product_id,
    quantity,
    price_usd,
    price_ves
  )
  select
    p_business_id,
    v_return_id,
    item.product_id,
    item.quantity,
    item.price_usd,
    item.price_ves
  from jsonb_to_recordset(v_resolved_items) as item(
    product_id uuid,
    quantity integer,
    price_usd numeric(12,2),
    price_ves numeric(12,2)
  )
  order by item.product_id;

  if p_mode = 'replace_cash' then
    v_replacement_sale_id := private.create_sale(p_business_id, p_new_items, v_exchange_rate);

    select sum(t.total_usd), sum(t.total_ves)
    into v_new_cash_usd, v_new_cash_ves
    from public.transactions t
    where t.business_id = p_business_id and t.sale_id = v_replacement_sale_id;
  elsif p_mode = 'replace_cashea' then
    v_replacement_sale_id := private.create_cashea_sale(p_business_id, p_new_items, v_exchange_rate, p_new_cashea);

    select o.paid_today_usd, round(o.paid_today_usd * o.exchange_rate, 2)
    into v_new_cash_usd, v_new_cash_ves
    from public.cashea_orders o
    where o.business_id = p_business_id and o.sale_id = v_replacement_sale_id
      and o.status = 'pending';
  end if;

  if v_replacement_sale_id is not null then
    update public.returns
    set replacement_sale_id = v_replacement_sale_id
    where business_id = p_business_id and id = v_return_id;
  end if;

  return jsonb_build_object(
    'return_id', v_return_id,
    'replacement_sale_id', v_replacement_sale_id,
    'credit_usd', v_credit_usd,
    'credit_ves', v_credit_ves,
    'voided_receivable_usd', v_receivable_usd,
    'voided_receivable_ves', v_receivable_ves,
    'cash_delta_usd', v_receivable_usd - v_credit_usd + v_new_cash_usd,
    'cash_delta_ves', v_receivable_ves - v_credit_ves + v_new_cash_ves
  );
end;
$$;

CREATE OR REPLACE FUNCTION "private"."process_return"("p_business_id" "uuid", "p_type" "text", "p_returned_items" "jsonb", "p_new_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text", "p_origin_sale_id" "uuid", "p_pending_cashea_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_return_id uuid;
  v_credit_usd numeric(12,2) := 0;
  v_credit_ves numeric(12,2) := 0;
  v_new_total_usd numeric(12,2) := 0;
  v_new_total_ves numeric(12,2) := 0;
  v_diff_usd numeric(12,2) := 0;
  v_diff_ves numeric(12,2) := 0;
  v_return_type public.return_types;
  v_item jsonb;
  v_product_id uuid;
  v_quantity integer;
  v_date date := (now() at time zone 'America/Caracas')::date;
  v_time time := (now() at time zone 'America/Caracas')::time;
begin
  perform private.require_business_write_access(p_business_id);

  if p_origin_sale_id is not null and not exists (
    select 1
    from public.sales s
    where s.business_id = p_business_id
      and s.id = p_origin_sale_id
  ) then
    raise exception 'Venta original inexistente o perteneciente a otro negocio';
  end if;

  if p_exchange_rate is null or p_exchange_rate <= 0 then
    raise exception 'La tasa de cambio es requerida y debe ser mayor a 0';
  end if;

  if p_returned_items is null
     or jsonb_typeof(p_returned_items) <> 'array'
     or jsonb_array_length(p_returned_items) = 0 then
    raise exception 'Debe indicar al menos un producto devuelto';
  end if;

  if p_new_items is not null and jsonb_typeof(p_new_items) <> 'array' then
    raise exception 'Los productos nuevos deben enviarse como una lista';
  end if;

  v_return_type := p_type::public.return_types;

  for v_item in select value from jsonb_array_elements(p_returned_items) loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;

    if v_quantity <= 0 then
      raise exception 'Las cantidades deben ser mayores a cero';
    end if;

    if not exists (
      select 1
      from public.products p
      where p.business_id = p_business_id
        and p.id = v_product_id
    ) then
      raise exception 'Producto devuelto no pertenece al negocio';
    end if;
  end loop;

  if p_new_items is not null then
    for v_item in select value from jsonb_array_elements(p_new_items) loop
      v_product_id := (v_item->>'product_id')::uuid;
      v_quantity := (v_item->>'quantity')::integer;

      if v_quantity <= 0 then
        raise exception 'Las cantidades deben ser mayores a cero';
      end if;

      if not exists (
        select 1
        from public.products p
        where p.business_id = p_business_id
          and p.id = v_product_id
          and p.active
      ) then
        raise exception 'Producto de cambio inexistente, inactivo o de otro negocio';
      end if;
    end loop;
  end if;

  select
    coalesce(sum((item->>'price_usd')::numeric * (item->>'quantity')::integer), 0),
    coalesce(sum((item->>'price_ves')::numeric * (item->>'quantity')::integer), 0)
  into v_credit_usd, v_credit_ves
  from jsonb_array_elements(p_returned_items) item;

  if p_new_items is not null and jsonb_array_length(p_new_items) > 0 then
    select
      coalesce(sum((item->>'price_usd')::numeric * (item->>'quantity')::integer), 0),
      coalesce(sum((item->>'price_ves')::numeric * (item->>'quantity')::integer), 0)
    into v_new_total_usd, v_new_total_ves
    from jsonb_array_elements(p_new_items) item;
  end if;

  v_diff_usd := v_new_total_usd - v_credit_usd;
  v_diff_ves := v_new_total_ves - v_credit_ves;

  if not private.has_permission('returns.refund') then
    if v_return_type = 'refund' then
      raise exception 'Solo un administrador puede procesar devoluciones';
    end if;

    if v_diff_usd < 0 then
      raise exception 'Solo un administrador puede procesar cambios con saldo a favor';
    end if;
  end if;

  if p_pending_cashea_order_id is not null then
    perform private.require_business_permission(p_business_id, 'cashea.manage');

    perform 1
    from public.cashea_orders o
    where o.business_id = p_business_id
      and o.sale_id = p_origin_sale_id
      and o.id = p_pending_cashea_order_id
      and o.status = 'pending'
    for update;

    if not found then
      raise exception 'La Orden Cashea ya no está pendiente para esta Venta';
    end if;
  end if;

  insert into public.returns (
    business_id,
    type,
    credit_usd,
    credit_ves,
    difference_usd,
    difference_ves,
    exchange_rate,
    user_id,
    date,
    time,
    notes,
    origin_sale_id
  )
  values (
    p_business_id,
    v_return_type,
    v_credit_usd,
    v_credit_ves,
    v_diff_usd,
    v_diff_ves,
    p_exchange_rate,
    v_actor,
    v_date,
    v_time,
    p_notes,
    p_origin_sale_id
  )
  returning id into v_return_id;

  for v_item in select value from jsonb_array_elements(p_returned_items) loop
    insert into public.return_items (
      business_id,
      return_id,
      product_id,
      quantity,
      price_usd,
      price_ves
    )
    values (
      p_business_id,
      v_return_id,
      (v_item->>'product_id')::uuid,
      (v_item->>'quantity')::integer,
      (v_item->>'price_usd')::numeric,
      (v_item->>'price_ves')::numeric
    );
  end loop;

  if p_new_items is not null and jsonb_array_length(p_new_items) > 0 then
    for v_item in select value from jsonb_array_elements(p_new_items) loop
      insert into public.transactions (
        business_id,
        product_id,
        quantity,
        price_usd,
        price_ves,
        exchange_rate,
        user_id,
        date,
        time,
        return_id
      )
      values (
        p_business_id,
        (v_item->>'product_id')::uuid,
        (v_item->>'quantity')::integer,
        (v_item->>'price_usd')::numeric,
        (v_item->>'price_ves')::numeric,
        p_exchange_rate,
        v_actor,
        v_date,
        v_time,
        v_return_id
      );
    end loop;
  end if;

  return jsonb_build_object(
    'id', v_return_id,
    'business_id', p_business_id,
    'type', v_return_type,
    'credit_usd', v_credit_usd,
    'credit_ves', v_credit_ves,
    'difference_usd', v_diff_usd,
    'difference_ves', v_diff_ves,
    'exchange_rate', p_exchange_rate,
    'date', v_date,
    'time', v_time
  );
end;
$$;

CREATE OR REPLACE FUNCTION "private"."register_adjusted_cashea_deposits"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_report_business_id" "uuid", "p_adjustments" "jsonb", "p_note" "text" DEFAULT NULL::"text", "p_applied_rate" numeric DEFAULT NULL::numeric, "p_reference" "text" DEFAULT NULL::"text") RETURNS TABLE("business_id" "uuid", "deposit_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
  perform private.require_business_permission(p_report_business_id, 'cashea.manage');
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

CREATE OR REPLACE FUNCTION "private"."register_cashea_deposit"("p_business_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric DEFAULT NULL::numeric, "p_reference" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_order_count integer := coalesce(cardinality(p_order_ids), 0);
  v_found_count integer;
  v_collected_count integer;
  v_voided_count integer;
  v_expected_net_usd numeric(12,2);
  v_raw_implied_rate numeric;
  v_implied_rate numeric(12,4);
  v_deposit_id uuid;
begin
  perform private.require_business_permission(
    p_business_id, 'cashea.manage',
    'Solo un administrador puede registrar un Depósito Cashea'
  );

  if v_order_count = 0 then
    raise exception 'Selecciona al menos una Orden Cashea';
  end if;

  if (select count(distinct id) from unnest(p_order_ids) id) < v_order_count then
    raise exception 'Una Orden Cashea está repetida en el depósito';
  end if;

  if p_received_ves is null or p_received_ves <= 0 then
    raise exception 'Los bolívares recibidos deben ser mayores a cero';
  end if;

  if p_received_ves <> round(p_received_ves, 2) then
    raise exception 'Los bolívares recibidos admiten como máximo dos decimales';
  end if;

  if p_received_ves >= 1000000000000 then
    raise exception 'Los bolívares recibidos exceden el máximo permitido';
  end if;

  if p_applied_rate is not null then
    if p_applied_rate <= 0 then
      raise exception 'La tasa aplicada debe ser mayor a cero';
    end if;

    if p_applied_rate <> round(p_applied_rate, 4) then
      raise exception 'La tasa aplicada admite como máximo cuatro decimales';
    end if;

    if p_applied_rate >= 100000000 then
      raise exception 'La tasa aplicada excede el máximo permitido';
    end if;
  end if;

  if p_deposit_date is null then
    raise exception 'La fecha del depósito es requerida';
  end if;

  if p_deposit_date > private.business_today() then
    raise exception 'La fecha del depósito no puede ser futura';
  end if;

  perform 1 from public.businesses where id = p_business_id for share;

  with locked_orders as materialized (
    select co.status
    from public.cashea_orders co
    where co.business_id = p_business_id
      and co.id = any(p_order_ids)
    order by co.id
    for update
  )
  select
    count(*),
    count(*) filter (where status = 'collected'),
    count(*) filter (where status = 'voided')
  into v_found_count, v_collected_count, v_voided_count
  from locked_orders;

  if v_found_count < v_order_count then
    raise exception 'Orden Cashea inexistente o perteneciente a otro negocio';
  end if;

  if v_collected_count > 0 then
    raise exception 'Una de las Órdenes Cashea ya está cobrada';
  end if;

  if v_voided_count > 0 then
    raise exception 'Una de las Órdenes Cashea está anulada';
  end if;

  select coalesce(sum(g.expected_net_usd), 0)
  into v_expected_net_usd
  from private.cashea_pending_rate_groups(p_business_id, p_order_ids => p_order_ids) g;

  if v_expected_net_usd > 0 then
    v_raw_implied_rate := nullif(round(p_received_ves / v_expected_net_usd, 4), 0);
    if v_raw_implied_rate is not null and v_raw_implied_rate < 100000000 then
      v_implied_rate := v_raw_implied_rate;
    end if;
  end if;

  insert into public.cashea_deposits (
    business_id,
    deposit_date,
    received_ves,
    applied_rate,
    expected_net_usd,
    implied_rate,
    difference_usd,
    reference,
    created_by
  )
  values (
    p_business_id,
    p_deposit_date,
    p_received_ves,
    p_applied_rate,
    v_expected_net_usd,
    v_implied_rate,
    case when p_applied_rate is not null then v_expected_net_usd - round(p_received_ves / p_applied_rate, 2) end,
    nullif(btrim(p_reference), ''),
    (select auth.uid())
  )
  returning id into v_deposit_id;

  update public.cashea_orders
  set status = 'collected',
      deposit_id = v_deposit_id,
      collected_at = now()
  where business_id = p_business_id
    and id = any(p_order_ids);

  return v_deposit_id;
end;
$$;

CREATE OR REPLACE FUNCTION "private"."register_cashea_deposits_across_businesses"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric DEFAULT NULL::numeric, "p_reference" "text" DEFAULT NULL::"text", "p_report_business_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("business_id" "uuid", "deposit_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_entry_count integer;
  v_distinct_business_count integer;
  v_sum_received_ves numeric := 0;
  v_entry record;
  v_business_id uuid;
  v_order_ids uuid[];
  v_received_ves numeric;
begin
  if not private.has_permission('cashea.manage') then
    raise exception 'Solo un administrador puede registrar un Depósito Cashea';
  end if;

  if p_entries is null or jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) = 0 then
    raise exception 'Selecciona al menos un negocio con Órdenes Cashea';
  end if;

  if p_total_received_ves is null or p_total_received_ves <= 0 then
    raise exception 'Los bolívares recibidos deben ser mayores a cero';
  end if;

  if p_total_received_ves <> round(p_total_received_ves, 2) then
    raise exception 'Los bolívares recibidos admiten como máximo dos decimales';
  end if;

  if p_total_received_ves >= 1000000000000 then
    raise exception 'Los bolívares recibidos exceden el máximo permitido';
  end if;

  if p_report_business_id is not null then
    perform private.require_business_permission(p_report_business_id, 'cashea.manage');
  end if;

  v_entry_count := jsonb_array_length(p_entries);

  for v_entry in
    select value as payload
    from jsonb_array_elements(p_entries)
  loop
    if jsonb_typeof(v_entry.payload) <> 'object' then
      raise exception 'Formato inválido en el desglose del depósito por negocio';
    end if;

    if jsonb_typeof(v_entry.payload->'business_id') <> 'string' then
      raise exception 'Cada entrada del depósito debe indicar un negocio válido';
    end if;

    begin
      v_business_id := (v_entry.payload->>'business_id')::uuid;
    exception
      when invalid_text_representation then
        raise exception 'Cada entrada del depósito debe indicar un negocio válido';
    end;

    if jsonb_typeof(v_entry.payload->'order_ids') <> 'array' then
      raise exception 'Selecciona al menos una Orden Cashea';
    end if;

    if jsonb_typeof(v_entry.payload->'received_ves') <> 'number' then
      raise exception 'Los bolívares recibidos deben ser mayores a cero';
    end if;

    v_received_ves := (v_entry.payload->>'received_ves')::numeric;
    if v_received_ves <= 0 then
      raise exception 'Los bolívares recibidos deben ser mayores a cero';
    end if;

    if v_received_ves <> round(v_received_ves, 2) then
      raise exception 'Los bolívares recibidos admiten como máximo dos decimales';
    end if;

    v_sum_received_ves := v_sum_received_ves + v_received_ves;
  end loop;

  select count(distinct (elem->>'business_id')::uuid)
  into v_distinct_business_count
  from jsonb_array_elements(p_entries) elem;

  if v_distinct_business_count < v_entry_count then
    raise exception 'Un negocio está repetido en el depósito';
  end if;

  if v_sum_received_ves <> p_total_received_ves then
    raise exception 'La suma de bolívares por negocio no coincide con el total recibido';
  end if;

  for v_entry in
    select
      (elem->>'business_id')::uuid as entry_business_id,
      elem->'order_ids' as raw_order_ids,
      (elem->>'received_ves')::numeric as entry_received_ves
    from jsonb_array_elements(p_entries) elem
    order by (elem->>'business_id')::uuid
  loop
    begin
      select coalesce(array_agg(order_id_text::uuid), array[]::uuid[])
      into v_order_ids
      from jsonb_array_elements_text(v_entry.raw_order_ids) as order_id_text;
    exception
      when invalid_text_representation then
        raise exception 'Orden Cashea inexistente o perteneciente a otro negocio';
    end;

    business_id := v_entry.entry_business_id;
    deposit_id := private.register_cashea_deposit(
      v_entry.entry_business_id,
      v_order_ids,
      v_entry.entry_received_ves,
      p_deposit_date,
      p_applied_rate,
      p_reference
    );
    if p_report_business_id is not null and p_report_business_id <> v_entry.entry_business_id then
      update public.cashea_deposits d
      set report_business_id = p_report_business_id
      where d.id = register_cashea_deposits_across_businesses.deposit_id
        and d.business_id = v_entry.entry_business_id;
    end if;
    return next;
  end loop;
end;
$$;

CREATE OR REPLACE FUNCTION "private"."require_business_write_access"("p_business_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if (select auth.uid()) is null then
    raise exception 'Usuario no autenticado';
  end if;

  if not private.has_permission('operations.use') then
    raise exception 'Rol sin permisos operativos';
  end if;

  if not private.can_write_business(p_business_id) then
    raise exception 'Negocio inexistente, inactivo o no autorizado';
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION "private"."revert_cashea_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_reverted_at timestamptz;
  v_rates record;
begin
  perform private.require_business_permission(
    p_business_id, 'cashea.manage',
    'Solo un administrador puede revertir un Depósito Cashea'
  );

  if nullif(btrim(p_note), '') is null then
    raise exception 'La nota de la reversión es requerida';
  end if;

  perform 1 from public.businesses where id = p_business_id for share;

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

  select * into v_rates from private.get_cashea_rates(p_business_id);

  with target_orders as (
    select
      o.id,
      o.iva_pct is null as is_legacy,
      case
        when o.iva_pct is null
          and o.initial_coupon_usd = 0
          and o.coupon_usd > 0
          and o.total_usd > o.coupon_usd
          and o.paid_today_usd > 0
        then least(o.coupon_usd, round(o.coupon_usd * o.paid_today_usd / (o.total_usd - o.coupon_usd), 2))
        else 0::numeric
      end as inferred_initial_coupon_usd
    from public.cashea_orders o
    where o.business_id = p_business_id
      and o.deposit_id = p_deposit_id
    order by o.id
    for update
  ),
  reopened as (
    select
      t.id,
      t.is_legacy,
      case
        when t.inferred_initial_coupon_usd < o.financed_usd then t.inferred_initial_coupon_usd
        else 0::numeric
      end as added_initial_coupon_usd
    from target_orders t
    join public.cashea_orders o on o.id = t.id
  )
  update public.cashea_orders o
  set status = 'pending',
      deposit_id = null,
      collected_at = null,
      iva_pct = case when r.is_legacy then v_rates.iva_pct else o.iva_pct end,
      islr_pct = case when r.is_legacy then v_rates.islr_pct else o.islr_pct end,
      initial_coupon_usd = case
        when r.is_legacy then o.initial_coupon_usd + r.added_initial_coupon_usd
        else o.initial_coupon_usd
      end,
      financed_usd = case
        when r.is_legacy then o.financed_usd - r.added_initial_coupon_usd
        else o.financed_usd
      end,
      expected_net_usd = case
        when r.is_legacy then private.cashea_expected_net(
          o.total_usd,
          o.financed_usd - r.added_initial_coupon_usd,
          o.service_fee_pct,
          o.advance_fee_pct,
          v_rates.iva_pct,
          v_rates.islr_pct,
          o.initial_coupon_usd + r.added_initial_coupon_usd
        )
        else o.expected_net_usd
      end
  from reopened r
  where o.id = r.id;

  update public.cashea_deposits
  set reverted_at = now(),
      reverted_by = (select auth.uid()),
      revert_note = btrim(p_note)
  where business_id = p_business_id
    and id = p_deposit_id;
end;
$$;

CREATE OR REPLACE FUNCTION "private"."set_product_active"("p_business_id" "uuid", "p_product_id" "uuid", "p_active" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_product public.products%rowtype;
  v_date date := (now() at time zone 'America/Caracas')::date;
  v_time time := (now() at time zone 'America/Caracas')::time;
begin
  perform private.require_business_permission(
    p_business_id, 'products.manage',
    'Solo un administrador puede activar o desactivar productos'
  );

  select *
  into v_product
  from public.products
  where business_id = p_business_id
    and id = p_product_id
  for update;

  if not found then
    raise exception 'Producto no encontrado';
  end if;

  if v_product.active is not distinct from p_active then
    return;
  end if;

  update public.products
  set active = p_active,
      updated_at = now()
  where business_id = p_business_id
    and id = p_product_id;

  insert into public.inventory_movements (
    business_id,
    type,
    product_id,
    quantity,
    user_id,
    date,
    time,
    created_at
  )
  values (
    p_business_id,
    case
      when p_active then 'activation'::public.movement_types
      else 'deactivation'::public.movement_types
    end,
    p_product_id,
    0,
    v_actor,
    v_date,
    v_time,
    now()
  );
end;
$$;

CREATE OR REPLACE FUNCTION "private"."update_cashea_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_rates record;
  v_iva_pct numeric(5,2);
  v_islr_pct numeric(5,2);
  v_recalculated integer := 0;
begin
  perform private.require_business_permission(
    p_business_id, 'cashea.configure',
    'Solo un administrador puede cambiar las tasas de Cashea'
  );

  if p_service_fee_pct is null
    or p_advance_fee_pct is null
    or p_service_fee_pct not between 0 and 100
    or p_advance_fee_pct not between 0 and 100
    or (p_iva_pct is not null and p_iva_pct not between 0 and 100)
    or (p_islr_pct is not null and p_islr_pct not between 0 and 100)
  then
    raise exception 'Las tasas de Cashea deben estar entre 0 y 100';
  end if;

  if p_service_fee_pct <> round(p_service_fee_pct, 2)
    or p_advance_fee_pct <> round(p_advance_fee_pct, 2)
    or (p_iva_pct is not null and p_iva_pct <> round(p_iva_pct, 2))
    or (p_islr_pct is not null and p_islr_pct <> round(p_islr_pct, 2))
  then
    raise exception 'Las tasas de Cashea admiten como máximo dos decimales';
  end if;

  perform 1 from public.businesses where id = p_business_id for no key update;

  select * into v_rates from private.get_cashea_rates(p_business_id);

  insert into public.app_settings (
    business_id,
    cashea_service_fee_pct,
    cashea_advance_fee_pct,
    cashea_iva_pct,
    cashea_islr_pct,
    updated_by,
    updated_at
  )
  values (
    p_business_id,
    p_service_fee_pct,
    p_advance_fee_pct,
    coalesce(p_iva_pct, v_rates.iva_pct),
    coalesce(p_islr_pct, v_rates.islr_pct),
    (select auth.uid()),
    now()
  )
  on conflict (business_id) do update
  set cashea_service_fee_pct = excluded.cashea_service_fee_pct,
      cashea_advance_fee_pct = excluded.cashea_advance_fee_pct,
      cashea_iva_pct = coalesce(p_iva_pct, app_settings.cashea_iva_pct),
      cashea_islr_pct = coalesce(p_islr_pct, app_settings.cashea_islr_pct),
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at
  returning cashea_iva_pct, cashea_islr_pct into v_iva_pct, v_islr_pct;

  if coalesce(p_apply_to_pending, false) then
    with locked_pending as (
      select o.id
      from public.cashea_orders o
      where o.business_id = p_business_id
        and o.status = 'pending'
      order by o.id
      for update
    )
    update public.cashea_orders o
    set service_fee_pct = p_service_fee_pct,
        advance_fee_pct = p_advance_fee_pct,
        iva_pct = v_iva_pct,
        islr_pct = v_islr_pct,
        expected_net_usd = private.cashea_expected_net(
          o.total_usd,
          o.financed_usd,
          p_service_fee_pct,
          p_advance_fee_pct,
          v_iva_pct,
          v_islr_pct,
          o.initial_coupon_usd
        )
    from locked_pending lp
    where o.id = lp.id;

    get diagnostics v_recalculated = row_count;
  end if;

  return v_recalculated;
end;
$$;

CREATE OR REPLACE FUNCTION "private"."void_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_status public.cashea_order_status;
  v_order_exchange_rate numeric(12,4);
  v_void_exchange_rate numeric(12,4);
begin
  perform private.require_business_permission(
    p_business_id, 'cashea.manage',
    'Solo un administrador puede anular una Orden Cashea'
  );

  if p_reason is null then
    raise exception 'El motivo de la anulación es requerido';
  end if;

  if nullif(btrim(p_note), '') is null then
    raise exception 'La nota de la anulación es requerida';
  end if;

  select o.status, o.exchange_rate
  into v_status, v_order_exchange_rate
  from public.cashea_orders o
  where o.business_id = p_business_id
    and o.id = p_order_id
  for update;

  if not found then
    raise exception 'Orden Cashea inexistente o perteneciente a otro negocio';
  end if;

  if v_status = 'collected' then
    raise exception 'Una Orden Cashea Cobrada no se anula: primero revierte su depósito';
  end if;

  if v_status = 'voided' then
    raise exception 'La Orden Cashea ya está anulada';
  end if;

  if p_reason = 'customer_return' then
    select er.rate
    into v_void_exchange_rate
    from public.exchange_rates er
    where er.business_id = p_business_id
    order by er.updated_at desc, er.id desc
    limit 1;

    v_void_exchange_rate := coalesce(v_void_exchange_rate, v_order_exchange_rate);
  else
    v_void_exchange_rate := null;
  end if;

  update public.cashea_orders
  set status = 'voided',
      voided_at = now(),
      voided_by = (select auth.uid()),
      void_reason = p_reason,
      void_note = btrim(p_note),
      void_exchange_rate = v_void_exchange_rate
  where business_id = p_business_id
    and id = p_order_id;
end;
$$;

drop function private.require_business_admin_access(uuid, text);
drop function private.has_operational_role();
drop function private.is_admin();
drop function private.current_user_role();
drop function private.is_active_user();
