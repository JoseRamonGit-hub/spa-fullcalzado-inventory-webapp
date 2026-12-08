-- ============================================================================
-- Performance optimization: O(1) InitPlan RLS policies, single-lookup auth
-- helpers, composite/partial indexes, and set-based RPC query rewrites.
-- ============================================================================

-- 1. Single-lookup auth helper functions + accessible_business_ids() for O(1)
--    InitPlan evaluation inside tenant SELECT RLS policies.

CREATE OR REPLACE FUNCTION "private"."is_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1
    from public.users u
    where u.id = (select auth.uid())
      and u.is_active
      and u.role = 'admin'::public.roles
  )
$$;

CREATE OR REPLACE FUNCTION "private"."has_operational_role"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1
    from public.users u
    where u.id = (select auth.uid())
      and u.is_active
      and u.role in ('admin'::public.roles, 'employee'::public.roles)
  )
$$;

CREATE OR REPLACE FUNCTION "private"."has_business_access"("p_business_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1
    from public.users u
    where u.id = (select auth.uid())
      and u.is_active
      and u.role in ('admin'::public.roles, 'employee'::public.roles)
      and (
        u.role = 'admin'::public.roles
        or exists (
          select 1
          from public.user_business_access uba
          where uba.user_id = u.id
            and uba.business_id = p_business_id
        )
      )
  )
$$;

CREATE OR REPLACE FUNCTION "private"."accessible_business_ids"() RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(
    array(
      select uba.business_id
      from public.users u
      join public.user_business_access uba on uba.user_id = u.id
      where u.id = (select auth.uid())
        and u.is_active
        and u.role in ('admin'::public.roles, 'employee'::public.roles)
    ),
    array[]::uuid[]
  )
$$;

ALTER FUNCTION "private"."accessible_business_ids"() OWNER TO "postgres";
REVOKE ALL ON FUNCTION "private"."accessible_business_ids"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."accessible_business_ids"() TO "authenticated";
GRANT ALL ON FUNCTION "private"."accessible_business_ids"() TO "service_role";

-- 2. Rewrite tenant SELECT RLS policies to evaluate auth once per query
--    (InitPlan) instead of calling private.has_business_access(business_id)
--    for every scanned row.

DROP POLICY "app_settings_select" ON "public"."app_settings";
CREATE POLICY "app_settings_select" ON "public"."app_settings"
  FOR SELECT TO "authenticated"
  USING (
    (SELECT "private"."is_admin"())
    OR ("business_id" = ANY ((SELECT "private"."accessible_business_ids"())::uuid[]))
  );

DROP POLICY "cash_close_previous_versions_select" ON "public"."cash_close_previous_versions";
CREATE POLICY "cash_close_previous_versions_select" ON "public"."cash_close_previous_versions"
  FOR SELECT TO "authenticated"
  USING (
    (SELECT "private"."is_admin"())
    OR ("business_id" = ANY ((SELECT "private"."accessible_business_ids"())::uuid[]))
  );

DROP POLICY "cash_closes_select" ON "public"."cash_closes";
CREATE POLICY "cash_closes_select" ON "public"."cash_closes"
  FOR SELECT TO "authenticated"
  USING (
    (SELECT "private"."is_admin"())
    OR ("business_id" = ANY ((SELECT "private"."accessible_business_ids"())::uuid[]))
  );

DROP POLICY "cashea_deposits_select" ON "public"."cashea_deposits";
CREATE POLICY "cashea_deposits_select" ON "public"."cashea_deposits"
  FOR SELECT TO "authenticated"
  USING (
    (SELECT "private"."is_admin"())
    OR ("business_id" = ANY ((SELECT "private"."accessible_business_ids"())::uuid[]))
  );

DROP POLICY "cashea_order_adjustments_select" ON "public"."cashea_order_adjustments";
CREATE POLICY "cashea_order_adjustments_select" ON "public"."cashea_order_adjustments"
  FOR SELECT TO "authenticated"
  USING (
    (SELECT "private"."is_admin"())
    OR ("business_id" = ANY ((SELECT "private"."accessible_business_ids"())::uuid[]))
  );

DROP POLICY "cashea_order_deposit_reversals_select" ON "public"."cashea_order_deposit_reversals";
CREATE POLICY "cashea_order_deposit_reversals_select" ON "public"."cashea_order_deposit_reversals"
  FOR SELECT TO "authenticated"
  USING (
    (SELECT "private"."is_admin"())
    OR ("business_id" = ANY ((SELECT "private"."accessible_business_ids"())::uuid[]))
  );

DROP POLICY "cashea_orders_select" ON "public"."cashea_orders";
CREATE POLICY "cashea_orders_select" ON "public"."cashea_orders"
  FOR SELECT TO "authenticated"
  USING (
    (SELECT "private"."is_admin"())
    OR ("business_id" = ANY ((SELECT "private"."accessible_business_ids"())::uuid[]))
  );

DROP POLICY "exchange_rates_select" ON "public"."exchange_rates";
CREATE POLICY "exchange_rates_select" ON "public"."exchange_rates"
  FOR SELECT TO "authenticated"
  USING (
    (SELECT "private"."is_admin"())
    OR ("business_id" = ANY ((SELECT "private"."accessible_business_ids"())::uuid[]))
  );

DROP POLICY "inventory_movements_select" ON "public"."inventory_movements";
CREATE POLICY "inventory_movements_select" ON "public"."inventory_movements"
  FOR SELECT TO "authenticated"
  USING (
    (SELECT "private"."is_admin"())
    OR ("business_id" = ANY ((SELECT "private"."accessible_business_ids"())::uuid[]))
  );

DROP POLICY "products_select" ON "public"."products";
CREATE POLICY "products_select" ON "public"."products"
  FOR SELECT TO "authenticated"
  USING (
    (SELECT "private"."is_admin"())
    OR ("business_id" = ANY ((SELECT "private"."accessible_business_ids"())::uuid[]))
  );

DROP POLICY "return_items_select" ON "public"."return_items";
CREATE POLICY "return_items_select" ON "public"."return_items"
  FOR SELECT TO "authenticated"
  USING (
    (SELECT "private"."is_admin"())
    OR ("business_id" = ANY ((SELECT "private"."accessible_business_ids"())::uuid[]))
  );

DROP POLICY "returns_select" ON "public"."returns";
CREATE POLICY "returns_select" ON "public"."returns"
  FOR SELECT TO "authenticated"
  USING (
    (SELECT "private"."is_admin"())
    OR ("business_id" = ANY ((SELECT "private"."accessible_business_ids"())::uuid[]))
  );

DROP POLICY "sales_select" ON "public"."sales";
CREATE POLICY "sales_select" ON "public"."sales"
  FOR SELECT TO "authenticated"
  USING (
    (SELECT "private"."is_admin"())
    OR ("business_id" = ANY ((SELECT "private"."accessible_business_ids"())::uuid[]))
  );

DROP POLICY "transactions_select" ON "public"."transactions";
CREATE POLICY "transactions_select" ON "public"."transactions"
  FOR SELECT TO "authenticated"
  USING (
    (SELECT "private"."is_admin"())
    OR ("business_id" = ANY ((SELECT "private"."accessible_business_ids"())::uuid[]))
  );

-- 3. Composite & partial indexes matching hot query access patterns.

CREATE INDEX IF NOT EXISTS "inventory_movements_business_date_created_idx"
  ON "public"."inventory_movements" USING "btree" ("business_id", "date" DESC, "created_at" DESC);

CREATE INDEX IF NOT EXISTS "products_business_low_stock_idx"
  ON "public"."products" USING "btree" ("business_id", "stock", "code", "id")
  WHERE ("active" AND ("stock" <= 3));

CREATE INDEX IF NOT EXISTS "inventory_movements_business_product_exit_date_idx"
  ON "public"."inventory_movements" USING "btree" ("business_id", "product_id", "date" DESC)
  WHERE ("type" = 'exit'::"public"."movement_types");

CREATE INDEX IF NOT EXISTS "inventory_movements_business_product_pos_date_idx"
  ON "public"."inventory_movements" USING "btree" ("business_id", "product_id", "date" ASC)
  WHERE (
    ("type" = ANY (ARRAY['entry'::"public"."movement_types", 'return'::"public"."movement_types", 'edit'::"public"."movement_types"]))
    AND ((COALESCE("stock_before", 0) + "quantity") > 0)
  );

-- Strict prefix of inventory_movements_business_product_created_id_idx.
DROP INDEX IF EXISTS "public"."inventory_movements_business_product_idx";

-- 4. RPC optimizations.

-- 4a. get_dashboard_sales_period: pre-aggregate daily totals before bucket joins.
CREATE OR REPLACE FUNCTION "private"."get_dashboard_sales_period"(
  "p_business_id" "uuid",
  "p_period" "text",
  "p_anchor_date" "date" DEFAULT NULL::"date",
  "p_start_date" "date" DEFAULT NULL::"date",
  "p_end_date" "date" DEFAULT NULL::"date"
) RETURNS TABLE(
  "period" "text",
  "current_start" "date",
  "current_end" "date",
  "comparison_start" "date",
  "comparison_end" "date",
  "current_total_usd" numeric,
  "previous_total_usd" numeric,
  "current_operations" integer,
  "previous_operations" integer,
  "average_ticket_usd" numeric,
  "previous_average_ticket_usd" numeric,
  "bucket_index" integer,
  "bucket_label" "text",
  "bucket_start" "date",
  "bucket_end" "date",
  "is_available" boolean,
  "bucket_total_usd" numeric,
  "comparison_bucket_start" "date",
  "comparison_bucket_end" "date",
  "comparison_bucket_total_usd" numeric
)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_anchor_date date := coalesce(p_anchor_date, (now() at time zone 'America/Caracas')::date);
  v_current_start date;
  v_current_end date := v_anchor_date;
  v_comparison_start date;
  v_comparison_end date;
  v_duration_days integer;
begin
  if p_period not in ('today', 'week', 'month', 'custom') then
    raise exception 'Período de facturación inválido';
  end if;

  if not private.has_business_access(p_business_id)
    or not exists (
      select 1
      from public.businesses business
      where business.id = p_business_id
        and business.is_active
    )
  then
    raise exception 'Negocio inexistente, inactivo o no autorizado';
  end if;

  if p_period = 'today' then
    v_current_start := v_anchor_date;
    v_comparison_start := v_anchor_date - 1;
    v_comparison_end := v_comparison_start;
  elsif p_period = 'week' then
    v_current_start := v_anchor_date - (extract(isodow from v_anchor_date)::integer - 1);
    v_comparison_start := v_current_start - 7;
    v_comparison_end := v_comparison_start + (v_current_end - v_current_start);
  elsif p_period = 'month' then
    v_current_start := date_trunc('month', v_anchor_date)::date;
    v_comparison_start := (v_current_start - interval '1 month')::date;
    v_comparison_end := least(v_comparison_start + (v_current_end - v_current_start), v_current_start - 1);
  else
    if p_start_date is null or p_end_date is null then
      raise exception 'Selecciona una fecha de inicio y una fecha de fin';
    end if;
    if p_end_date < p_start_date then
      raise exception 'La fecha de fin no puede ser anterior al inicio';
    end if;
    if p_start_date > v_anchor_date or p_end_date > v_anchor_date then
      raise exception 'El rango no puede incluir fechas futuras';
    end if;

    v_current_start := p_start_date;
    v_current_end := p_end_date;
    v_duration_days := v_current_end - v_current_start + 1;
    v_comparison_end := v_current_start - 1;
    v_comparison_start := v_comparison_end - (v_duration_days - 1);
  end if;

  return query
  with bucket_definitions as (
    select
      definition.bucket_index,
      definition.bucket_label,
      definition.bucket_start,
      definition.bucket_end,
      definition.bucket_start <= v_anchor_date as is_available
    from (
      select 0, 'Hoy'::text, v_anchor_date, v_anchor_date
      where p_period = 'today'

      union all

      select
        day_offset,
        (array['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'])[day_offset + 1],
        v_current_start + day_offset,
        v_current_start + day_offset
      from generate_series(0, 6) day_offset
      where p_period = 'week'

      union all

      select
        group_index,
        case when group_start = group_end then group_start::text else group_start::text || '–' || group_end::text end,
        v_current_start + (group_start - 1),
        v_current_start + (group_end - 1)
      from (
        select
          group_index,
          1 + group_index * 7 as group_start,
          least(7 + group_index * 7, extract(day from (v_current_start + interval '1 month - 1 day'))::integer)
            as group_end
        from generate_series(0, 4) group_index
      ) month_group
      where p_period = 'month'
        and group_start <= extract(day from (v_current_start + interval '1 month - 1 day'))::integer

      union all

      select
        day_offset,
        to_char(v_current_start + day_offset, 'DD/MM/YY'),
        v_current_start + day_offset,
        v_current_start + day_offset
      from generate_series(0, coalesce(v_duration_days, 0) - 1) day_offset
      where p_period = 'custom' and v_duration_days <= 7

      union all

      select
        group_index,
        case
          when group_start = group_end then to_char(group_start, 'DD/MM/YY')
          else to_char(group_start, 'DD/MM/YY') || '–' || to_char(group_end, 'DD/MM/YY')
        end,
        group_start,
        group_end
      from (
        select
          group_index,
          v_current_start + group_index * 7 as group_start,
          least(v_current_start + group_index * 7 + 6, v_current_end) as group_end
        from generate_series(0, (coalesce(v_duration_days, 0) - 1) / 7) group_index
      ) custom_group
      where p_period = 'custom' and v_duration_days between 8 and 60

      union all

      select
        (row_number() over (order by month_start) - 1)::integer,
        to_char(month_start, 'MM/YYYY'),
        greatest(month_start::date, v_current_start),
        least((month_start + interval '1 month - 1 day')::date, v_current_end)
      from generate_series(
        date_trunc('month', v_current_start::timestamp),
        date_trunc('month', v_current_end::timestamp),
        interval '1 month'
      ) month_start
      where p_period = 'custom' and v_duration_days > 60
    ) definition(bucket_index, bucket_label, bucket_start, bucket_end)
  ),
  comparable_buckets as (
    select
      bucket.*,
      v_comparison_start + (bucket.bucket_start - v_current_start) as comparison_bucket_start,
      least(
        v_comparison_start + (bucket.bucket_end - v_current_start),
        v_comparison_end
      ) as comparison_bucket_end
    from bucket_definitions bucket
  ),
  scoped_lines as (
    select
      transaction_line.date,
      coalesce(transaction_line.total_usd, 0)::numeric as total_usd,
      case
        when transaction_line.sale_id is not null then 'sale:' || transaction_line.sale_id::text
        when transaction_line.return_id is not null then 'return:' || transaction_line.return_id::text
        else 'legacy:' || transaction_line.id::text
      end as operation_key
    from public.transactions transaction_line
    where transaction_line.business_id = p_business_id
      and transaction_line.date between least(v_comparison_start, v_current_start) and v_current_end
  ),
  daily_totals as (
    select
      date,
      sum(total_usd)::numeric as total_usd
    from scoped_lines
    group by date
  ),
  period_summary as (
    select
      coalesce(sum(total_usd) filter (where date between v_current_start and v_current_end), 0)::numeric
        as current_total_usd,
      coalesce(sum(total_usd) filter (where date between v_comparison_start and v_comparison_end), 0)::numeric
        as previous_total_usd,
      count(distinct operation_key) filter (where date between v_current_start and v_current_end)::integer
        as current_operations,
      count(distinct operation_key) filter (where date between v_comparison_start and v_comparison_end)::integer
        as previous_operations
    from scoped_lines
  )
  select
    p_period,
    v_current_start,
    v_current_end,
    v_comparison_start,
    v_comparison_end,
    summary.current_total_usd,
    summary.previous_total_usd,
    summary.current_operations,
    summary.previous_operations,
    case when summary.current_operations = 0 then 0::numeric
      else summary.current_total_usd / summary.current_operations end,
    case when summary.previous_operations = 0 then 0::numeric
      else summary.previous_total_usd / summary.previous_operations end,
    bucket.bucket_index,
    bucket.bucket_label,
    bucket.bucket_start,
    bucket.bucket_end,
    bucket.is_available,
    coalesce(current_bucket.total_usd, 0)::numeric,
    bucket.comparison_bucket_start,
    bucket.comparison_bucket_end,
    coalesce(previous_bucket.total_usd, 0)::numeric
  from period_summary summary
  cross join comparable_buckets bucket
  left join lateral (
    select sum(day_total.total_usd)::numeric as total_usd
    from daily_totals day_total
    where bucket.is_available
      and day_total.date between bucket.bucket_start and least(bucket.bucket_end, v_anchor_date)
  ) current_bucket on true
  left join lateral (
    select sum(day_total.total_usd)::numeric as total_usd
    from daily_totals day_total
    where bucket.is_available
      and bucket.comparison_bucket_start <= bucket.comparison_bucket_end
      and day_total.date between bucket.comparison_bucket_start and bucket.comparison_bucket_end
  ) previous_bucket on true
  order by bucket.bucket_index;
end;
$$;

-- 4b. get_dashboard_top_products: compute period bounds directly instead of
--     running the entire get_dashboard_sales_period query and discarding it.
CREATE OR REPLACE FUNCTION "private"."get_dashboard_top_products"(
  "p_business_id" "uuid",
  "p_period" "text",
  "p_rank_by" "text",
  "p_anchor_date" "date" DEFAULT NULL::"date",
  "p_start_date" "date" DEFAULT NULL::"date",
  "p_end_date" "date" DEFAULT NULL::"date"
) RETURNS TABLE(
  "rank" integer,
  "product_id" "uuid",
  "code" "text",
  "description" "text",
  "units" bigint,
  "gross_usd" numeric,
  "participation_percentage" numeric
)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_anchor_date date := coalesce(p_anchor_date, (now() at time zone 'America/Caracas')::date);
  v_current_start date;
  v_current_end date := v_anchor_date;
begin
  if p_rank_by not in ('units', 'gross_usd') then
    raise exception 'Modo de ranking inválido';
  end if;

  if p_period not in ('today', 'week', 'month', 'custom') then
    raise exception 'Período de facturación inválido';
  end if;

  if not private.has_business_access(p_business_id)
    or not exists (
      select 1
      from public.businesses business
      where business.id = p_business_id
        and business.is_active
    )
  then
    raise exception 'Negocio inexistente, inactivo o no autorizado';
  end if;

  if p_period = 'today' then
    v_current_start := v_anchor_date;
  elsif p_period = 'week' then
    v_current_start := v_anchor_date - (extract(isodow from v_anchor_date)::integer - 1);
  elsif p_period = 'month' then
    v_current_start := date_trunc('month', v_anchor_date)::date;
  else
    if p_start_date is null or p_end_date is null then
      raise exception 'Selecciona una fecha de inicio y una fecha de fin';
    end if;
    if p_end_date < p_start_date then
      raise exception 'La fecha de fin no puede ser anterior al inicio';
    end if;
    if p_start_date > v_anchor_date or p_end_date > v_anchor_date then
      raise exception 'El rango no puede incluir fechas futuras';
    end if;

    v_current_start := p_start_date;
    v_current_end := p_end_date;
  end if;

  return query
  with product_totals as (
    select
      product.id as product_id,
      product.code::text as code,
      product.description::text as description,
      sum(transaction_line.quantity)::bigint as units,
      sum(coalesce(transaction_line.total_usd, transaction_line.price_usd * transaction_line.quantity))::numeric
        as gross_usd
    from public.transactions transaction_line
    join public.products product
      on product.business_id = transaction_line.business_id
      and product.id = transaction_line.product_id
    where transaction_line.business_id = p_business_id
      and transaction_line.date between v_current_start and v_current_end
    group by product.id, product.code, product.description
  ),
  ranked_products as (
    select
      row_number() over (
        order by
          case when p_rank_by = 'units' then total.units end desc,
          case when p_rank_by = 'units' then total.gross_usd end desc,
          case when p_rank_by = 'gross_usd' then total.gross_usd end desc,
          case when p_rank_by = 'gross_usd' then total.units end desc,
          total.code,
          total.product_id
      )::integer as rank,
      total.*,
      case
        when p_rank_by = 'units' and sum(total.units) over () > 0
          then total.units::numeric * 100 / sum(total.units) over ()
        when p_rank_by = 'gross_usd' and sum(total.gross_usd) over () > 0
          then total.gross_usd * 100 / sum(total.gross_usd) over ()
        else 0::numeric
      end as participation_percentage
    from product_totals total
  )
  select
    ranked.rank,
    ranked.product_id,
    ranked.code,
    ranked.description,
    ranked.units,
    ranked.gross_usd,
    ranked.participation_percentage
  from ranked_products ranked
  order by ranked.rank
  limit 10;
end;
$$;

-- 4c. get_product_stagnation: use partial indexes when querying a single
--     product, avoiding a full scan of that product's movement history.
CREATE OR REPLACE FUNCTION "private"."get_product_stagnation"(
  "p_business_id" "uuid",
  "p_product_id" "uuid" DEFAULT NULL::"uuid",
  "p_anchor_date" "date" DEFAULT NULL::"date"
) RETURNS TABLE("product_id" "uuid", "stagnant_since" "date", "stagnant_days" integer)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_anchor_date date := coalesce(p_anchor_date, (now() at time zone 'America/Caracas')::date);
begin
  if not private.has_business_access(p_business_id)
    or not exists (
      select 1
      from public.businesses business
      where business.id = p_business_id
        and business.is_active
    )
  then
    raise exception 'Negocio inexistente, inactivo o no autorizado';
  end if;

  if p_product_id is not null then
    return query
    select
      product.id,
      coalesce(last_exit.date, first_pos.date),
      (v_anchor_date - coalesce(last_exit.date, first_pos.date) - 1)::integer
    from public.products product
    left join lateral (
      select movement.date
      from public.inventory_movements movement
      where movement.business_id = p_business_id
        and movement.product_id = product.id
        and movement.type = 'exit'::public.movement_types
      order by movement.date desc
      limit 1
    ) last_exit on true
    left join lateral (
      select movement.date
      from public.inventory_movements movement
      where last_exit.date is null
        and movement.business_id = p_business_id
        and movement.product_id = product.id
        and movement.type in ('entry'::public.movement_types, 'return'::public.movement_types, 'edit'::public.movement_types)
        and coalesce(movement.stock_before, 0) + movement.quantity > 0
      order by movement.date asc
      limit 1
    ) first_pos on true
    where product.business_id = p_business_id
      and product.id = p_product_id
      and coalesce(last_exit.date, first_pos.date) is not null;
    return;
  end if;

  return query
  with movement_dates as (
    select
      movement.product_id,
      max(movement.date) filter (where movement.type = 'exit') as last_commercial_exit,
      min(movement.date) filter (
        where movement.type in ('entry', 'return', 'edit')
          and coalesce(movement.stock_before, 0) + movement.quantity > 0
      ) as first_positive_stock
    from public.inventory_movements movement
    where movement.business_id = p_business_id
    group by movement.product_id
  )
  select
    movement.product_id,
    coalesce(movement.last_commercial_exit, movement.first_positive_stock),
    (
      v_anchor_date - coalesce(movement.last_commercial_exit, movement.first_positive_stock) - 1
    )::integer
  from movement_dates movement
  join public.products product
    on product.id = movement.product_id
   and product.business_id = p_business_id
  where coalesce(movement.last_commercial_exit, movement.first_positive_stock) is not null;
end;
$$;

-- 4d. get_product_stock_alerts: branch by alert type so low_stock never scans
--     inventory_movements, and stagnant only inspects products with stock > 0.
CREATE OR REPLACE FUNCTION "private"."get_product_stock_alerts"(
  "p_business_id" "uuid",
  "p_alert_type" "text" DEFAULT NULL::"text",
  "p_limit" integer DEFAULT 5,
  "p_anchor_date" "date" DEFAULT NULL::"date"
) RETURNS TABLE(
  "alert_type" "text",
  "alert_rank" integer,
  "product_id" "uuid",
  "business_id" "uuid",
  "code" "text",
  "description" "text",
  "stock" integer,
  "price_usd" numeric,
  "active" boolean,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone,
  "stagnant_since" "date",
  "stagnant_days" integer
)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_anchor_date date := coalesce(p_anchor_date, (now() at time zone 'America/Caracas')::date);
begin
  if p_alert_type is not null and p_alert_type not in ('low_stock', 'stagnant') then
    raise exception 'Estado de inventario inválido';
  end if;

  if p_limit is not null and p_limit < 1 then
    raise exception 'El límite debe ser mayor que cero';
  end if;

  if not private.has_business_access(p_business_id)
    or not exists (
      select 1
      from public.businesses business
      where business.id = p_business_id
        and business.is_active
    )
  then
    raise exception 'Negocio inexistente, inactivo o no autorizado';
  end if;

  if p_alert_type = 'low_stock' then
    return query
    select
      'low_stock'::text as alert_type,
      (row_number() over (order by product.stock, product.code, product.id))::integer as alert_rank,
      product.id as product_id,
      product.business_id,
      product.code::text,
      product.description::text,
      product.stock,
      product.price_usd,
      product.active,
      product.created_at,
      product.updated_at,
      null::date as stagnant_since,
      null::integer as stagnant_days
    from public.products product
    where product.business_id = p_business_id
      and product.active
      and product.stock <= 3
    order by product.stock, product.code, product.id
    limit p_limit;
    return;
  end if;

  if p_alert_type = 'stagnant' then
    return query
    with in_stock_products as (
      select
        product.id,
        product.business_id,
        product.code::text as code,
        product.description::text as description,
        product.stock,
        product.price_usd,
        product.active,
        product.created_at,
        product.updated_at
      from public.products product
      where product.business_id = p_business_id
        and product.stock > 0
    ),
    movement_dates as (
      select
        movement.product_id,
        max(movement.date) filter (where movement.type = 'exit') as last_commercial_exit,
        min(movement.date) filter (
          where movement.type in ('entry', 'return', 'edit')
            and coalesce(movement.stock_before, 0) + movement.quantity > 0
        ) as first_positive_stock
      from public.inventory_movements movement
      join in_stock_products p on p.id = movement.product_id
      where movement.business_id = p_business_id
      group by movement.product_id
    ),
    stagnant_candidates as (
      select
        p.id as product_id,
        p.business_id,
        p.code,
        p.description,
        p.stock,
        p.price_usd,
        p.active,
        p.created_at,
        p.updated_at,
        coalesce(md.last_commercial_exit, md.first_positive_stock) as stagnant_since,
        (v_anchor_date - coalesce(md.last_commercial_exit, md.first_positive_stock) - 1)::integer as stagnant_days
      from in_stock_products p
      join movement_dates md on md.product_id = p.id
      where coalesce(md.last_commercial_exit, md.first_positive_stock) is not null
        and (v_anchor_date - coalesce(md.last_commercial_exit, md.first_positive_stock) - 1) >= 30
    )
    select
      'stagnant'::text as alert_type,
      (row_number() over (order by c.stagnant_since, c.code, c.product_id))::integer as alert_rank,
      c.product_id,
      c.business_id,
      c.code,
      c.description,
      c.stock,
      c.price_usd,
      c.active,
      c.created_at,
      c.updated_at,
      c.stagnant_since,
      c.stagnant_days
    from stagnant_candidates c
    order by c.stagnant_since, c.code, c.product_id
    limit p_limit;
    return;
  end if;

  return query
  with low_stock_ranked as (
    select
      'low_stock'::text as alert_type,
      (row_number() over (order by product.stock, product.code, product.id))::integer as alert_rank,
      product.id as product_id,
      product.business_id,
      product.code::text as code,
      product.description::text as description,
      product.stock,
      product.price_usd,
      product.active,
      product.created_at,
      product.updated_at,
      null::date as stagnant_since,
      null::integer as stagnant_days
    from public.products product
    where product.business_id = p_business_id
      and product.active
      and product.stock <= 3
    order by product.stock, product.code, product.id
    limit p_limit
  ),
  in_stock_products as (
    select
      product.id,
      product.business_id,
      product.code::text as code,
      product.description::text as description,
      product.stock,
      product.price_usd,
      product.active,
      product.created_at,
      product.updated_at
    from public.products product
    where product.business_id = p_business_id
      and product.stock > 0
  ),
  movement_dates as (
    select
      movement.product_id,
      max(movement.date) filter (where movement.type = 'exit') as last_commercial_exit,
      min(movement.date) filter (
        where movement.type in ('entry', 'return', 'edit')
          and coalesce(movement.stock_before, 0) + movement.quantity > 0
      ) as first_positive_stock
    from public.inventory_movements movement
    join in_stock_products p on p.id = movement.product_id
    where movement.business_id = p_business_id
    group by movement.product_id
  ),
  stagnant_ranked as (
    select
      'stagnant'::text as alert_type,
      (row_number() over (
        order by coalesce(md.last_commercial_exit, md.first_positive_stock), p.code, p.id
      ))::integer as alert_rank,
      p.id as product_id,
      p.business_id,
      p.code,
      p.description,
      p.stock,
      p.price_usd,
      p.active,
      p.created_at,
      p.updated_at,
      coalesce(md.last_commercial_exit, md.first_positive_stock) as stagnant_since,
      (v_anchor_date - coalesce(md.last_commercial_exit, md.first_positive_stock) - 1)::integer as stagnant_days
    from in_stock_products p
    join movement_dates md on md.product_id = p.id
    where coalesce(md.last_commercial_exit, md.first_positive_stock) is not null
      and (v_anchor_date - coalesce(md.last_commercial_exit, md.first_positive_stock) - 1) >= 30
    order by coalesce(md.last_commercial_exit, md.first_positive_stock), p.code, p.id
    limit p_limit
  )
  select * from low_stock_ranked
  union all
  select * from stagnant_ranked
  order by alert_type, alert_rank;
end;
$$;

-- 4e. get_sales_period_summary: replace two correlated NOT EXISTS subqueries
--     inside SUM(...) FILTER (...) with a single LEFT JOIN.
CREATE OR REPLACE FUNCTION "private"."get_sales_period_summary"(
  "p_business_id" "uuid",
  "p_from" "date",
  "p_to" "date"
) RETURNS TABLE(
  "sales_count" integer,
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
  v_from date := case when p_from is not null and p_to is not null and p_from > p_to then p_to else p_from end;
  v_to date := case when p_from is not null and p_to is not null and p_from > p_to then p_from else p_to end;
begin
  perform private.require_business_read_access(p_business_id);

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
      (v_from is null or cashea_order.sale_date >= v_from)
        and (v_to is null or cashea_order.sale_date <= v_to)
        and (
          cashea_order.status <> 'voided'
          or (
            cashea_order.void_reason = 'customer_return'
            and (cashea_order.voided_at at time zone 'America/Caracas')::date > cashea_order.sale_date
          )
        ) as is_receivable,
      cashea_order.status = 'voided'
        and cashea_order.void_reason = 'customer_return'
        and (v_from is null or (cashea_order.voided_at at time zone 'America/Caracas')::date >= v_from)
        and (v_to is null or (cashea_order.voided_at at time zone 'America/Caracas')::date <= v_to)
        and cashea_order.sale_date < (cashea_order.voided_at at time zone 'America/Caracas')::date as is_voided_return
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
          and cashea_order.sale_date < (cashea_order.voided_at at time zone 'America/Caracas')::date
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
      coalesce(sum(line.receivable_ves) filter (where line.is_voided_return), 0)::numeric as cashea_voided_return_ves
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

-- 4f. get_unclosed_cash_close_days: replace N+1 LATERAL get_cash_close_summary
--     calls with a single set-based aggregation filtered to unclosed days first.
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
  if not private.has_business_access(p_business_id) then
    raise exception 'Negocio inexistente, inactivo o no autorizado';
  end if;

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
