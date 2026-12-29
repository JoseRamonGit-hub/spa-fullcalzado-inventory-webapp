


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "api";


ALTER SCHEMA "api" OWNER TO "postgres";


CREATE SCHEMA IF NOT EXISTS "cashea";


ALTER SCHEMA "cashea" OWNER TO "postgres";


CREATE SCHEMA IF NOT EXISTS "identity";


ALTER SCHEMA "identity" OWNER TO "postgres";


CREATE SCHEMA IF NOT EXISTS "inventory";


ALTER SCHEMA "inventory" OWNER TO "postgres";


CREATE SCHEMA IF NOT EXISTS "private";


ALTER SCHEMA "private" OWNER TO "postgres";


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE SCHEMA IF NOT EXISTS "returns";


ALTER SCHEMA "returns" OWNER TO "postgres";


CREATE SCHEMA IF NOT EXISTS "sales";


ALTER SCHEMA "sales" OWNER TO "postgres";


CREATE TYPE "public"."app_permission" AS ENUM (
    'operations.use',
    'businesses.all',
    'users.manage',
    'products.manage',
    'returns.refund',
    'cashea.manage',
    'cashea.configure',
    'cashea.attach_past'
);


ALTER TYPE "public"."app_permission" OWNER TO "postgres";


CREATE TYPE "public"."cashea_order_status" AS ENUM (
    'pending',
    'collected',
    'voided'
);


ALTER TYPE "public"."cashea_order_status" OWNER TO "postgres";


CREATE TYPE "public"."cashea_void_reason" AS ENUM (
    'customer_return',
    'registration_error'
);


ALTER TYPE "public"."cashea_void_reason" OWNER TO "postgres";


CREATE TYPE "public"."exchange_modes" AS ENUM (
    'manual',
    'bcv'
);


ALTER TYPE "public"."exchange_modes" OWNER TO "postgres";


CREATE TYPE "public"."movement_types" AS ENUM (
    'entry',
    'exit',
    'return',
    'edit',
    'activation',
    'deactivation'
);


ALTER TYPE "public"."movement_types" OWNER TO "postgres";


CREATE TYPE "public"."return_types" AS ENUM (
    'exchange',
    'refund'
);


ALTER TYPE "public"."return_types" OWNER TO "postgres";


CREATE TYPE "public"."roles" AS ENUM (
    'admin',
    'employee'
);


ALTER TYPE "public"."roles" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."adjust_cashea_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_cashea" "jsonb", "p_note" "text") RETURNS TABLE("id" "uuid", "business_id" "uuid", "sale_id" "uuid", "sale_date" "date", "exchange_rate" numeric, "order_number" "text", "invoice_number" "text", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "coupon_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric, "advance_discount_usd" numeric, "expected_net_usd" numeric, "status" "public"."cashea_order_status", "created_by" "uuid", "created_at" timestamp with time zone, "attached_at" timestamp with time zone, "sale_total_usd" numeric, "discrepancy_usd" numeric, "has_pending_discrepancy" boolean, "adjustment" "jsonb")
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  SELECT * FROM cashea.adjust_order(p_business_id, p_request_id, p_order_id, p_cashea, p_note)
$$;


ALTER FUNCTION "api"."adjust_cashea_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_cashea" "jsonb", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."adjust_product_stock"("p_business_id" "uuid", "p_request_id" "uuid", "p_product_id" "uuid", "p_expected_stock" integer, "p_new_stock" integer, "p_reason" "text") RETURNS TABLE("movement_id" "uuid", "business_id" "uuid", "product_id" "uuid", "user_id" "uuid", "created_at" timestamp with time zone, "stock_before" integer, "stock_after" integer, "quantity" integer, "reason" "text")
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select m.id, m.business_id, m.product_id, m.user_id, m.created_at,
    m.stock_before, m.stock_before + m.quantity, m.quantity, m.adjustment_reason
  from inventory.adjust_product_stock($1, $2, $3, $4, $5, $6) m;
$_$;


ALTER FUNCTION "api"."adjust_product_stock"("p_business_id" "uuid", "p_request_id" "uuid", "p_product_id" "uuid", "p_expected_stock" integer, "p_new_stock" integer, "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."attach_cashea_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") RETURNS TABLE("id" "uuid", "business_id" "uuid", "sale_id" "uuid", "sale_date" "date", "exchange_rate" numeric, "order_number" "text", "invoice_number" "text", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "coupon_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric, "advance_discount_usd" numeric, "expected_net_usd" numeric, "status" "public"."cashea_order_status", "created_by" "uuid", "created_at" timestamp with time zone, "attached_at" timestamp with time zone, "sale_total_usd" numeric, "discrepancy_usd" numeric, "has_pending_discrepancy" boolean)
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  SELECT * FROM cashea.attach_order(p_business_id, p_request_id, p_sale_id, p_cashea)
$$;


ALTER FUNCTION "api"."attach_cashea_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."confirm_cashea_sale"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb", "p_surcharge_usd" numeric DEFAULT 0) RETURNS TABLE("sale_id" "uuid", "business_id" "uuid", "user_id" "uuid", "date" "date", "time" time without time zone, "created_at" timestamp with time zone, "exchange_rate" numeric, "products_total_usd" numeric, "products_total_ves" numeric, "surcharge_usd" numeric, "surcharge_ves" numeric, "total_usd" numeric, "total_ves" numeric, "lines" "jsonb", "cashea_order" "jsonb")
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  select * from sales.confirm_cashea_sale(
    p_business_id,
    p_request_id,
    p_lines,
    p_exchange_rate,
    p_cashea,
    p_surcharge_usd
  );
$$;


ALTER FUNCTION "api"."confirm_cashea_sale"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb", "p_surcharge_usd" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."confirm_exchange"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text" DEFAULT NULL::"text") RETURNS TABLE("return_id" "uuid", "business_id" "uuid", "user_id" "uuid", "type" "public"."return_types", "credit_usd" numeric, "credit_ves" numeric, "new_purchase_usd" numeric, "new_purchase_ves" numeric, "difference_usd" numeric, "difference_ves" numeric, "exchange_rate" numeric, "date" "date", "time" time without time zone, "created_at" timestamp with time zone, "notes" "text", "origin_sale_id" "uuid", "origin_cashea_order_id" "uuid", "replacement_sale_id" "uuid", "returned_items" "jsonb", "exchange_items" "jsonb")
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  select *
  from returns.confirm_exchange(
    p_business_id,
    p_request_id,
    p_returned_items,
    p_exchange_items,
    p_exchange_rate,
    p_notes
  );
$$;


ALTER FUNCTION "api"."confirm_exchange"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."confirm_inventory_entry"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb") RETURNS TABLE("entry_id" "uuid", "business_id" "uuid", "user_id" "uuid", "created_at" timestamp with time zone, "lines" "jsonb")
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  select * from inventory.confirm_entry(p_business_id, p_request_id, p_lines);
$$;


ALTER FUNCTION "api"."confirm_inventory_entry"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."confirm_sale"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb", "p_exchange_rate" numeric, "p_surcharge_usd" numeric DEFAULT 0) RETURNS TABLE("sale_id" "uuid", "business_id" "uuid", "user_id" "uuid", "date" "date", "time" time without time zone, "created_at" timestamp with time zone, "exchange_rate" numeric, "products_total_usd" numeric, "products_total_ves" numeric, "surcharge_usd" numeric, "surcharge_ves" numeric, "total_usd" numeric, "total_ves" numeric, "lines" "jsonb")
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  select * from sales.confirm_sale(
    p_business_id,
    p_request_id,
    p_lines,
    p_exchange_rate,
    p_surcharge_usd
  );
$$;


ALTER FUNCTION "api"."confirm_sale"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb", "p_exchange_rate" numeric, "p_surcharge_usd" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."confirm_standalone_refund"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text" DEFAULT NULL::"text") RETURNS TABLE("return_id" "uuid", "business_id" "uuid", "user_id" "uuid", "type" "public"."return_types", "credit_usd" numeric, "credit_ves" numeric, "difference_usd" numeric, "difference_ves" numeric, "exchange_rate" numeric, "date" "date", "time" time without time zone, "created_at" timestamp with time zone, "notes" "text", "origin_sale_id" "uuid", "origin_cashea_order_id" "uuid", "replacement_sale_id" "uuid", "returned_items" "jsonb")
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  select *
  from returns.confirm_standalone_refund(
    p_business_id,
    p_request_id,
    p_returned_items,
    p_exchange_rate,
    p_notes
  );
$$;


ALTER FUNCTION "api"."confirm_standalone_refund"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."edit_product"("p_business_id" "uuid", "p_product_id" "uuid", "p_code" character varying DEFAULT NULL::character varying, "p_description" character varying DEFAULT NULL::character varying, "p_price_usd" numeric DEFAULT NULL::numeric) RETURNS "void"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select inventory.edit_product($1, $2, $3, $4, $5);
$_$;


ALTER FUNCTION "api"."edit_product"("p_business_id" "uuid", "p_product_id" "uuid", "p_code" character varying, "p_description" character varying, "p_price_usd" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."get_cashea_collection_status"("p_business_id" "uuid", "p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date") RETURNS TABLE("sale_date" "date", "orders_count" integer, "collected_count" integer)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  SELECT * FROM cashea.get_collection_status(p_business_id, p_from, p_to)
$$;


ALTER FUNCTION "api"."get_cashea_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."get_cashea_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid") RETURNS TABLE("id" "uuid", "business_id" "uuid", "deposit_date" "date", "received_ves" numeric, "applied_rate" numeric, "original_net_usd" numeric, "expected_net_usd" numeric, "implied_rate" numeric, "difference_usd" numeric, "reference" "text", "report_business_id" "uuid", "report_business_name" "text", "report_adjustments" "jsonb", "adjustment_note" "text", "created_by" "uuid", "created_by_fullname" "text", "created_at" timestamp with time zone, "reverted_at" timestamp with time zone, "reverted_by" "uuid", "reverted_by_fullname" "text", "revert_note" "text", "orders" "jsonb")
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $_$
  SELECT * FROM cashea.get_deposit($1, $2)
$_$;


ALTER FUNCTION "api"."get_cashea_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."get_cashea_order_detail"("p_business_id" "uuid", "p_order_id" "uuid") RETURNS TABLE("id" "uuid", "business_id" "uuid", "sale_id" "uuid", "sale_date" "date", "exchange_rate" numeric, "order_number" "text", "invoice_number" "text", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "coupon_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric, "advance_discount_usd" numeric, "expected_net_usd" numeric, "status" "public"."cashea_order_status", "deposit_id" "uuid", "collected_at" timestamp with time zone, "voided_at" timestamp with time zone, "voided_by" "uuid", "void_reason" "public"."cashea_void_reason", "void_note" "text", "created_by" "uuid", "created_at" timestamp with time zone, "attached_at" timestamp with time zone, "void_exchange_rate" numeric, "deposit" "jsonb", "adjustments" "jsonb", "deposit_reversals" "jsonb", "sale_total_usd" numeric, "discrepancy_usd" numeric, "has_pending_discrepancy" boolean, "has_adjustments" boolean, "void_operator" "jsonb")
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  SELECT * FROM cashea.get_order_detail(p_business_id, p_order_id)
$$;


ALTER FUNCTION "api"."get_cashea_order_detail"("p_business_id" "uuid", "p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."get_cashea_orders_for_cash_close"("p_business_id" "uuid", "p_date" "date", "p_closed_at" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS TABLE("id" "uuid", "business_id" "uuid", "sale_id" "uuid", "sale_date" "date", "exchange_rate" numeric, "order_number" "text", "invoice_number" "text", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "coupon_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "paid_today_ves" numeric, "receivable_ves" numeric, "service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric, "advance_discount_usd" numeric, "expected_net_usd" numeric, "status" "public"."cashea_order_status", "deposit_id" "uuid", "collected_at" timestamp with time zone, "voided_at" timestamp with time zone, "voided_by" "uuid", "void_reason" "public"."cashea_void_reason", "void_note" "text", "created_by" "uuid", "created_at" timestamp with time zone, "attached_at" timestamp with time zone, "void_exchange_rate" numeric, "report_business_id" "uuid", "report_business_name" "text", "sale_lines" "jsonb", "sale_total_usd" numeric, "sale_total_ves" numeric, "discrepancy_usd" numeric, "has_pending_discrepancy" boolean, "has_adjustments" boolean, "preserves_sale_billed_total" boolean)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  SELECT * FROM cashea.get_orders_for_cash_close(p_business_id, p_date, p_closed_at)
$$;


ALTER FUNCTION "api"."get_cashea_orders_for_cash_close"("p_business_id" "uuid", "p_date" "date", "p_closed_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."get_cashea_orders_for_reconciliation"("p_business_id" "uuid", "p_from" "date", "p_to" "date", "p_order_numbers" "text"[] DEFAULT ARRAY[]::"text"[]) RETURNS TABLE("id" "uuid", "business_id" "uuid", "sale_id" "uuid", "sale_date" "date", "exchange_rate" numeric, "order_number" "text", "invoice_number" "text", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "coupon_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric, "advance_discount_usd" numeric, "expected_net_usd" numeric, "status" "public"."cashea_order_status", "deposit_id" "uuid", "collected_at" timestamp with time zone, "voided_at" timestamp with time zone, "voided_by" "uuid", "void_reason" "public"."cashea_void_reason", "void_note" "text", "created_by" "uuid", "created_at" timestamp with time zone, "attached_at" timestamp with time zone, "void_exchange_rate" numeric, "sale_total_usd" numeric, "discrepancy_usd" numeric, "has_pending_discrepancy" boolean, "has_adjustments" boolean, "deposit" "jsonb")
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $_$
  SELECT * FROM cashea.get_orders_for_reconciliation($1, $2, $3, $4)
$_$;


ALTER FUNCTION "api"."get_cashea_orders_for_reconciliation"("p_business_id" "uuid", "p_from" "date", "p_to" "date", "p_order_numbers" "text"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."get_cashea_receivable_summary"("p_business_id" "uuid", "p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date") RETURNS TABLE("financed_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "expected_net_usd" numeric, "orders_count" integer, "oldest_sale_date" "date", "total_usd" numeric, "paid_today_usd" numeric, "service_fee_usd" numeric, "iva_usd" numeric, "islr_usd" numeric, "advance_discount_usd" numeric)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  SELECT * FROM cashea.get_receivable_summary(p_business_id, p_from, p_to)
$$;


ALTER FUNCTION "api"."get_cashea_receivable_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."get_cashea_settings"("p_business_id" "uuid") RETURNS TABLE("business_id" "uuid", "service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric, "updated_by" "uuid", "updated_at" timestamp with time zone)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  SELECT * FROM cashea.get_settings(p_business_id)
$$;


ALTER FUNCTION "api"."get_cashea_settings"("p_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."get_current_exchange_rate"("p_business_id" "uuid") RETURNS TABLE("id" "uuid", "business_id" "uuid", "rate" numeric, "source" "public"."exchange_modes", "updated_by" "uuid", "updated_at" timestamp with time zone)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select * from private.get_current_exchange_rate(p_business_id)
$$;


ALTER FUNCTION "api"."get_current_exchange_rate"("p_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."get_inventory_entry"("p_business_id" "uuid", "p_movement_id" "uuid") RETURNS TABLE("entry_id" "uuid", "business_id" "uuid", "created_at" timestamp with time zone, "author_name" "text", "lines" "jsonb")
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select * from inventory.get_entry(p_business_id, p_movement_id);
$$;


ALTER FUNCTION "api"."get_inventory_entry"("p_business_id" "uuid", "p_movement_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."get_product_history"("p_business_id" "uuid", "p_product_id" "uuid", "p_start_date" "date" DEFAULT NULL::"date", "p_end_date" "date" DEFAULT NULL::"date", "p_show_all" boolean DEFAULT false) RETURNS TABLE("id" "uuid", "business_id" "uuid", "product_id" "uuid", "user_id" "uuid", "type" "public"."movement_types", "quantity" integer, "date" "date", "time" time without time zone, "created_at" timestamp with time zone, "sale_id" "uuid", "return_id" "uuid", "stock_before" integer, "price_usd" numeric, "price_usd_before" numeric, "description_before" "text", "adjustment_reason" "text", "user_fullname" "text", "is_replacement_exit" boolean, "cashea_order_id" "uuid", "cashea_order_number" "text", "cashea_order_status" "public"."cashea_order_status", "cashea_order_void_reason" "public"."cashea_void_reason", "code_before" "text", "code_after" "text", "description_after" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $_$
  select * from inventory.get_product_history($1, $2, $3, $4, $5);
$_$;


ALTER FUNCTION "api"."get_product_history"("p_business_id" "uuid", "p_product_id" "uuid", "p_start_date" "date", "p_end_date" "date", "p_show_all" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text", "p_limit" integer DEFAULT NULL::integer) RETURNS TABLE("alert_type" "text", "alert_rank" integer, "product_id" "uuid", "business_id" "uuid", "code" "text", "description" "text", "stock" integer, "price_usd" numeric, "active" boolean, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "stagnant_since" "date", "stagnant_days" integer)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select * from inventory.get_product_stock_alerts(p_business_id, p_alert_type, p_limit)
$$;


ALTER FUNCTION "api"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text", "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."get_product_stock_status"("p_business_id" "uuid", "p_product_id" "uuid") RETURNS TABLE("id" "uuid", "business_id" "uuid", "code" "text", "description" "text", "stock" integer, "price_usd" numeric, "active" boolean, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "stagnant_since" "date", "stagnant_days" integer, "has_commercial_exit" boolean, "is_low_stock" boolean, "is_stagnant" boolean, "last_sale_at" timestamp with time zone)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select s.*, (
    select m.created_at
    from public.inventory_movements m
    where m.business_id = s.business_id and m.product_id = s.id and m.type = 'exit'
      and m.return_id is null
      and not exists (
        select 1 from public.returns r
        where r.business_id = m.business_id and r.replacement_sale_id = m.sale_id
      )
    order by m.created_at desc, m.id desc limit 1
  )
  from inventory.get_product_stock_status(p_business_id, p_product_id, null) s
  where s.id = p_product_id
$$;


ALTER FUNCTION "api"."get_product_stock_status"("p_business_id" "uuid", "p_product_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."get_sales_summary"("p_business_id" "uuid", "p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date") RETURNS TABLE("sales_count" integer, "total_usd" numeric, "total_ves" numeric, "total_returns_usd" numeric, "total_returns_ves" numeric, "cashea_receivable_usd" numeric, "cashea_receivable_ves" numeric, "cashea_voided_return_usd" numeric, "cashea_voided_return_ves" numeric, "net_usd" numeric, "net_ves" numeric)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  SELECT * FROM private.get_sales_summary(p_business_id, p_from, p_to)
$$;


ALTER FUNCTION "api"."get_sales_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."list_managed_users"() RETURNS TABLE("id" "uuid", "email" "text", "fullname" "text", "role" "public"."roles", "is_active" boolean, "default_business_id" "uuid", "business_ids" "uuid"[], "created_at" timestamp with time zone, "updated_at" timestamp with time zone)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select * from identity.list_managed_users()
$$;


ALTER FUNCTION "api"."list_managed_users"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."users" (
    "id" "uuid" NOT NULL,
    "role" "public"."roles" DEFAULT 'employee'::"public"."roles" NOT NULL,
    "email" character varying(120) NOT NULL,
    "fullname" character varying(120) NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "default_business_id" "uuid" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL
);


ALTER TABLE "public"."users" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."my_access"() RETURNS TABLE("profile" "public"."users", "permissions" "public"."app_permission"[], "business_ids" "uuid"[])
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select * from identity.my_access()
$$;


ALTER FUNCTION "api"."my_access"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."record_exchange_rate"("p_business_id" "uuid", "p_rate" numeric, "p_source" "public"."exchange_modes" DEFAULT 'manual'::"public"."exchange_modes") RETURNS TABLE("id" "uuid", "business_id" "uuid", "rate" numeric, "source" "public"."exchange_modes", "updated_by" "uuid", "updated_at" timestamp with time zone)
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  select * from private.record_exchange_rate(p_business_id, p_rate, p_source)
$$;


ALTER FUNCTION "api"."record_exchange_rate"("p_business_id" "uuid", "p_rate" numeric, "p_source" "public"."exchange_modes") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."register_cashea_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_expected_original_net_usd" numeric, "p_applied_rate" numeric DEFAULT NULL::numeric, "p_reference" "text" DEFAULT NULL::"text") RETURNS TABLE("deposit_id" "uuid", "business_id" "uuid", "deposit_date" "date", "received_ves" numeric, "applied_rate" numeric, "original_net_usd" numeric, "expected_net_usd" numeric, "implied_rate" numeric, "difference_usd" numeric, "reference" "text", "report_business_id" "uuid", "report_adjustments" "jsonb", "adjustment_note" "text", "created_by" "uuid", "created_at" timestamp with time zone, "order_ids" "uuid"[])
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  SELECT * FROM cashea.register_deposit($1, $2, $3, $4, $5, $6, $7, $8)
$_$;


ALTER FUNCTION "api"."register_cashea_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_expected_original_net_usd" numeric, "p_applied_rate" numeric, "p_reference" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."register_cashea_deposits"("p_report_business_id" "uuid", "p_request_id" "uuid", "p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric DEFAULT NULL::numeric, "p_reference" "text" DEFAULT NULL::"text", "p_adjustments" "jsonb" DEFAULT NULL::"jsonb", "p_adjustment_note" "text" DEFAULT NULL::"text") RETURNS TABLE("deposit_id" "uuid", "business_id" "uuid", "deposit_date" "date", "received_ves" numeric, "applied_rate" numeric, "original_net_usd" numeric, "expected_net_usd" numeric, "implied_rate" numeric, "difference_usd" numeric, "reference" "text", "report_business_id" "uuid", "report_adjustments" "jsonb", "adjustment_note" "text", "created_by" "uuid", "created_at" timestamp with time zone, "order_ids" "uuid"[])
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  SELECT * FROM cashea.register_deposits($1, $2, $3, $4, $5, $6, $7, $8, $9)
$_$;


ALTER FUNCTION "api"."register_cashea_deposits"("p_report_business_id" "uuid", "p_request_id" "uuid", "p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_adjustments" "jsonb", "p_adjustment_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."revert_cashea_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") RETURNS TABLE("deposit_id" "uuid", "business_id" "uuid", "deposit_date" "date", "received_ves" numeric, "applied_rate" numeric, "original_net_usd" numeric, "expected_net_usd" numeric, "implied_rate" numeric, "difference_usd" numeric, "reference" "text", "report_business_id" "uuid", "report_adjustments" "jsonb", "adjustment_note" "text", "created_by" "uuid", "created_at" timestamp with time zone, "reverted_at" timestamp with time zone, "reverted_by" "uuid", "revert_note" "text", "reopened_order_ids" "uuid"[])
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  SELECT * FROM cashea.revert_deposit($1, $2, $3, $4)
$_$;


ALTER FUNCTION "api"."revert_cashea_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."set_product_active"("p_business_id" "uuid", "p_product_id" "uuid", "p_active" boolean) RETURNS "void"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select inventory.set_product_active($1, $2, $3);
$_$;


ALTER FUNCTION "api"."set_product_active"("p_business_id" "uuid", "p_product_id" "uuid", "p_active" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."update_cashea_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean DEFAULT false, "p_iva_pct" numeric DEFAULT NULL::numeric, "p_islr_pct" numeric DEFAULT NULL::numeric) RETURNS TABLE("business_id" "uuid", "service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric, "updated_by" "uuid", "updated_at" timestamp with time zone, "recalculated_count" integer)
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  SELECT * FROM cashea.update_settings(
    p_business_id,
    p_service_fee_pct,
    p_advance_fee_pct,
    p_apply_to_pending,
    p_iva_pct,
    p_islr_pct
  )
$$;


ALTER FUNCTION "api"."update_cashea_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."update_user"("p_user_id" "uuid", "p_fullname" "text", "p_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") RETURNS TABLE("id" "uuid", "email" "text", "fullname" "text", "role" "public"."roles", "is_active" boolean, "default_business_id" "uuid", "business_ids" "uuid"[], "created_at" timestamp with time zone, "updated_at" timestamp with time zone)
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select * from identity.update_user($1, $2, $3, $4, $5, $6)
$_$;


ALTER FUNCTION "api"."update_user"("p_user_id" "uuid", "p_fullname" "text", "p_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."void_cashea_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") RETURNS TABLE("id" "uuid", "business_id" "uuid", "sale_id" "uuid", "sale_date" "date", "order_number" "text", "invoice_number" "text", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "coupon_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "status" "public"."cashea_order_status", "voided_at" timestamp with time zone, "voided_by" "uuid", "void_reason" "public"."cashea_void_reason", "void_note" "text", "void_exchange_rate" numeric, "can_reattach" boolean)
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  SELECT * FROM cashea.void_order(p_business_id, p_request_id, p_order_id, p_reason, p_note)
$$;


ALTER FUNCTION "api"."void_cashea_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."adjust_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_cashea" "jsonb", "p_note" "text") RETURNS TABLE("id" "uuid", "business_id" "uuid", "sale_id" "uuid", "sale_date" "date", "exchange_rate" numeric, "order_number" "text", "invoice_number" "text", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "coupon_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric, "advance_discount_usd" numeric, "expected_net_usd" numeric, "status" "public"."cashea_order_status", "created_by" "uuid", "created_at" timestamp with time zone, "attached_at" timestamp with time zone, "sale_total_usd" numeric, "discrepancy_usd" numeric, "has_pending_discrepancy" boolean, "adjustment" "jsonb")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_order public.cashea_orders%rowtype;
  v_note text := btrim(p_note);
  v_order_number text;
  v_invoice_number text;
  v_total_usd numeric(12,2);
  v_paid_today_usd numeric(12,2);
  v_financed_usd numeric(12,2);
  v_coupon_usd numeric(12,2);
  v_initial_coupon_usd numeric(12,2);
  v_sale_total_usd numeric;
  v_request_payload jsonb;
  v_request cashea.order_adjust_requests%rowtype;
  v_adjustment_id uuid;
  v_constraint text;
BEGIN
  PERFORM private.require_business_permission(
    p_business_id,
    'cashea.manage',
    'Solo un administrador puede ajustar una Orden Cashea'
  );

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'Falta la clave de confirmación del ajuste.';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'La Orden Cashea es requerida para el ajuste.';
  END IF;

  IF nullif(v_note, '') IS NULL THEN
    RAISE EXCEPTION 'La nota del ajuste es requerida';
  END IF;

  IF p_cashea IS NULL OR jsonb_typeof(p_cashea) <> 'object' THEN
    RAISE EXCEPTION 'Los datos de la Orden Cashea son requeridos';
  END IF;

  IF p_cashea - ARRAY[
    'order_number',
    'invoice_number',
    'total_usd',
    'paid_today_usd',
    'financed_usd',
    'coupon_usd',
    'initial_coupon_usd'
  ] <> '{}'::jsonb THEN
    RAISE EXCEPTION 'La Orden Cashea contiene campos no admitidos';
  END IF;

  PERFORM private.validate_cashea_order_input(p_cashea);

  v_order_number := btrim(p_cashea->>'order_number');
  v_invoice_number := btrim(p_cashea->>'invoice_number');
  v_total_usd := (p_cashea->>'total_usd')::numeric(12,2);
  v_paid_today_usd := (p_cashea->>'paid_today_usd')::numeric(12,2);
  v_financed_usd := (p_cashea->>'financed_usd')::numeric(12,2);
  v_coupon_usd := COALESCE((p_cashea->>'coupon_usd')::numeric(12,2), 0::numeric(12,2));
  v_initial_coupon_usd := COALESCE((p_cashea->>'initial_coupon_usd')::numeric(12,2), 0::numeric(12,2));

  v_request_payload := jsonb_build_object(
    'order_id', p_order_id,
    'order_number', v_order_number,
    'invoice_number', v_invoice_number,
    'total_usd', v_total_usd,
    'paid_today_usd', v_paid_today_usd,
    'financed_usd', v_financed_usd,
    'coupon_usd', v_coupon_usd,
    'initial_coupon_usd', v_initial_coupon_usd,
    'note', v_note
  );

  SELECT *
  INTO v_order
  FROM public.cashea_orders o
  WHERE o.business_id = p_business_id
    AND o.id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orden Cashea inexistente o perteneciente a otro negocio';
  END IF;

  INSERT INTO cashea.order_adjust_requests (
    business_id,
    user_id,
    request_id,
    order_id,
    request_payload
  )
  VALUES (
    p_business_id,
    v_actor,
    p_request_id,
    p_order_id,
    v_request_payload
  )
  ON CONFLICT ON CONSTRAINT order_adjust_requests_pkey DO NOTHING
  RETURNING * INTO v_request;

  IF NOT FOUND THEN
    SELECT r.* INTO STRICT v_request
    FROM cashea.order_adjust_requests r
    WHERE r.business_id = p_business_id
      AND r.user_id = v_actor
      AND r.request_id = p_request_id;

    IF v_request.request_payload IS DISTINCT FROM v_request_payload THEN
      RAISE EXCEPTION 'La clave de confirmación ya se usó con otro ajuste de Orden Cashea.';
    END IF;

    RETURN QUERY SELECT * FROM cashea.adjust_order_receipt(p_business_id, v_request.order_id, v_request.adjustment_id);
    RETURN;
  END IF;

  IF v_order.status = 'collected'::public.cashea_order_status THEN
    RAISE EXCEPTION 'Una Orden Cashea Cobrada no se ajusta: primero revierte su depósito';
  END IF;

  IF v_order.status = 'voided'::public.cashea_order_status THEN
    RAISE EXCEPTION 'Una Orden Cashea Anulada no se ajusta';
  END IF;

  IF v_order.sale_id IS NULL THEN
    RAISE EXCEPTION 'La orden pertenece a un grupo histórico. Revisa el grupo completo antes de corregirla.';
  END IF;

  IF (
    v_order.order_number,
    v_order.invoice_number,
    v_order.total_usd,
    v_order.paid_today_usd,
    v_order.financed_usd,
    v_order.coupon_usd,
    v_order.initial_coupon_usd
  ) = (
    v_order_number,
    v_invoice_number,
    v_total_usd,
    v_paid_today_usd,
    v_financed_usd,
    v_coupon_usd,
    v_initial_coupon_usd
  ) THEN
    RAISE EXCEPTION 'El ajuste no cambia ningún dato de la Orden Cashea';
  END IF;

  SELECT
    COALESCE(s.surcharge_usd, 0) + COALESCE((
      SELECT sum(t.total_usd)
      FROM public.transactions t
      WHERE t.business_id = p_business_id
        AND t.sale_id = v_order.sale_id
        AND t.return_id IS NULL
    ), 0)
  INTO v_sale_total_usd
  FROM public.sales s
  WHERE s.business_id = p_business_id
    AND s.id = v_order.sale_id;

  PERFORM private.validate_cashea_receivable_cap(v_financed_usd, v_initial_coupon_usd, COALESCE(v_sale_total_usd, 0));

  BEGIN
    UPDATE public.cashea_orders
    SET order_number = v_order_number,
        invoice_number = v_invoice_number,
        coupon_usd = v_coupon_usd,
        initial_coupon_usd = v_initial_coupon_usd,
        total_usd = v_total_usd,
        paid_today_usd = v_paid_today_usd,
        financed_usd = v_financed_usd,
        expected_net_usd = cashea.expected_net(
          v_total_usd,
          v_financed_usd,
          v_order.service_fee_pct,
          v_order.advance_fee_pct,
          v_order.iva_pct,
          v_order.islr_pct,
          v_initial_coupon_usd
        )
    WHERE public.cashea_orders.business_id = p_business_id
      AND public.cashea_orders.id = p_order_id;
  EXCEPTION
    WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;

      IF v_constraint = 'cashea_orders_business_order_number_active_key' THEN
        RAISE EXCEPTION 'Ya existe una Orden Cashea con ese número en este negocio';
      END IF;

      RAISE;
  END;

  INSERT INTO public.cashea_order_adjustments (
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
    created_by,
    created_at
  )
  VALUES (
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
    v_total_usd,
    v_order.paid_today_usd,
    v_paid_today_usd,
    v_order.financed_usd,
    v_financed_usd,
    v_note,
    v_actor,
    GREATEST(
      now(),
      COALESCE(
        (
          SELECT max(a.created_at) + interval '1 microsecond'
          FROM public.cashea_order_adjustments a
          WHERE a.business_id = p_business_id
            AND a.order_id = p_order_id
        ),
        now()
      )
    )
  )
  RETURNING public.cashea_order_adjustments.id INTO v_adjustment_id;

  UPDATE cashea.order_adjust_requests r
  SET adjustment_id = v_adjustment_id
  WHERE r.business_id = p_business_id
    AND r.user_id = v_actor
    AND r.request_id = p_request_id;

  RETURN QUERY SELECT * FROM cashea.adjust_order_receipt(p_business_id, p_order_id, v_adjustment_id);
END;
$$;


ALTER FUNCTION "cashea"."adjust_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_cashea" "jsonb", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."adjust_order_receipt"("p_business_id" "uuid", "p_order_id" "uuid", "p_adjustment_id" "uuid") RETURNS TABLE("id" "uuid", "business_id" "uuid", "sale_id" "uuid", "sale_date" "date", "exchange_rate" numeric, "order_number" "text", "invoice_number" "text", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "coupon_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric, "advance_discount_usd" numeric, "expected_net_usd" numeric, "status" "public"."cashea_order_status", "created_by" "uuid", "created_at" timestamp with time zone, "attached_at" timestamp with time zone, "sale_total_usd" numeric, "discrepancy_usd" numeric, "has_pending_discrepancy" boolean, "adjustment" "jsonb")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT
    o.id,
    o.business_id,
    o.sale_id,
    o.sale_date,
    o.exchange_rate,
    o.order_number,
    o.invoice_number,
    o.total_usd,
    o.paid_today_usd,
    o.financed_usd,
    o.coupon_usd,
    o.initial_coupon_usd,
    o.receivable_usd,
    o.service_fee_pct,
    o.advance_fee_pct,
    o.iva_pct,
    o.islr_pct,
    o.advance_discount_usd,
    o.expected_net_usd,
    o.status,
    o.created_by,
    o.created_at,
    o.attached_at,
    o.sale_total_usd,
    o.discrepancy_usd,
    o.has_pending_discrepancy,
    (
      SELECT cashea.adjustment_audit_json(a, au.fullname::text)
      FROM public.cashea_order_adjustments a
      LEFT JOIN public.users au
        ON au.id = a.created_by
      WHERE a.business_id = o.business_id
        AND a.order_id = o.id
        AND a.id = p_adjustment_id
    ) AS adjustment
  FROM cashea.orders o
  WHERE o.business_id = p_business_id
    AND o.id = p_order_id;
$$;


ALTER FUNCTION "cashea"."adjust_order_receipt"("p_business_id" "uuid", "p_order_id" "uuid", "p_adjustment_id" "uuid") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cashea_order_adjustments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "business_id" "uuid" NOT NULL,
    "order_id" "uuid" NOT NULL,
    "previous_order_number" "text" NOT NULL,
    "new_order_number" "text" NOT NULL,
    "previous_invoice_number" "text" NOT NULL,
    "new_invoice_number" "text" NOT NULL,
    "previous_total_usd" numeric(12,2) NOT NULL,
    "new_total_usd" numeric(12,2) NOT NULL,
    "previous_paid_today_usd" numeric(12,2) NOT NULL,
    "new_paid_today_usd" numeric(12,2) NOT NULL,
    "previous_financed_usd" numeric(12,2) NOT NULL,
    "new_financed_usd" numeric(12,2) NOT NULL,
    "note" "text" NOT NULL,
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "previous_coupon_usd" numeric(12,2),
    "new_coupon_usd" numeric(12,2),
    "previous_initial_coupon_usd" numeric(12,2),
    "new_initial_coupon_usd" numeric(12,2),
    CONSTRAINT "cashea_order_adjustments_coupon_usd_check" CHECK (((("previous_coupon_usd" IS NULL) OR ("previous_coupon_usd" >= (0)::numeric)) AND (("new_coupon_usd" IS NULL) OR ("new_coupon_usd" >= (0)::numeric)))),
    CONSTRAINT "cashea_order_adjustments_note_check" CHECK (("btrim"("note") <> ''::"text"))
);


ALTER TABLE "public"."cashea_order_adjustments" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."adjustment_audit_json"("a" "public"."cashea_order_adjustments", "p_operator_fullname" "text") RETURNS "jsonb"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  SELECT jsonb_build_object(
    'id', a.id,
    'created_at', a.created_at,
    'created_by', a.created_by,
    'operator', CASE
      WHEN p_operator_fullname IS NOT NULL THEN jsonb_build_object('fullname', p_operator_fullname)
      ELSE NULL
    END,
    'note', a.note,
    'previous_order_number', a.previous_order_number,
    'new_order_number', a.new_order_number,
    'previous_invoice_number', a.previous_invoice_number,
    'new_invoice_number', a.new_invoice_number,
    'previous_total_usd', a.previous_total_usd,
    'new_total_usd', a.new_total_usd,
    'previous_paid_today_usd', a.previous_paid_today_usd,
    'new_paid_today_usd', a.new_paid_today_usd,
    'previous_financed_usd', a.previous_financed_usd,
    'new_financed_usd', a.new_financed_usd,
    'previous_coupon_usd', a.previous_coupon_usd,
    'new_coupon_usd', a.new_coupon_usd,
    'previous_initial_coupon_usd', a.previous_initial_coupon_usd,
    'new_initial_coupon_usd', a.new_initial_coupon_usd
  );
$$;


ALTER FUNCTION "cashea"."adjustment_audit_json"("a" "public"."cashea_order_adjustments", "p_operator_fullname" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."apply_deposit_reversal"("p_business_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") RETURNS TABLE("deposit_id" "uuid", "business_id" "uuid", "deposit_date" "date", "received_ves" numeric, "applied_rate" numeric, "original_net_usd" numeric, "expected_net_usd" numeric, "implied_rate" numeric, "difference_usd" numeric, "reference" "text", "report_business_id" "uuid", "report_adjustments" "jsonb", "adjustment_note" "text", "created_by" "uuid", "created_at" timestamp with time zone, "reverted_at" timestamp with time zone, "reverted_by" "uuid", "revert_note" "text", "reopened_order_ids" "uuid"[])
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_note text := nullif(btrim(p_note), '');
  v_reverted_at timestamptz;
  v_rates record;
  v_reopened_order_ids uuid[];
  v_deposit public.cashea_deposits%ROWTYPE;
BEGIN
  PERFORM private.require_business_permission(
    p_business_id,
    'cashea.manage',
    'Solo un administrador puede revertir un Depósito Cashea'
  );

  IF v_note IS NULL THEN
    RAISE EXCEPTION 'La nota de la reversión es requerida';
  END IF;

  PERFORM 1 FROM public.businesses b WHERE b.id = p_business_id FOR SHARE;

  SELECT d.reverted_at
  INTO v_reverted_at
  FROM public.cashea_deposits d
  WHERE d.business_id = p_business_id
    AND d.id = p_deposit_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Depósito Cashea inexistente o perteneciente a otro negocio';
  END IF;

  IF v_reverted_at IS NOT NULL THEN
    RAISE EXCEPTION 'El Depósito Cashea ya está revertido';
  END IF;

  SELECT * INTO v_rates FROM private.get_cashea_rates(p_business_id);

  WITH target_orders AS (
    SELECT
      o.id,
      o.iva_pct IS NULL AS is_legacy,
      CASE
        WHEN o.iva_pct IS NULL
          AND o.initial_coupon_usd = 0
          AND o.coupon_usd > 0
          AND o.total_usd > o.coupon_usd
          AND o.paid_today_usd > 0
        THEN least(o.coupon_usd, round(o.coupon_usd * o.paid_today_usd / (o.total_usd - o.coupon_usd), 2))
        ELSE 0::numeric
      END AS inferred_initial_coupon_usd
    FROM public.cashea_orders o
    WHERE o.business_id = p_business_id
      AND o.deposit_id = p_deposit_id
    ORDER BY o.id
    FOR UPDATE
  ),
  reopened AS (
    SELECT
      t.id,
      t.is_legacy,
      CASE
        WHEN t.inferred_initial_coupon_usd < o.financed_usd THEN t.inferred_initial_coupon_usd
        ELSE 0::numeric
      END AS added_initial_coupon_usd
    FROM target_orders t
    JOIN public.cashea_orders o ON o.id = t.id
  ),
  updated_orders AS (
    UPDATE public.cashea_orders o
    SET status = 'pending'::public.cashea_order_status,
        deposit_id = NULL,
        collected_at = NULL,
        iva_pct = CASE WHEN r.is_legacy THEN v_rates.iva_pct ELSE o.iva_pct END,
        islr_pct = CASE WHEN r.is_legacy THEN v_rates.islr_pct ELSE o.islr_pct END,
        initial_coupon_usd = CASE
          WHEN r.is_legacy THEN o.initial_coupon_usd + r.added_initial_coupon_usd
          ELSE o.initial_coupon_usd
        END,
        financed_usd = CASE
          WHEN r.is_legacy THEN o.financed_usd - r.added_initial_coupon_usd
          ELSE o.financed_usd
        END,
        expected_net_usd = CASE
          WHEN r.is_legacy THEN cashea.expected_net(
            o.total_usd,
            o.financed_usd - r.added_initial_coupon_usd,
            o.service_fee_pct,
            o.advance_fee_pct,
            v_rates.iva_pct,
            v_rates.islr_pct,
            o.initial_coupon_usd + r.added_initial_coupon_usd
          )
          ELSE o.expected_net_usd
        END
    FROM reopened r
    WHERE o.id = r.id
    RETURNING o.id
  )
  SELECT COALESCE(array_agg(uo.id ORDER BY uo.id), ARRAY[]::uuid[])
  INTO v_reopened_order_ids
  FROM updated_orders uo;

  UPDATE public.cashea_deposits d
  SET reverted_at = now(),
      reverted_by = (SELECT auth.uid()),
      revert_note = v_note
  WHERE d.business_id = p_business_id
    AND d.id = p_deposit_id
  RETURNING * INTO v_deposit;

  RETURN QUERY
  SELECT
    v_deposit.id,
    v_deposit.business_id,
    v_deposit.deposit_date,
    v_deposit.received_ves,
    v_deposit.applied_rate,
    v_deposit.original_net_usd,
    v_deposit.expected_net_usd,
    v_deposit.implied_rate,
    v_deposit.difference_usd,
    v_deposit.reference,
    v_deposit.report_business_id,
    v_deposit.report_adjustments,
    v_deposit.adjustment_note,
    v_deposit.created_by,
    v_deposit.created_at,
    v_deposit.reverted_at,
    v_deposit.reverted_by,
    v_deposit.revert_note,
    v_reopened_order_ids;
END;
$$;


ALTER FUNCTION "cashea"."apply_deposit_reversal"("p_business_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."apply_single_deposit"("p_business_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric DEFAULT NULL::numeric, "p_reference" "text" DEFAULT NULL::"text", "p_expected_original_net_usd" numeric DEFAULT NULL::numeric, "p_report_business_id" "uuid" DEFAULT NULL::"uuid", "p_entry_adjustments" "jsonb" DEFAULT NULL::"jsonb", "p_adjustment_note" "text" DEFAULT NULL::"text", "p_require_positive_original_net" boolean DEFAULT false) RETURNS TABLE("deposit_id" "uuid", "business_id" "uuid", "deposit_date" "date", "received_ves" numeric, "applied_rate" numeric, "original_net_usd" numeric, "expected_net_usd" numeric, "implied_rate" numeric, "difference_usd" numeric, "reference" "text", "report_business_id" "uuid", "report_adjustments" "jsonb", "adjustment_note" "text", "created_by" "uuid", "created_at" timestamp with time zone, "order_ids" "uuid"[])
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_sorted_order_ids uuid[];
  v_order_count integer;
  v_found_count integer;
  v_collected_count integer;
  v_voided_count integer;
  v_original_net_usd numeric(12,2);
  v_total_iva_usd numeric(12,2);
  v_adjustment_delta numeric := 0;
  v_adjusted_net numeric;
  v_final_expected_net_usd numeric(12,2);
  v_stored_original_net_usd numeric(12,2);
  v_stored_adjustments jsonb;
  v_stored_adjustment_note text;
  v_stored_report_business_id uuid;
  v_raw_implied_rate numeric;
  v_implied_rate numeric(12,4);
  v_difference_usd numeric(12,2);
  v_deposit public.cashea_deposits%ROWTYPE;
BEGIN
  PERFORM private.require_business_permission(
    p_business_id,
    'cashea.manage',
    'Solo un administrador puede registrar un Depósito Cashea'
  );

  v_sorted_order_ids := cashea.validate_deposit_order_ids(p_order_ids);
  v_order_count := cardinality(v_sorted_order_ids);
  PERFORM cashea.validate_deposit_scalar_inputs(p_received_ves, p_deposit_date, p_applied_rate);

  IF p_expected_original_net_usd IS NOT NULL
    AND (p_expected_original_net_usd <> round(p_expected_original_net_usd, 2) OR abs(p_expected_original_net_usd) >= 10000000000)
  THEN
    RAISE EXCEPTION 'El neto original cambió. Actualiza la conciliación';
  END IF;

  PERFORM 1 FROM public.businesses b WHERE b.id = p_business_id FOR SHARE;

  WITH locked_orders AS MATERIALIZED (
    SELECT co.id, co.status
    FROM public.cashea_orders co
    WHERE co.business_id = p_business_id
      AND co.id = ANY(v_sorted_order_ids)
    ORDER BY co.id
    FOR UPDATE
  )
  SELECT
    count(*),
    count(*) FILTER (WHERE lo.status = 'collected'::public.cashea_order_status),
    count(*) FILTER (WHERE lo.status = 'voided'::public.cashea_order_status)
  INTO v_found_count, v_collected_count, v_voided_count
  FROM locked_orders lo;

  IF v_found_count < v_order_count THEN
    RAISE EXCEPTION 'Orden Cashea inexistente o perteneciente a otro negocio';
  END IF;

  IF v_collected_count > 0 THEN
    RAISE EXCEPTION 'Una de las Órdenes Cashea ya está cobrada';
  END IF;

  IF v_voided_count > 0 THEN
    RAISE EXCEPTION 'Una de las Órdenes Cashea está anulada';
  END IF;

  SELECT
    coalesce(sum(g.expected_net_usd), 0),
    coalesce(sum(g.iva_usd), 0)
  INTO v_original_net_usd, v_total_iva_usd
  FROM cashea.pending_rate_groups(p_business_id, p_order_ids => v_sorted_order_ids) g;

  IF p_expected_original_net_usd IS NOT NULL
    AND p_expected_original_net_usd IS DISTINCT FROM v_original_net_usd
  THEN
    RAISE EXCEPTION 'El neto original cambió. Actualiza la conciliación';
  END IF;

  v_final_expected_net_usd := v_original_net_usd;

  IF p_entry_adjustments IS NOT NULL THEN
    IF p_require_positive_original_net AND v_original_net_usd <= 0 THEN
      RAISE EXCEPTION 'El prorrateo requiere netos originales positivos';
    END IF;

    IF (p_entry_adjustments ? 'iva_withheld')
      AND (p_entry_adjustments->>'iva_withheld')::numeric > v_total_iva_usd
    THEN
      RAISE EXCEPTION 'La retención supera el IVA de las órdenes';
    END IF;

    IF p_entry_adjustments <> '{}'::jsonb THEN
      SELECT coalesce(sum(val::numeric), 0)
      INTO v_adjustment_delta
      FROM jsonb_each_text(p_entry_adjustments) AS e(k, val);

      v_adjusted_net := v_original_net_usd + v_adjustment_delta;
      IF v_adjusted_net <= 0 THEN
        RAISE EXCEPTION 'El neto ajustado debe ser positivo';
      END IF;
      IF v_adjusted_net >= 10000000000 THEN
        RAISE EXCEPTION 'Ajuste de reporte Cashea inválido';
      END IF;

      v_final_expected_net_usd := v_adjusted_net::numeric(12,2);
      v_stored_original_net_usd := v_original_net_usd;
      v_stored_adjustments := p_entry_adjustments;
      v_stored_adjustment_note := nullif(btrim(p_adjustment_note), '');
    END IF;
  END IF;

  IF v_final_expected_net_usd > 0 THEN
    v_raw_implied_rate := nullif(round(p_received_ves / v_final_expected_net_usd, 4), 0);
    IF v_raw_implied_rate IS NOT NULL AND v_raw_implied_rate < 100000000 THEN
      v_implied_rate := v_raw_implied_rate;
    END IF;
  END IF;

  IF p_applied_rate IS NOT NULL THEN
    v_difference_usd := (v_final_expected_net_usd - private.ves_to_usd(p_received_ves, p_applied_rate))::numeric(12,2);
  END IF;

  IF p_report_business_id IS NOT NULL AND p_report_business_id <> p_business_id THEN
    v_stored_report_business_id := p_report_business_id;
  END IF;

  INSERT INTO public.cashea_deposits (
    business_id,
    deposit_date,
    received_ves,
    applied_rate,
    original_net_usd,
    expected_net_usd,
    implied_rate,
    difference_usd,
    reference,
    report_business_id,
    report_adjustments,
    adjustment_note,
    created_by
  )
  VALUES (
    p_business_id,
    p_deposit_date,
    p_received_ves,
    p_applied_rate,
    v_stored_original_net_usd,
    v_final_expected_net_usd,
    v_implied_rate,
    v_difference_usd,
    nullif(btrim(p_reference), ''),
    v_stored_report_business_id,
    v_stored_adjustments,
    v_stored_adjustment_note,
    (SELECT auth.uid())
  )
  RETURNING * INTO v_deposit;

  UPDATE public.cashea_orders co
  SET status = 'collected'::public.cashea_order_status,
      deposit_id = v_deposit.id,
      collected_at = now()
  WHERE co.business_id = p_business_id
    AND co.id = ANY(v_sorted_order_ids);

  RETURN QUERY
  SELECT
    v_deposit.id,
    v_deposit.business_id,
    v_deposit.deposit_date,
    v_deposit.received_ves,
    v_deposit.applied_rate,
    v_deposit.original_net_usd,
    v_deposit.expected_net_usd,
    v_deposit.implied_rate,
    v_deposit.difference_usd,
    v_deposit.reference,
    v_deposit.report_business_id,
    v_deposit.report_adjustments,
    v_deposit.adjustment_note,
    v_deposit.created_by,
    v_deposit.created_at,
    v_sorted_order_ids;
END;
$$;


ALTER FUNCTION "cashea"."apply_single_deposit"("p_business_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_expected_original_net_usd" numeric, "p_report_business_id" "uuid", "p_entry_adjustments" "jsonb", "p_adjustment_note" "text", "p_require_positive_original_net" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."attach_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") RETURNS TABLE("id" "uuid", "business_id" "uuid", "sale_id" "uuid", "sale_date" "date", "exchange_rate" numeric, "order_number" "text", "invoice_number" "text", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "coupon_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric, "advance_discount_usd" numeric, "expected_net_usd" numeric, "status" "public"."cashea_order_status", "created_by" "uuid", "created_at" timestamp with time zone, "attached_at" timestamp with time zone, "sale_total_usd" numeric, "discrepancy_usd" numeric, "has_pending_discrepancy" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_sale_date date;
  v_request_payload jsonb;
  v_request cashea.order_attach_requests%rowtype;
  v_order_id uuid;
BEGIN
  PERFORM private.require_business_permission(p_business_id, 'operations.use');

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'Falta la clave de confirmación de la asociación.';
  END IF;

  IF p_sale_id IS NULL THEN
    RAISE EXCEPTION 'La Venta es requerida para asociar la Orden Cashea.';
  END IF;

  IF p_cashea IS NULL OR jsonb_typeof(p_cashea) <> 'object' THEN
    RAISE EXCEPTION 'Los datos de la Orden Cashea son requeridos';
  END IF;

  IF p_cashea - ARRAY[
    'order_number',
    'invoice_number',
    'total_usd',
    'paid_today_usd',
    'financed_usd',
    'coupon_usd',
    'initial_coupon_usd'
  ] <> '{}'::jsonb THEN
    RAISE EXCEPTION 'La Orden Cashea contiene campos no admitidos';
  END IF;

  PERFORM private.validate_cashea_order_input(p_cashea);

  v_request_payload := jsonb_build_object(
    'sale_id', p_sale_id,
    'order_number', btrim(p_cashea->>'order_number'),
    'invoice_number', btrim(p_cashea->>'invoice_number'),
    'total_usd', (p_cashea->>'total_usd')::numeric(12,2),
    'paid_today_usd', (p_cashea->>'paid_today_usd')::numeric(12,2),
    'financed_usd', (p_cashea->>'financed_usd')::numeric(12,2),
    'coupon_usd', COALESCE((p_cashea->>'coupon_usd')::numeric(12,2), 0::numeric(12,2)),
    'initial_coupon_usd', COALESCE((p_cashea->>'initial_coupon_usd')::numeric(12,2), 0::numeric(12,2))
  );

  SELECT s.date
  INTO v_sale_date
  FROM public.sales s
  WHERE s.business_id = p_business_id
    AND s.id = p_sale_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Venta inexistente o perteneciente a otro negocio';
  END IF;

  IF v_sale_date <> private.business_today() AND NOT private.has_permission('cashea.attach_past') THEN
    RAISE EXCEPTION 'Solo el Administrador puede asociar una Orden Cashea a una venta de otro día';
  END IF;

  INSERT INTO cashea.order_attach_requests (
    business_id,
    user_id,
    request_id,
    sale_id,
    request_payload
  )
  VALUES (
    p_business_id,
    v_actor,
    p_request_id,
    p_sale_id,
    v_request_payload
  )
  ON CONFLICT ON CONSTRAINT order_attach_requests_pkey DO NOTHING
  RETURNING * INTO v_request;

  IF NOT FOUND THEN
    SELECT r.* INTO STRICT v_request
    FROM cashea.order_attach_requests r
    WHERE r.business_id = p_business_id
      AND r.user_id = v_actor
      AND r.request_id = p_request_id;

    IF v_request.request_payload IS DISTINCT FROM v_request_payload THEN
      RAISE EXCEPTION 'La clave de confirmación ya se usó con otra asociación de Orden Cashea.';
    END IF;

    RETURN QUERY SELECT * FROM cashea.attach_order_receipt(p_business_id, v_request.order_id);
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.cashea_orders o
    WHERE o.business_id = p_business_id
      AND o.sale_id = p_sale_id
      AND o.status <> 'voided'::public.cashea_order_status
  ) THEN
    RAISE EXCEPTION 'Esta venta ya tiene una Orden Cashea';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.cashea_orders o
    WHERE o.business_id = p_business_id
      AND o.sale_id = p_sale_id
      AND o.status = 'voided'::public.cashea_order_status
      AND o.void_reason = 'customer_return'::public.cashea_void_reason
  ) THEN
    RAISE EXCEPTION 'No se puede asociar una Orden Cashea a una venta cuya orden fue anulada por devolución del cliente';
  END IF;

  v_order_id := cashea.create_order_for_sale(p_business_id, p_sale_id, p_cashea);

  UPDATE public.cashea_orders
  SET attached_at = now()
  WHERE public.cashea_orders.business_id = p_business_id
    AND public.cashea_orders.id = v_order_id;

  UPDATE cashea.order_attach_requests r
  SET order_id = v_order_id
  WHERE r.business_id = p_business_id
    AND r.user_id = v_actor
    AND r.request_id = p_request_id;

  RETURN QUERY SELECT * FROM cashea.attach_order_receipt(p_business_id, v_order_id);
END;
$$;


ALTER FUNCTION "cashea"."attach_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."attach_order_receipt"("p_business_id" "uuid", "p_order_id" "uuid") RETURNS TABLE("id" "uuid", "business_id" "uuid", "sale_id" "uuid", "sale_date" "date", "exchange_rate" numeric, "order_number" "text", "invoice_number" "text", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "coupon_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric, "advance_discount_usd" numeric, "expected_net_usd" numeric, "status" "public"."cashea_order_status", "created_by" "uuid", "created_at" timestamp with time zone, "attached_at" timestamp with time zone, "sale_total_usd" numeric, "discrepancy_usd" numeric, "has_pending_discrepancy" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT
    o.id,
    o.business_id,
    o.sale_id,
    o.sale_date,
    o.exchange_rate,
    o.order_number,
    o.invoice_number,
    o.total_usd,
    o.paid_today_usd,
    o.financed_usd,
    o.coupon_usd,
    o.initial_coupon_usd,
    o.receivable_usd,
    o.service_fee_pct,
    o.advance_fee_pct,
    o.iva_pct,
    o.islr_pct,
    o.advance_discount_usd,
    o.expected_net_usd,
    o.status,
    o.created_by,
    o.created_at,
    o.attached_at,
    o.sale_total_usd,
    o.discrepancy_usd,
    o.has_pending_discrepancy
  FROM cashea.orders o
  WHERE o.business_id = p_business_id
    AND o.id = p_order_id;
$$;


ALTER FUNCTION "cashea"."attach_order_receipt"("p_business_id" "uuid", "p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."create_order_for_sale"("p_business_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_sale_date date;
  v_sale_created_at timestamptz;
  v_sale_exchange_rate numeric(12,4);
  v_surcharge_usd numeric(12,2);
  v_products_total_usd numeric;
  v_tx_exchange_rate numeric;
  v_sale_total_usd numeric;
  v_exchange_rate numeric(12,4);
  v_rates record;
  v_total_usd numeric(12,2);
  v_paid_today_usd numeric(12,2);
  v_financed_usd numeric(12,2);
  v_coupon_usd numeric(12,2);
  v_initial_coupon_usd numeric(12,2);
  v_order_id uuid;
  v_constraint text;
begin
  perform private.validate_cashea_order_input(p_cashea);

  select s.date, s.created_at, s.exchange_rate, s.surcharge_usd
  into v_sale_date, v_sale_created_at, v_sale_exchange_rate, v_surcharge_usd
  from public.sales s
  where s.business_id = p_business_id
    and s.id = p_sale_id;

  if not found then
    raise exception 'Venta inexistente o perteneciente a otro negocio';
  end if;

  select coalesce(sum(t.total_usd), 0), max(t.exchange_rate)
  into v_products_total_usd, v_tx_exchange_rate
  from public.transactions t
  where t.business_id = p_business_id
    and t.sale_id = p_sale_id
    and t.return_id is null;

  if v_tx_exchange_rate is null then
    raise exception 'La Venta no tiene Renglones';
  end if;

  v_exchange_rate := coalesce(v_sale_exchange_rate, v_tx_exchange_rate);
  v_sale_total_usd := v_products_total_usd + coalesce(v_surcharge_usd, 0);

  v_total_usd := (p_cashea->>'total_usd')::numeric;
  v_paid_today_usd := (p_cashea->>'paid_today_usd')::numeric;
  v_financed_usd := (p_cashea->>'financed_usd')::numeric;
  v_coupon_usd := coalesce((p_cashea->>'coupon_usd')::numeric, 0);
  v_initial_coupon_usd := coalesce((p_cashea->>'initial_coupon_usd')::numeric, 0);

  perform private.validate_cashea_receivable_cap(v_financed_usd, v_initial_coupon_usd, v_sale_total_usd);

  perform 1 from public.businesses where id = p_business_id for share;

  select * into v_rates from private.get_cashea_rates(p_business_id);

  begin
    insert into public.cashea_orders (
      business_id,
      sale_id,
      sale_date,
      exchange_rate,
      order_number,
      invoice_number,
      coupon_usd,
      initial_coupon_usd,
      total_usd,
      paid_today_usd,
      financed_usd,
      service_fee_pct,
      advance_fee_pct,
      iva_pct,
      islr_pct,
      expected_net_usd,
      created_by,
      created_at
    )
    values (
      p_business_id,
      p_sale_id,
      v_sale_date,
      v_exchange_rate,
      btrim(p_cashea->>'order_number'),
      btrim(p_cashea->>'invoice_number'),
      v_coupon_usd,
      v_initial_coupon_usd,
      v_total_usd,
      v_paid_today_usd,
      v_financed_usd,
      v_rates.service_fee_pct,
      v_rates.advance_fee_pct,
      v_rates.iva_pct,
      v_rates.islr_pct,
      cashea.expected_net(
        v_total_usd,
        v_financed_usd,
        v_rates.service_fee_pct,
        v_rates.advance_fee_pct,
        v_rates.iva_pct,
        v_rates.islr_pct,
        v_initial_coupon_usd
      ),
      (select auth.uid()),
      v_sale_created_at
    )
    returning id into v_order_id;
  exception
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;

      if v_constraint = 'cashea_orders_business_order_number_active_key' then
        raise exception 'Ya existe una Orden Cashea con ese número en este negocio';
      elsif v_constraint = 'cashea_orders_business_sale_active_key' then
        raise exception 'Esta venta ya tiene una Orden Cashea';
      end if;

      raise;
  end;

  return v_order_id;
end;
$$;


ALTER FUNCTION "cashea"."create_order_for_sale"("p_business_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."decode_deposit_receipts"("p_payload" "jsonb") RETURNS TABLE("deposit_id" "uuid", "business_id" "uuid", "deposit_date" "date", "received_ves" numeric, "applied_rate" numeric, "original_net_usd" numeric, "expected_net_usd" numeric, "implied_rate" numeric, "difference_usd" numeric, "reference" "text", "report_business_id" "uuid", "report_adjustments" "jsonb", "adjustment_note" "text", "created_by" "uuid", "created_at" timestamp with time zone, "order_ids" "uuid"[])
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  SELECT
    (elem->>'deposit_id')::uuid,
    (elem->>'business_id')::uuid,
    (elem->>'deposit_date')::date,
    (elem->>'received_ves')::numeric,
    (elem->>'applied_rate')::numeric,
    (elem->>'original_net_usd')::numeric,
    (elem->>'expected_net_usd')::numeric,
    (elem->>'implied_rate')::numeric,
    (elem->>'difference_usd')::numeric,
    elem->>'reference',
    (elem->>'report_business_id')::uuid,
    CASE WHEN jsonb_typeof(elem->'report_adjustments') = 'null' THEN NULL ELSE elem->'report_adjustments' END,
    elem->>'adjustment_note',
    (elem->>'created_by')::uuid,
    (elem->>'created_at')::timestamptz,
    ARRAY(SELECT jsonb_array_elements_text(COALESCE(elem->'order_ids', '[]'::jsonb)))::uuid[]
  FROM jsonb_array_elements(p_payload) AS elem
$$;


ALTER FUNCTION "cashea"."decode_deposit_receipts"("p_payload" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."deduction_breakdown"("p_total_usd" numeric, "p_financed_usd" numeric, "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_iva_pct" numeric, "p_islr_pct" numeric, "p_initial_coupon_usd" numeric DEFAULT 0) RETURNS TABLE("service_fee_usd" numeric, "iva_usd" numeric, "islr_usd" numeric, "advance_discount_usd" numeric, "expected_net_usd" numeric)
    LANGUAGE "sql" IMMUTABLE STRICT
    SET "search_path" TO ''
    AS $$
  SELECT
    base.service_fee_usd,
    taxes.iva_usd,
    taxes.islr_usd,
    base.advance_discount_usd,
    p_financed_usd
      - base.advance_discount_usd
      - base.service_fee_usd
      - taxes.iva_usd
      + taxes.islr_usd
      + p_initial_coupon_usd AS expected_net_usd
  FROM (
    SELECT
      round(p_total_usd * p_service_fee_pct / 100, 2) AS service_fee_usd,
      private.cashea_advance_discount(p_financed_usd, p_advance_fee_pct) AS advance_discount_usd
  ) base
  CROSS JOIN LATERAL (
    SELECT
      round(base.service_fee_usd * p_iva_pct / 100, 2) AS iva_usd,
      round(base.service_fee_usd * p_islr_pct / 100, 2) AS islr_usd
  ) taxes
$$;


ALTER FUNCTION "cashea"."deduction_breakdown"("p_total_usd" numeric, "p_financed_usd" numeric, "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_iva_pct" numeric, "p_islr_pct" numeric, "p_initial_coupon_usd" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."deposit_receipt_to_jsonb"("p_deposit_id" "uuid", "p_business_id" "uuid", "p_deposit_date" "date", "p_received_ves" numeric, "p_applied_rate" numeric, "p_original_net_usd" numeric, "p_expected_net_usd" numeric, "p_implied_rate" numeric, "p_difference_usd" numeric, "p_reference" "text", "p_report_business_id" "uuid", "p_report_adjustments" "jsonb", "p_adjustment_note" "text", "p_created_by" "uuid", "p_created_at" timestamp with time zone, "p_order_ids" "uuid"[] DEFAULT NULL::"uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  SELECT jsonb_build_object(
    'deposit_id', p_deposit_id,
    'business_id', p_business_id,
    'deposit_date', p_deposit_date,
    'received_ves', p_received_ves,
    'applied_rate', p_applied_rate,
    'original_net_usd', p_original_net_usd,
    'expected_net_usd', p_expected_net_usd,
    'implied_rate', p_implied_rate,
    'difference_usd', p_difference_usd,
    'reference', p_reference,
    'report_business_id', p_report_business_id,
    'report_adjustments', p_report_adjustments,
    'adjustment_note', p_adjustment_note,
    'created_by', p_created_by,
    'created_at', p_created_at
  ) || CASE
    WHEN p_order_ids IS NOT NULL THEN jsonb_build_object('order_ids', to_jsonb(p_order_ids))
    ELSE '{}'::jsonb
  END
$$;


ALTER FUNCTION "cashea"."deposit_receipt_to_jsonb"("p_deposit_id" "uuid", "p_business_id" "uuid", "p_deposit_date" "date", "p_received_ves" numeric, "p_applied_rate" numeric, "p_original_net_usd" numeric, "p_expected_net_usd" numeric, "p_implied_rate" numeric, "p_difference_usd" numeric, "p_reference" "text", "p_report_business_id" "uuid", "p_report_adjustments" "jsonb", "p_adjustment_note" "text", "p_created_by" "uuid", "p_created_at" timestamp with time zone, "p_order_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."execute_deposits_batch"("p_canonical_entries" "jsonb", "p_deposit_date" "date", "p_applied_rate" numeric DEFAULT NULL::numeric, "p_reference" "text" DEFAULT NULL::"text", "p_report_business_id" "uuid" DEFAULT NULL::"uuid", "p_adjustment_note" "text" DEFAULT NULL::"text", "p_require_positive_original_net" boolean DEFAULT false) RETURNS TABLE("deposit_id" "uuid", "business_id" "uuid", "deposit_date" "date", "received_ves" numeric, "applied_rate" numeric, "original_net_usd" numeric, "expected_net_usd" numeric, "implied_rate" numeric, "difference_usd" numeric, "reference" "text", "report_business_id" "uuid", "report_adjustments" "jsonb", "adjustment_note" "text", "created_by" "uuid", "created_at" timestamp with time zone, "order_ids" "uuid"[])
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_entry record;
BEGIN
  FOR v_entry IN
    SELECT elem
    FROM jsonb_array_elements(p_canonical_entries) AS elem
  LOOP
    RETURN QUERY
    SELECT *
    FROM cashea.apply_single_deposit(
      p_business_id => (v_entry.elem->>'business_id')::uuid,
      p_order_ids => ARRAY(SELECT jsonb_array_elements_text(v_entry.elem->'order_ids'))::uuid[],
      p_received_ves => (v_entry.elem->>'received_ves')::numeric,
      p_deposit_date => p_deposit_date,
      p_applied_rate => p_applied_rate,
      p_reference => p_reference,
      p_expected_original_net_usd => CASE
        WHEN jsonb_typeof(v_entry.elem->'original_net_usd') = 'null' THEN NULL
        ELSE (v_entry.elem->>'original_net_usd')::numeric
      END,
      p_report_business_id => p_report_business_id,
      p_entry_adjustments => CASE
        WHEN jsonb_typeof(v_entry.elem->'adjustments') = 'null' THEN NULL
        ELSE v_entry.elem->'adjustments'
      END,
      p_adjustment_note => p_adjustment_note,
      p_require_positive_original_net => p_require_positive_original_net
    );
  END LOOP;
END;
$$;


ALTER FUNCTION "cashea"."execute_deposits_batch"("p_canonical_entries" "jsonb", "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_report_business_id" "uuid", "p_adjustment_note" "text", "p_require_positive_original_net" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."expected_net"("p_total_usd" numeric, "p_financed_usd" numeric, "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_iva_pct" numeric, "p_islr_pct" numeric, "p_initial_coupon_usd" numeric DEFAULT 0) RETURNS numeric
    LANGUAGE "sql" IMMUTABLE STRICT
    SET "search_path" TO ''
    AS $$
  SELECT b.expected_net_usd
  FROM cashea.deduction_breakdown(
    p_total_usd,
    p_financed_usd,
    p_service_fee_pct,
    p_advance_fee_pct,
    p_iva_pct,
    p_islr_pct,
    p_initial_coupon_usd
  ) b
$$;


ALTER FUNCTION "cashea"."expected_net"("p_total_usd" numeric, "p_financed_usd" numeric, "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_iva_pct" numeric, "p_islr_pct" numeric, "p_initial_coupon_usd" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."get_collection_status"("p_business_id" "uuid", "p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date") RETURNS TABLE("sale_date" "date", "orders_count" integer, "collected_count" integer)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_from date := CASE WHEN p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to THEN p_to ELSE p_from END;
  v_to date := CASE WHEN p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to THEN p_from ELSE p_to END;
BEGIN
  PERFORM private.require_business_permission(p_business_id, 'operations.use');

  RETURN QUERY
  SELECT
    o.sale_date,
    count(*)::integer,
    (count(*) FILTER (WHERE o.status = 'collected'::public.cashea_order_status))::integer
  FROM public.cashea_orders o
  WHERE o.business_id = p_business_id
    AND o.status <> 'voided'::public.cashea_order_status
    AND (v_from IS NULL OR o.sale_date >= v_from)
    AND (v_to IS NULL OR o.sale_date <= v_to)
  GROUP BY o.sale_date
  ORDER BY o.sale_date ASC;
END;
$$;


ALTER FUNCTION "cashea"."get_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."get_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid") RETURNS TABLE("id" "uuid", "business_id" "uuid", "deposit_date" "date", "received_ves" numeric, "applied_rate" numeric, "original_net_usd" numeric, "expected_net_usd" numeric, "implied_rate" numeric, "difference_usd" numeric, "reference" "text", "report_business_id" "uuid", "report_business_name" "text", "report_adjustments" "jsonb", "adjustment_note" "text", "created_by" "uuid", "created_by_fullname" "text", "created_at" timestamp with time zone, "reverted_at" timestamp with time zone, "reverted_by" "uuid", "reverted_by_fullname" "text", "revert_note" "text", "orders" "jsonb")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_accessible_business_ids uuid[];
BEGIN
  PERFORM private.require_business_permission(p_business_id, 'operations.use');
  v_accessible_business_ids := private.accessible_business_ids();

  RETURN QUERY
  SELECT
    d.id,
    d.business_id,
    d.deposit_date,
    d.received_ves,
    d.applied_rate,
    d.original_net_usd,
    d.expected_net_usd,
    d.implied_rate,
    d.difference_usd,
    d.reference,
    d.report_business_id,
    CASE
      WHEN d.report_business_id IS NOT NULL AND d.report_business_id = ANY(v_accessible_business_ids)
        THEN rb.name::text
      ELSE NULL
    END AS report_business_name,
    d.report_adjustments,
    d.adjustment_note,
    d.created_by,
    cu.fullname::text AS created_by_fullname,
    d.created_at,
    d.reverted_at,
    d.reverted_by,
    ru.fullname::text AS reverted_by_fullname,
    d.revert_note,
    CASE
      WHEN d.reverted_at IS NULL THEN COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object('id', o.id, 'order_number', o.order_number)
            ORDER BY o.sale_date ASC, o.created_at ASC, o.id ASC
          )
          FROM public.cashea_orders o
          WHERE o.business_id = d.business_id
            AND o.deposit_id = d.id
        ),
        '[]'::jsonb
      )
      ELSE COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object('id', o.id, 'order_number', o.order_number)
            ORDER BY o.sale_date ASC, o.created_at ASC, o.id ASC
          )
          FROM public.cashea_order_deposit_reversals r
          JOIN public.cashea_orders o
            ON o.business_id = r.business_id
            AND o.id = r.order_id
          WHERE r.business_id = d.business_id
            AND r.deposit_id = d.id
        ),
        '[]'::jsonb
      )
    END AS orders
  FROM public.cashea_deposits d
  LEFT JOIN public.businesses rb
    ON rb.id = d.report_business_id
  LEFT JOIN public.users cu
    ON cu.id = d.created_by
  LEFT JOIN public.users ru
    ON ru.id = d.reverted_by
  WHERE d.business_id = p_business_id
    AND d.id = p_deposit_id;
END;
$$;


ALTER FUNCTION "cashea"."get_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."get_order_detail"("p_business_id" "uuid", "p_order_id" "uuid") RETURNS TABLE("id" "uuid", "business_id" "uuid", "sale_id" "uuid", "sale_date" "date", "exchange_rate" numeric, "order_number" "text", "invoice_number" "text", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "coupon_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric, "advance_discount_usd" numeric, "expected_net_usd" numeric, "status" "public"."cashea_order_status", "deposit_id" "uuid", "collected_at" timestamp with time zone, "voided_at" timestamp with time zone, "voided_by" "uuid", "void_reason" "public"."cashea_void_reason", "void_note" "text", "created_by" "uuid", "created_at" timestamp with time zone, "attached_at" timestamp with time zone, "void_exchange_rate" numeric, "deposit" "jsonb", "adjustments" "jsonb", "deposit_reversals" "jsonb", "sale_total_usd" numeric, "discrepancy_usd" numeric, "has_pending_discrepancy" boolean, "has_adjustments" boolean, "void_operator" "jsonb")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_accessible_business_ids uuid[];
BEGIN
  PERFORM private.require_business_permission(p_business_id, 'operations.use');
  v_accessible_business_ids := private.accessible_business_ids();

  RETURN QUERY
  SELECT
    o.id,
    o.business_id,
    o.sale_id,
    o.sale_date,
    o.exchange_rate,
    o.order_number,
    o.invoice_number,
    o.total_usd,
    o.paid_today_usd,
    o.financed_usd,
    o.coupon_usd,
    o.initial_coupon_usd,
    o.receivable_usd,
    o.service_fee_pct,
    o.advance_fee_pct,
    o.iva_pct,
    o.islr_pct,
    o.advance_discount_usd,
    o.expected_net_usd,
    o.status,
    o.deposit_id,
    o.collected_at,
    o.voided_at,
    o.voided_by,
    o.void_reason,
    o.void_note,
    o.created_by,
    o.created_at,
    o.attached_at,
    o.void_exchange_rate,
    CASE
      WHEN d.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'report_business_id', d.report_business_id,
        'report_business', CASE
          WHEN o.report_business_id IS NOT NULL AND o.report_business_id = ANY(v_accessible_business_ids)
            THEN jsonb_build_object('name', o.report_business_name)
          ELSE NULL
        END,
        'original_net_usd', d.original_net_usd,
        'expected_net_usd', d.expected_net_usd,
        'report_adjustments', d.report_adjustments,
        'adjustment_note', d.adjustment_note,
        'operator', CASE
          WHEN du.id IS NOT NULL THEN jsonb_build_object('fullname', du.fullname::text)
          ELSE NULL
        END
      )
    END AS deposit,
    COALESCE(
      (
        SELECT jsonb_agg(
          cashea.adjustment_audit_json(a, au.fullname::text)
          ORDER BY a.created_at DESC, a.id DESC
        )
        FROM public.cashea_order_adjustments a
        LEFT JOIN public.users au
          ON au.id = a.created_by
        WHERE a.business_id = o.business_id
          AND a.order_id = o.id
      ),
      '[]'::jsonb
    ) AS adjustments,
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'deposit_id', r.deposit_id,
            'collected_at', r.collected_at,
            'deposit', CASE
              WHEN rd.id IS NOT NULL THEN jsonb_build_object(
                'reverted_at', rd.reverted_at,
                'revert_note', rd.revert_note,
                'original_net_usd', rd.original_net_usd,
                'expected_net_usd', rd.expected_net_usd,
                'report_adjustments', rd.report_adjustments,
                'adjustment_note', rd.adjustment_note,
                'operator', CASE
                  WHEN ru.id IS NOT NULL THEN jsonb_build_object('fullname', ru.fullname::text)
                  ELSE NULL
                END
              )
              ELSE NULL
            END
          )
          ORDER BY r.collected_at DESC, r.deposit_id DESC
        )
        FROM public.cashea_order_deposit_reversals r
        LEFT JOIN public.cashea_deposits rd
          ON rd.business_id = r.business_id
          AND rd.id = r.deposit_id
        LEFT JOIN public.users ru
          ON ru.id = rd.created_by
        WHERE r.business_id = o.business_id
          AND r.order_id = o.id
      ),
      '[]'::jsonb
    ) AS deposit_reversals,
    o.sale_total_usd,
    o.discrepancy_usd,
    o.has_pending_discrepancy,
    o.has_adjustments,
    CASE
      WHEN vu.id IS NOT NULL THEN jsonb_build_object('fullname', vu.fullname::text)
      ELSE NULL
    END AS void_operator
  FROM cashea.orders o
  LEFT JOIN public.cashea_deposits d
    ON d.business_id = o.business_id
    AND d.id = o.deposit_id
  LEFT JOIN public.users du
    ON du.id = d.created_by
  LEFT JOIN public.users vu
    ON vu.id = o.voided_by
  WHERE o.business_id = p_business_id
    AND o.id = p_order_id;
END;
$$;


ALTER FUNCTION "cashea"."get_order_detail"("p_business_id" "uuid", "p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."get_orders_for_cash_close"("p_business_id" "uuid", "p_date" "date", "p_closed_at" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS TABLE("id" "uuid", "business_id" "uuid", "sale_id" "uuid", "sale_date" "date", "exchange_rate" numeric, "order_number" "text", "invoice_number" "text", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "coupon_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "paid_today_ves" numeric, "receivable_ves" numeric, "service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric, "advance_discount_usd" numeric, "expected_net_usd" numeric, "status" "public"."cashea_order_status", "deposit_id" "uuid", "collected_at" timestamp with time zone, "voided_at" timestamp with time zone, "voided_by" "uuid", "void_reason" "public"."cashea_void_reason", "void_note" "text", "created_by" "uuid", "created_at" timestamp with time zone, "attached_at" timestamp with time zone, "void_exchange_rate" numeric, "report_business_id" "uuid", "report_business_name" "text", "sale_lines" "jsonb", "sale_total_usd" numeric, "sale_total_ves" numeric, "discrepancy_usd" numeric, "has_pending_discrepancy" boolean, "has_adjustments" boolean, "preserves_sale_billed_total" boolean)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_day_start timestamp with time zone;
  v_day_end timestamp with time zone;
  v_accessible_business_ids uuid[];
BEGIN
  PERFORM private.require_business_permission(p_business_id, 'operations.use');

  IF p_date IS NULL THEN
    RAISE EXCEPTION 'La fecha del cierre es requerida';
  END IF;

  v_day_start := p_date::timestamp AT TIME ZONE 'America/Caracas';
  v_day_end := (p_date + 1)::timestamp AT TIME ZONE 'America/Caracas';
  v_accessible_business_ids := private.accessible_business_ids();

  RETURN QUERY
  SELECT
    o.id,
    o.business_id,
    o.sale_id,
    o.sale_date,
    o.exchange_rate,
    eff.order_number,
    eff.invoice_number,
    eff.total_usd,
    eff.paid_today_usd,
    eff.financed_usd,
    eff.coupon_usd,
    eff.initial_coupon_usd,
    eff.receivable_usd,
    ves.paid_today_ves,
    ves.receivable_ves,
    o.service_fee_pct,
    o.advance_fee_pct,
    o.iva_pct,
    o.islr_pct,
    eff.advance_discount_usd,
    eff.expected_net_usd,
    o.status,
    o.deposit_id,
    o.collected_at,
    o.voided_at,
    o.voided_by,
    o.void_reason,
    o.void_note,
    o.created_by,
    o.created_at,
    o.attached_at,
    o.void_exchange_rate,
    o.report_business_id,
    CASE
      WHEN o.report_business_id IS NOT NULL AND o.report_business_id = ANY(v_accessible_business_ids)
        THEN o.report_business_name
      ELSE NULL
    END AS report_business_name,
    CASE
      WHEN o.sale_id IS NULL THEN NULL
      ELSE COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'quantity', l.quantity,
              'total_usd', l.total_usd,
              'total_ves', l.total_ves
            )
            ORDER BY COALESCE(l.line_number, 2147483647), l.created_at, l.id
          )
          FROM sales.sale_lines l
          WHERE l.business_id = o.business_id
            AND l.sale_id = o.sale_id
        ),
        '[]'::jsonb
      )
    END AS sale_lines,
    o.sale_total_usd,
    o.sale_total_ves,
    CASE
      WHEN o.sale_total_usd IS NULL THEN NULL::numeric(12,2)
      ELSE (eff.total_usd - o.sale_total_usd)::numeric(12,2)
    END AS discrepancy_usd,
    (
      o.sale_id IS NOT NULL
      AND (
        o.status <> 'voided'::public.cashea_order_status
        OR (p_closed_at IS NOT NULL AND o.voided_at > p_closed_at)
      )
      AND o.sale_total_usd IS NOT NULL
      AND eff.total_usd <> o.sale_total_usd
    ) AS has_pending_discrepancy,
    EXISTS (
      SELECT 1
      FROM public.cashea_order_adjustments a
      WHERE a.business_id = o.business_id
        AND a.order_id = o.id
        AND (p_closed_at IS NULL OR a.created_at <= p_closed_at)
    ) AS has_adjustments,
    (
      o.sale_id IS NOT NULL
      AND (
        o.attached_at IS NOT NULL
        OR EXISTS (
          SELECT 1
          FROM public.cashea_order_adjustments a
          WHERE a.business_id = o.business_id
            AND a.order_id = o.id
            AND a.previous_total_usd IS DISTINCT FROM a.new_total_usd
            AND (p_closed_at IS NULL OR a.created_at <= p_closed_at)
        )
      )
    ) AS preserves_sale_billed_total
  FROM cashea.orders o
  LEFT JOIN LATERAL (
    -- Reconstruye el estado de la orden vigente al corte p_closed_at (ADR 0007)
    SELECT
      a.previous_order_number,
      a.previous_invoice_number,
      a.previous_total_usd,
      a.previous_paid_today_usd,
      a.previous_financed_usd,
      a.previous_coupon_usd,
      a.previous_initial_coupon_usd
    FROM public.cashea_order_adjustments a
    WHERE p_closed_at IS NOT NULL
      AND a.business_id = o.business_id
      AND a.order_id = o.id
      AND a.created_at > p_closed_at
    ORDER BY a.created_at ASC, a.id ASC
    LIMIT 1
  ) post_adj ON p_closed_at IS NOT NULL
  CROSS JOIN LATERAL (
    SELECT
      COALESCE(post_adj.previous_order_number, o.order_number) AS order_number,
      COALESCE(post_adj.previous_invoice_number, o.invoice_number) AS invoice_number,
      COALESCE(post_adj.previous_total_usd, o.total_usd) AS total_usd,
      COALESCE(post_adj.previous_paid_today_usd, o.paid_today_usd) AS paid_today_usd,
      COALESCE(post_adj.previous_financed_usd, o.financed_usd) AS financed_usd,
      COALESCE(post_adj.previous_coupon_usd, o.coupon_usd) AS coupon_usd,
      COALESCE(post_adj.previous_initial_coupon_usd, o.initial_coupon_usd) AS initial_coupon_usd,
      (
        COALESCE(post_adj.previous_financed_usd, o.financed_usd)
        + COALESCE(post_adj.previous_initial_coupon_usd, o.initial_coupon_usd)
      )::numeric(12,2) AS receivable_usd,
      CASE
        WHEN post_adj.previous_financed_usd IS NOT NULL
          THEN private.cashea_advance_discount(post_adj.previous_financed_usd, o.advance_fee_pct)
        ELSE o.advance_discount_usd
      END AS advance_discount_usd,
      CASE
        WHEN post_adj.previous_total_usd IS NOT NULL
          THEN cashea.expected_net(
            post_adj.previous_total_usd,
            post_adj.previous_financed_usd,
            o.service_fee_pct,
            o.advance_fee_pct,
            o.iva_pct,
            o.islr_pct,
            COALESCE(post_adj.previous_initial_coupon_usd, o.initial_coupon_usd)
          )
        ELSE o.expected_net_usd
      END AS expected_net_usd
  ) eff
  CROSS JOIN LATERAL cashea.order_ves_breakdown(
    eff.total_usd,
    eff.paid_today_usd,
    eff.receivable_usd,
    o.exchange_rate,
    o.sale_total_usd
  ) ves
  WHERE o.business_id = p_business_id
    AND (
      (
        o.sale_date = p_date
        AND (
          o.status <> 'voided'::public.cashea_order_status
          OR o.void_reason = 'customer_return'::public.cashea_void_reason
          OR (p_closed_at IS NOT NULL AND o.voided_at > p_closed_at)
        )
      )
      OR (
        o.sale_date < p_date
        AND o.status = 'voided'::public.cashea_order_status
        AND o.void_reason = 'customer_return'::public.cashea_void_reason
        AND o.voided_at >= v_day_start
        AND o.voided_at < v_day_end
        AND (p_closed_at IS NULL OR o.voided_at <= p_closed_at)
      )
    )
    AND (
      p_closed_at IS NULL
      OR (
        o.created_at <= p_closed_at
        AND (o.attached_at IS NULL OR o.attached_at <= p_closed_at)
      )
    )
  ORDER BY o.created_at DESC, o.id DESC;
END;
$$;


ALTER FUNCTION "cashea"."get_orders_for_cash_close"("p_business_id" "uuid", "p_date" "date", "p_closed_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."get_orders_for_reconciliation"("p_business_id" "uuid", "p_from" "date", "p_to" "date", "p_order_numbers" "text"[] DEFAULT ARRAY[]::"text"[]) RETURNS TABLE("id" "uuid", "business_id" "uuid", "sale_id" "uuid", "sale_date" "date", "exchange_rate" numeric, "order_number" "text", "invoice_number" "text", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "coupon_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric, "advance_discount_usd" numeric, "expected_net_usd" numeric, "status" "public"."cashea_order_status", "deposit_id" "uuid", "collected_at" timestamp with time zone, "voided_at" timestamp with time zone, "voided_by" "uuid", "void_reason" "public"."cashea_void_reason", "void_note" "text", "created_by" "uuid", "created_at" timestamp with time zone, "attached_at" timestamp with time zone, "void_exchange_rate" numeric, "sale_total_usd" numeric, "discrepancy_usd" numeric, "has_pending_discrepancy" boolean, "has_adjustments" boolean, "deposit" "jsonb")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_from date;
  v_to date;
  v_accessible_business_ids uuid[];
BEGIN
  PERFORM private.require_business_permission(
    p_business_id,
    'cashea.manage',
    'Solo un administrador puede conciliar Órdenes Cashea'
  );

  IF p_from IS NULL OR p_to IS NULL THEN
    RAISE EXCEPTION 'El período del reporte es requerido';
  END IF;

  v_from := LEAST(p_from, p_to);
  v_to := GREATEST(p_from, p_to);
  v_accessible_business_ids := private.accessible_business_ids();

  RETURN QUERY
  WITH input_numbers AS (
    SELECT
      btrim(raw_num) AS trimmed,
      ltrim(btrim(raw_num), '#') AS stripped
    FROM unnest(COALESCE(p_order_numbers, ARRAY[]::text[])) AS raw_num
  ),
  candidate_numbers AS (
    SELECT DISTINCT expanded.candidate AS order_number
    FROM input_numbers s
    CROSS JOIN LATERAL (
      SELECT unnest(
        CASE
          WHEN s.trimmed IS NULL OR s.trimmed = '' THEN ARRAY[]::text[]
          WHEN s.stripped = '' THEN ARRAY[s.trimmed]
          ELSE ARRAY[s.stripped, '#' || s.stripped]
        END
      ) AS candidate
    ) expanded
  ),
  stripped_numbers AS (
    SELECT DISTINCT s.stripped AS order_number
    FROM input_numbers s
    WHERE s.stripped IS NOT NULL AND s.stripped <> ''
  )
  SELECT
    o.id,
    o.business_id,
    o.sale_id,
    o.sale_date,
    o.exchange_rate,
    o.order_number,
    o.invoice_number,
    o.total_usd,
    o.paid_today_usd,
    o.financed_usd,
    o.coupon_usd,
    o.initial_coupon_usd,
    o.receivable_usd,
    o.service_fee_pct,
    o.advance_fee_pct,
    o.iva_pct,
    o.islr_pct,
    o.advance_discount_usd,
    o.expected_net_usd,
    o.status,
    o.deposit_id,
    o.collected_at,
    o.voided_at,
    o.voided_by,
    o.void_reason,
    o.void_note,
    o.created_by,
    o.created_at,
    o.attached_at,
    o.void_exchange_rate,
    o.sale_total_usd,
    o.discrepancy_usd,
    o.has_pending_discrepancy,
    o.has_adjustments,
    CASE
      WHEN d.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'report_business_id', d.report_business_id,
        'report_business', CASE
          WHEN o.report_business_id IS NOT NULL AND o.report_business_id = ANY(v_accessible_business_ids)
            THEN jsonb_build_object('name', o.report_business_name)
          ELSE NULL
        END,
        'original_net_usd', d.original_net_usd,
        'expected_net_usd', d.expected_net_usd,
        'report_adjustments', d.report_adjustments,
        'adjustment_note', d.adjustment_note,
        'orders_count', (
          SELECT count(*)::integer
          FROM public.cashea_orders co2
          WHERE co2.business_id = d.business_id
            AND co2.deposit_id = d.id
        )
      )
    END AS deposit
  FROM cashea.orders o
  LEFT JOIN public.cashea_deposits d
    ON d.business_id = o.business_id
    AND d.id = o.deposit_id
  WHERE o.business_id = p_business_id
    AND (
      (
        o.status = 'pending'::public.cashea_order_status
        AND o.sale_date >= v_from
        AND o.sale_date <= v_to
      )
      OR o.order_number IN (SELECT cn.order_number FROM candidate_numbers cn)
      OR ltrim(btrim(o.order_number), '#') IN (SELECT sn.order_number FROM stripped_numbers sn)
    )
  ORDER BY o.created_at DESC, o.id DESC;
END;
$$;


ALTER FUNCTION "cashea"."get_orders_for_reconciliation"("p_business_id" "uuid", "p_from" "date", "p_to" "date", "p_order_numbers" "text"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."get_receivable_summary"("p_business_id" "uuid", "p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date") RETURNS TABLE("financed_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "expected_net_usd" numeric, "orders_count" integer, "oldest_sale_date" "date", "total_usd" numeric, "paid_today_usd" numeric, "service_fee_usd" numeric, "iva_usd" numeric, "islr_usd" numeric, "advance_discount_usd" numeric)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_from date := CASE WHEN p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to THEN p_to ELSE p_from END;
  v_to date := CASE WHEN p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to THEN p_from ELSE p_to END;
BEGIN
  PERFORM private.require_business_permission(p_business_id, 'operations.use');

  RETURN QUERY
  SELECT
    coalesce(sum(g.financed_usd), 0),
    coalesce(sum(g.initial_coupon_usd), 0),
    coalesce(sum(g.receivable_usd), 0),
    coalesce(sum(g.expected_net_usd), 0),
    coalesce(sum(g.orders_count), 0)::integer,
    min(g.oldest_sale_date),
    coalesce(sum(g.total_usd), 0),
    coalesce(sum(g.paid_today_usd), 0),
    coalesce(sum(g.service_fee_usd), 0),
    coalesce(sum(g.iva_usd), 0),
    coalesce(sum(g.islr_usd), 0),
    coalesce(sum(g.advance_discount_usd), 0)
  FROM cashea.pending_rate_groups(p_business_id, v_from, v_to) g;
END;
$$;


ALTER FUNCTION "cashea"."get_receivable_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."get_settings"("p_business_id" "uuid") RETURNS TABLE("business_id" "uuid", "service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric, "updated_by" "uuid", "updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  PERFORM private.require_business_permission(
    p_business_id,
    'cashea.configure',
    'Solo un administrador puede consultar las tasas de Cashea'
  );

  RETURN QUERY
  SELECT
    target.business_id,
    coalesce(a.cashea_service_fee_pct, 4.00)::numeric(5,2) AS service_fee_pct,
    coalesce(a.cashea_advance_fee_pct, 4.00)::numeric(5,2) AS advance_fee_pct,
    coalesce(a.cashea_iva_pct, 16.00)::numeric(5,2) AS iva_pct,
    coalesce(a.cashea_islr_pct, 2.00)::numeric(5,2) AS islr_pct,
    a.updated_by,
    a.updated_at
  FROM (SELECT p_business_id AS business_id) target
  LEFT JOIN public.app_settings a
    ON a.business_id = target.business_id;
END;
$$;


ALTER FUNCTION "cashea"."get_settings"("p_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."order_ves_breakdown"("p_total_usd" numeric, "p_paid_today_usd" numeric, "p_receivable_usd" numeric, "p_exchange_rate" numeric, "p_sale_total_usd" numeric DEFAULT NULL::numeric) RETURNS TABLE("paid_today_ves" numeric, "receivable_ves" numeric, "is_squared" boolean)
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v_rate numeric(12,4);
  v_total_usd numeric(12,2);
  v_paid_today_usd numeric(12,2);
  v_receivable_usd numeric(12,2);
  v_sale_total_usd numeric(12,2);
  v_paid_today_ves numeric(12,2);
  v_is_squared boolean;
begin
  v_rate := private.validate_exchange_rate(p_exchange_rate);
  v_total_usd := private.validate_money_amount(p_total_usd, 'El total de la Orden Cashea');
  v_paid_today_usd := private.validate_money_amount(p_paid_today_usd, 'La Inicial en USD');
  v_receivable_usd := private.validate_money_amount(p_receivable_usd, 'La Cuenta por cobrar Cashea');
  v_sale_total_usd := case
    when p_sale_total_usd is null then null
    else private.validate_money_amount(p_sale_total_usd, 'El total de la Venta')
  end;

  v_paid_today_ves := private.usd_to_ves(v_paid_today_usd, v_rate);
  v_is_squared := (
    v_sale_total_usd is not null
    and v_total_usd = v_sale_total_usd
    and (v_paid_today_usd + v_receivable_usd) = v_sale_total_usd
  );

  return query
  select
    v_paid_today_ves,
    case
      when v_is_squared then (private.usd_to_ves(v_total_usd, v_rate) - v_paid_today_ves)::numeric(12,2)
      else private.usd_to_ves(v_receivable_usd, v_rate)
    end,
    v_is_squared;
end;
$$;


ALTER FUNCTION "cashea"."order_ves_breakdown"("p_total_usd" numeric, "p_paid_today_usd" numeric, "p_receivable_usd" numeric, "p_exchange_rate" numeric, "p_sale_total_usd" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."pending_rate_groups"("p_business_id" "uuid", "p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date", "p_order_ids" "uuid"[] DEFAULT NULL::"uuid"[]) RETURNS TABLE("orders_count" integer, "oldest_sale_date" "date", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "service_fee_usd" numeric, "iva_usd" numeric, "islr_usd" numeric, "advance_discount_usd" numeric, "expected_net_usd" numeric)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  WITH grouped AS (
    SELECT
      count(*)::integer AS orders_count,
      min(o.sale_date) AS oldest_sale_date,
      sum(o.total_usd) AS total_usd,
      sum(o.paid_today_usd) AS paid_today_usd,
      sum(o.financed_usd) AS financed_usd,
      sum(o.initial_coupon_usd) AS initial_coupon_usd,
      sum(o.financed_usd + o.initial_coupon_usd) AS receivable_usd,
      o.service_fee_pct,
      o.advance_fee_pct,
      o.iva_pct,
      o.islr_pct
    FROM public.cashea_orders o
    WHERE o.business_id = p_business_id
      AND o.status = 'pending'::public.cashea_order_status
      AND (p_from IS NULL OR o.sale_date >= p_from)
      AND (p_to IS NULL OR o.sale_date <= p_to)
      AND (p_order_ids IS NULL OR o.id = ANY(p_order_ids))
    GROUP BY o.service_fee_pct, o.advance_fee_pct, o.iva_pct, o.islr_pct
  )
  SELECT
    g.orders_count,
    g.oldest_sale_date,
    g.total_usd,
    g.paid_today_usd,
    g.financed_usd,
    g.initial_coupon_usd,
    g.receivable_usd,
    b.service_fee_usd,
    b.iva_usd,
    b.islr_usd,
    b.advance_discount_usd,
    b.expected_net_usd
  FROM grouped g
  CROSS JOIN LATERAL cashea.deduction_breakdown(
    g.total_usd,
    g.financed_usd,
    g.service_fee_pct,
    g.advance_fee_pct,
    g.iva_pct,
    g.islr_pct,
    g.initial_coupon_usd
  ) b
$$;


ALTER FUNCTION "cashea"."pending_rate_groups"("p_business_id" "uuid", "p_from" "date", "p_to" "date", "p_order_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."prepare_deposits_batch"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric DEFAULT NULL::numeric, "p_report_business_id" "uuid" DEFAULT NULL::"uuid", "p_adjustments" "jsonb" DEFAULT NULL::"jsonb", "p_adjustment_note" "text" DEFAULT NULL::"text", "p_require_original_net" boolean DEFAULT true) RETURNS TABLE("canonical_entries" "jsonb", "normalized_adjustments" "jsonb")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_entry_count integer;
  v_distinct_business_count integer;
  v_sum_received_ves numeric := 0;
  v_entry record;
  v_part record;
  v_business_id uuid;
  v_order_ids uuid[];
  v_received_ves numeric;
  v_original_net numeric;
  v_normalized_adjustments jsonb;
  v_entry_adjustments jsonb;
  v_allocated jsonb := '{}'::jsonb;
  v_delta numeric;
  v_allocated_sum numeric;
  v_canonical_entries jsonb := '[]'::jsonb;
BEGIN
  IF NOT private.has_permission('cashea.manage') THEN
    RAISE EXCEPTION 'Solo un administrador puede registrar un Depósito Cashea';
  END IF;

  IF p_report_business_id IS NOT NULL THEN
    PERFORM private.require_business_permission(
      p_report_business_id,
      'cashea.manage',
      'Solo un administrador puede registrar un Depósito Cashea'
    );
  END IF;

  IF p_adjustments IS NOT NULL THEN
    IF length(btrim(p_adjustment_note)) > 500 THEN
      RAISE EXCEPTION 'Ajuste de reporte Cashea inválido';
    END IF;
    v_normalized_adjustments := cashea.validate_and_normalize_adjustments(p_adjustments);
  ELSIF nullif(btrim(p_adjustment_note), '') IS NOT NULL THEN
    RAISE EXCEPTION 'Ajuste de reporte Cashea inválido';
  END IF;

  IF p_entries IS NULL OR jsonb_typeof(p_entries) <> 'array' OR jsonb_array_length(p_entries) = 0 THEN
    RAISE EXCEPTION 'Selecciona al menos un negocio con Órdenes Cashea';
  END IF;

  PERFORM cashea.validate_deposit_scalar_inputs(p_total_received_ves, p_deposit_date, p_applied_rate);

  v_entry_count := jsonb_array_length(p_entries);

  FOR v_entry IN
    SELECT value AS payload
    FROM jsonb_array_elements(p_entries)
  LOOP
    IF jsonb_typeof(v_entry.payload) <> 'object' THEN
      RAISE EXCEPTION 'Formato inválido en el desglose del depósito por negocio';
    END IF;

    IF v_entry.payload - ARRAY['business_id', 'order_ids', 'received_ves', 'original_net_usd', 'adjustments'] <> '{}'::jsonb THEN
      RAISE EXCEPTION 'Formato inválido en el desglose del depósito por negocio';
    END IF;

    IF jsonb_typeof(v_entry.payload->'business_id') <> 'string' THEN
      RAISE EXCEPTION 'Cada entrada del depósito debe indicar un negocio válido';
    END IF;

    BEGIN
      v_business_id := (v_entry.payload->>'business_id')::uuid;
    EXCEPTION
      WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'Cada entrada del depósito debe indicar un negocio válido';
    END;

    IF jsonb_typeof(v_entry.payload->'order_ids') <> 'array' THEN
      RAISE EXCEPTION 'Selecciona al menos una Orden Cashea';
    END IF;

    IF jsonb_typeof(v_entry.payload->'received_ves') <> 'number' THEN
      RAISE EXCEPTION 'Los bolívares recibidos deben ser mayores a cero';
    END IF;

    v_received_ves := (v_entry.payload->>'received_ves')::numeric;
    PERFORM cashea.validate_deposit_scalar_inputs(v_received_ves, p_deposit_date);

    v_sum_received_ves := v_sum_received_ves + v_received_ves;
  END LOOP;

  SELECT count(DISTINCT (elem->>'business_id')::uuid)
  INTO v_distinct_business_count
  FROM jsonb_array_elements(p_entries) elem;

  IF v_distinct_business_count < v_entry_count THEN
    RAISE EXCEPTION 'Un negocio está repetido en el depósito';
  END IF;

  IF v_sum_received_ves <> p_total_received_ves THEN
    RAISE EXCEPTION 'La suma de bolívares por negocio no coincide con el total recibido';
  END IF;

  FOR v_entry IN
    SELECT
      (elem->>'business_id')::uuid AS entry_business_id,
      elem AS payload
    FROM jsonb_array_elements(p_entries) elem
    ORDER BY (elem->>'business_id')::uuid
  LOOP
    PERFORM private.require_business_permission(
      v_entry.entry_business_id,
      'cashea.manage',
      'Solo un administrador puede registrar un Depósito Cashea'
    );

    BEGIN
      SELECT COALESCE(array_agg(order_id_text::uuid), ARRAY[]::uuid[])
      INTO v_order_ids
      FROM jsonb_array_elements_text(v_entry.payload->'order_ids') AS order_id_text;
    EXCEPTION
      WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'Orden Cashea inexistente o perteneciente a otro negocio';
    END;

    v_order_ids := cashea.validate_deposit_order_ids(v_order_ids);

    IF p_require_original_net OR v_normalized_adjustments IS NOT NULL OR (v_entry.payload ? 'original_net_usd') THEN
      IF jsonb_typeof(v_entry.payload->'original_net_usd') IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'El neto original cambió. Actualiza la conciliación';
      END IF;
      v_original_net := (v_entry.payload->>'original_net_usd')::numeric;
      IF v_original_net <> round(v_original_net, 2) OR abs(v_original_net) >= 10000000000 THEN
        RAISE EXCEPTION 'El neto original cambió. Actualiza la conciliación';
      END IF;
    ELSE
      v_original_net := NULL;
    END IF;

    IF v_normalized_adjustments IS NOT NULL THEN
      IF jsonb_typeof(v_entry.payload->'adjustments') IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Ajuste de reporte Cashea inválido';
      END IF;

      v_entry_adjustments := '{}'::jsonb;
      FOR v_part IN SELECT key, value FROM jsonb_each(v_entry.payload->'adjustments') ORDER BY key LOOP
        IF NOT (v_normalized_adjustments ? v_part.key) OR jsonb_typeof(v_part.value) <> 'number' THEN
          RAISE EXCEPTION 'Ajuste de reporte Cashea inválido';
        END IF;

        v_delta := v_part.value::numeric;
        IF v_delta = 0
          OR v_delta <> round(v_delta, 2)
          OR abs(v_delta) >= 10000000000
          OR sign(v_delta) <> sign((v_normalized_adjustments->>v_part.key)::numeric)
        THEN
          RAISE EXCEPTION 'Ajuste de reporte Cashea inválido';
        END IF;

        v_allocated_sum := coalesce((v_allocated->>v_part.key)::numeric, 0) + v_delta;
        IF abs(v_allocated_sum) >= 10000000000 THEN
          RAISE EXCEPTION 'Ajuste de reporte Cashea inválido';
        END IF;

        v_entry_adjustments := jsonb_set(v_entry_adjustments, ARRAY[v_part.key], to_jsonb(v_delta::numeric(12,2)));
        v_allocated := jsonb_set(v_allocated, ARRAY[v_part.key], to_jsonb(v_allocated_sum::numeric(12,2)));
      END LOOP;
    ELSE
      IF (v_entry.payload ? 'adjustments') AND jsonb_typeof(v_entry.payload->'adjustments') <> 'null' THEN
        RAISE EXCEPTION 'Ajuste de reporte Cashea inválido';
      END IF;
      v_entry_adjustments := NULL;
    END IF;

    v_canonical_entries := v_canonical_entries || jsonb_build_array(
      jsonb_build_object(
        'business_id', v_entry.entry_business_id,
        'order_ids', to_jsonb(v_order_ids),
        'received_ves', (v_entry.payload->>'received_ves')::numeric(14,2),
        'original_net_usd', CASE WHEN v_original_net IS NOT NULL THEN v_original_net::numeric(12,2) ELSE NULL END,
        'adjustments', v_entry_adjustments
      )
    );
  END LOOP;

  IF v_normalized_adjustments IS NOT NULL AND v_allocated <> v_normalized_adjustments THEN
    RAISE EXCEPTION 'Los ajustes por negocio no coinciden con el reporte';
  END IF;

  RETURN QUERY SELECT v_canonical_entries, v_normalized_adjustments;
END;
$$;


ALTER FUNCTION "cashea"."prepare_deposits_batch"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_report_business_id" "uuid", "p_adjustments" "jsonb", "p_adjustment_note" "text", "p_require_original_net" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."register_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_expected_original_net_usd" numeric, "p_applied_rate" numeric DEFAULT NULL::numeric, "p_reference" "text" DEFAULT NULL::"text") RETURNS TABLE("deposit_id" "uuid", "business_id" "uuid", "deposit_date" "date", "received_ves" numeric, "applied_rate" numeric, "original_net_usd" numeric, "expected_net_usd" numeric, "implied_rate" numeric, "difference_usd" numeric, "reference" "text", "report_business_id" "uuid", "report_adjustments" "jsonb", "adjustment_note" "text", "created_by" "uuid", "created_at" timestamp with time zone, "order_ids" "uuid"[])
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_sorted_order_ids uuid[];
  v_request_payload jsonb;
  v_request cashea.deposit_requests%ROWTYPE;
  v_receipt record;
  v_result_payload jsonb;
BEGIN
  PERFORM private.require_business_permission(
    p_business_id,
    'cashea.manage',
    'Solo un administrador puede registrar un Depósito Cashea'
  );

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'Falta la clave de confirmación del Depósito Cashea.';
  END IF;

  v_sorted_order_ids := cashea.validate_deposit_order_ids(p_order_ids);
  PERFORM cashea.validate_deposit_scalar_inputs(p_received_ves, p_deposit_date, p_applied_rate);

  IF p_expected_original_net_usd IS NULL
    OR p_expected_original_net_usd <> round(p_expected_original_net_usd, 2)
    OR abs(p_expected_original_net_usd) >= 10000000000
  THEN
    RAISE EXCEPTION 'El neto original cambió. Actualiza la conciliación';
  END IF;

  v_request_payload := jsonb_build_object(
    'order_ids', to_jsonb(v_sorted_order_ids),
    'received_ves', p_received_ves::numeric(14,2),
    'deposit_date', p_deposit_date,
    'applied_rate', CASE WHEN p_applied_rate IS NOT NULL THEN p_applied_rate::numeric(12,4) ELSE NULL END,
    'reference', nullif(btrim(p_reference), ''),
    'expected_original_net_usd', p_expected_original_net_usd::numeric(12,2)
  );

  INSERT INTO cashea.deposit_requests (
    business_id,
    user_id,
    request_id,
    operation_kind,
    request_payload
  )
  VALUES (
    p_business_id,
    v_actor,
    p_request_id,
    'register_deposit',
    v_request_payload
  )
  ON CONFLICT ON CONSTRAINT deposit_requests_pkey DO NOTHING
  RETURNING * INTO v_request;

  IF NOT FOUND THEN
    SELECT r.* INTO STRICT v_request
    FROM cashea.deposit_requests r
    WHERE r.business_id = p_business_id
      AND r.user_id = v_actor
      AND r.request_id = p_request_id;

    IF v_request.operation_kind IS DISTINCT FROM 'register_deposit'
      OR v_request.request_payload IS DISTINCT FROM v_request_payload
    THEN
      RAISE EXCEPTION 'La clave de confirmación ya se usó con otro Depósito Cashea.';
    END IF;

    RETURN QUERY SELECT * FROM cashea.decode_deposit_receipts(v_request.result_payload);
    RETURN;
  END IF;

  SELECT * INTO STRICT v_receipt
  FROM cashea.apply_single_deposit(
    p_business_id => p_business_id,
    p_order_ids => v_sorted_order_ids,
    p_received_ves => p_received_ves,
    p_deposit_date => p_deposit_date,
    p_applied_rate => p_applied_rate,
    p_reference => p_reference,
    p_expected_original_net_usd => p_expected_original_net_usd
  );

  v_result_payload := jsonb_build_array(
    cashea.deposit_receipt_to_jsonb(
      v_receipt.deposit_id,
      v_receipt.business_id,
      v_receipt.deposit_date,
      v_receipt.received_ves,
      v_receipt.applied_rate,
      v_receipt.original_net_usd,
      v_receipt.expected_net_usd,
      v_receipt.implied_rate,
      v_receipt.difference_usd,
      v_receipt.reference,
      v_receipt.report_business_id,
      v_receipt.report_adjustments,
      v_receipt.adjustment_note,
      v_receipt.created_by,
      v_receipt.created_at,
      v_receipt.order_ids
    )
  );

  UPDATE cashea.deposit_requests r
  SET result_payload = v_result_payload
  WHERE r.business_id = p_business_id
    AND r.user_id = v_actor
    AND r.request_id = p_request_id;

  RETURN QUERY
  SELECT
    v_receipt.deposit_id,
    v_receipt.business_id,
    v_receipt.deposit_date,
    v_receipt.received_ves,
    v_receipt.applied_rate,
    v_receipt.original_net_usd,
    v_receipt.expected_net_usd,
    v_receipt.implied_rate,
    v_receipt.difference_usd,
    v_receipt.reference,
    v_receipt.report_business_id,
    v_receipt.report_adjustments,
    v_receipt.adjustment_note,
    v_receipt.created_by,
    v_receipt.created_at,
    v_receipt.order_ids;
END;
$$;


ALTER FUNCTION "cashea"."register_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_expected_original_net_usd" numeric, "p_applied_rate" numeric, "p_reference" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."register_deposits"("p_report_business_id" "uuid", "p_request_id" "uuid", "p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric DEFAULT NULL::numeric, "p_reference" "text" DEFAULT NULL::"text", "p_adjustments" "jsonb" DEFAULT NULL::"jsonb", "p_adjustment_note" "text" DEFAULT NULL::"text") RETURNS TABLE("deposit_id" "uuid", "business_id" "uuid", "deposit_date" "date", "received_ves" numeric, "applied_rate" numeric, "original_net_usd" numeric, "expected_net_usd" numeric, "implied_rate" numeric, "difference_usd" numeric, "reference" "text", "report_business_id" "uuid", "report_adjustments" "jsonb", "adjustment_note" "text", "created_by" "uuid", "created_at" timestamp with time zone, "order_ids" "uuid"[])
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_prepared record;
  v_request_payload jsonb;
  v_request cashea.deposit_requests%ROWTYPE;
  v_receipt record;
  v_result_payload jsonb := '[]'::jsonb;
BEGIN
  IF NOT private.has_permission('cashea.manage') THEN
    RAISE EXCEPTION 'Solo un administrador puede registrar un Depósito Cashea';
  END IF;

  IF p_report_business_id IS NULL THEN
    RAISE EXCEPTION 'Negocio inexistente, inactivo o no autorizado';
  END IF;

  PERFORM private.require_business_permission(
    p_report_business_id,
    'cashea.manage',
    'Solo un administrador puede registrar un Depósito Cashea'
  );

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'Falta la clave de confirmación del Depósito Cashea.';
  END IF;

  SELECT * INTO STRICT v_prepared
  FROM cashea.prepare_deposits_batch(
    p_entries => p_entries,
    p_total_received_ves => p_total_received_ves,
    p_deposit_date => p_deposit_date,
    p_applied_rate => p_applied_rate,
    p_report_business_id => p_report_business_id,
    p_adjustments => p_adjustments,
    p_adjustment_note => p_adjustment_note,
    p_require_original_net => true
  );

  v_request_payload := jsonb_build_object(
    'report_business_id', p_report_business_id,
    'entries', v_prepared.canonical_entries,
    'total_received_ves', p_total_received_ves::numeric(14,2),
    'deposit_date', p_deposit_date,
    'applied_rate', CASE WHEN p_applied_rate IS NOT NULL THEN p_applied_rate::numeric(12,4) ELSE NULL END,
    'reference', nullif(btrim(p_reference), ''),
    'adjustments', v_prepared.normalized_adjustments,
    'adjustment_note', nullif(btrim(p_adjustment_note), '')
  );

  INSERT INTO cashea.deposit_requests (
    business_id,
    user_id,
    request_id,
    operation_kind,
    request_payload
  )
  VALUES (
    p_report_business_id,
    v_actor,
    p_request_id,
    'register_deposits',
    v_request_payload
  )
  ON CONFLICT ON CONSTRAINT deposit_requests_pkey DO NOTHING
  RETURNING * INTO v_request;

  IF NOT FOUND THEN
    SELECT r.* INTO STRICT v_request
    FROM cashea.deposit_requests r
    WHERE r.business_id = p_report_business_id
      AND r.user_id = v_actor
      AND r.request_id = p_request_id;

    IF v_request.operation_kind IS DISTINCT FROM 'register_deposits'
      OR v_request.request_payload IS DISTINCT FROM v_request_payload
    THEN
      RAISE EXCEPTION 'La clave de confirmación ya se usó con otro Depósito Cashea.';
    END IF;

    RETURN QUERY SELECT * FROM cashea.decode_deposit_receipts(v_request.result_payload);
    RETURN;
  END IF;

  FOR v_receipt IN
    SELECT *
    FROM cashea.execute_deposits_batch(
      p_canonical_entries => v_prepared.canonical_entries,
      p_deposit_date => p_deposit_date,
      p_applied_rate => p_applied_rate,
      p_reference => p_reference,
      p_report_business_id => p_report_business_id,
      p_adjustment_note => p_adjustment_note,
      p_require_positive_original_net => (
        v_prepared.normalized_adjustments IS NOT NULL
        AND jsonb_array_length(v_prepared.canonical_entries) > 1
      )
    )
  LOOP
    v_result_payload := v_result_payload || jsonb_build_array(
      cashea.deposit_receipt_to_jsonb(
        v_receipt.deposit_id,
        v_receipt.business_id,
        v_receipt.deposit_date,
        v_receipt.received_ves,
        v_receipt.applied_rate,
        v_receipt.original_net_usd,
        v_receipt.expected_net_usd,
        v_receipt.implied_rate,
        v_receipt.difference_usd,
        v_receipt.reference,
        v_receipt.report_business_id,
        v_receipt.report_adjustments,
        v_receipt.adjustment_note,
        v_receipt.created_by,
        v_receipt.created_at,
        v_receipt.order_ids
      )
    );

    deposit_id := v_receipt.deposit_id;
    business_id := v_receipt.business_id;
    deposit_date := v_receipt.deposit_date;
    received_ves := v_receipt.received_ves;
    applied_rate := v_receipt.applied_rate;
    original_net_usd := v_receipt.original_net_usd;
    expected_net_usd := v_receipt.expected_net_usd;
    implied_rate := v_receipt.implied_rate;
    difference_usd := v_receipt.difference_usd;
    reference := v_receipt.reference;
    report_business_id := v_receipt.report_business_id;
    report_adjustments := v_receipt.report_adjustments;
    adjustment_note := v_receipt.adjustment_note;
    created_by := v_receipt.created_by;
    created_at := v_receipt.created_at;
    order_ids := v_receipt.order_ids;
    RETURN NEXT;
  END LOOP;

  UPDATE cashea.deposit_requests r
  SET result_payload = v_result_payload
  WHERE r.business_id = p_report_business_id
    AND r.user_id = v_actor
    AND r.request_id = p_request_id;
END;
$$;


ALTER FUNCTION "cashea"."register_deposits"("p_report_business_id" "uuid", "p_request_id" "uuid", "p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_adjustments" "jsonb", "p_adjustment_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."revert_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") RETURNS TABLE("deposit_id" "uuid", "business_id" "uuid", "deposit_date" "date", "received_ves" numeric, "applied_rate" numeric, "original_net_usd" numeric, "expected_net_usd" numeric, "implied_rate" numeric, "difference_usd" numeric, "reference" "text", "report_business_id" "uuid", "report_adjustments" "jsonb", "adjustment_note" "text", "created_by" "uuid", "created_at" timestamp with time zone, "reverted_at" timestamp with time zone, "reverted_by" "uuid", "revert_note" "text", "reopened_order_ids" "uuid"[])
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_note text := nullif(btrim(p_note), '');
  v_request_payload jsonb;
  v_request cashea.deposit_requests%ROWTYPE;
  v_receipt record;
  v_result_payload jsonb;
BEGIN
  PERFORM private.require_business_permission(
    p_business_id,
    'cashea.manage',
    'Solo un administrador puede revertir un Depósito Cashea'
  );

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'Falta la clave de confirmación de la reversión del Depósito Cashea.';
  END IF;

  IF p_deposit_id IS NULL THEN
    RAISE EXCEPTION 'Depósito Cashea inexistente o perteneciente a otro negocio';
  END IF;

  IF v_note IS NULL THEN
    RAISE EXCEPTION 'La nota de la reversión es requerida';
  END IF;

  v_request_payload := jsonb_build_object(
    'deposit_id', p_deposit_id,
    'note', v_note
  );

  INSERT INTO cashea.deposit_requests (
    business_id,
    user_id,
    request_id,
    operation_kind,
    request_payload
  )
  VALUES (
    p_business_id,
    v_actor,
    p_request_id,
    'revert_deposit',
    v_request_payload
  )
  ON CONFLICT ON CONSTRAINT deposit_requests_pkey DO NOTHING
  RETURNING * INTO v_request;

  IF NOT FOUND THEN
    SELECT r.* INTO STRICT v_request
    FROM cashea.deposit_requests r
    WHERE r.business_id = p_business_id
      AND r.user_id = v_actor
      AND r.request_id = p_request_id;

    IF v_request.operation_kind IS DISTINCT FROM 'revert_deposit'
      OR v_request.request_payload IS DISTINCT FROM v_request_payload
    THEN
      RAISE EXCEPTION 'La clave de confirmación ya se usó con otra reversión de Depósito Cashea.';
    END IF;

    RETURN QUERY
    SELECT
      d.deposit_id,
      d.business_id,
      d.deposit_date,
      d.received_ves,
      d.applied_rate,
      d.original_net_usd,
      d.expected_net_usd,
      d.implied_rate,
      d.difference_usd,
      d.reference,
      d.report_business_id,
      d.report_adjustments,
      d.adjustment_note,
      d.created_by,
      d.created_at,
      (v_request.result_payload->>'reverted_at')::timestamptz,
      (v_request.result_payload->>'reverted_by')::uuid,
      v_request.result_payload->>'revert_note',
      ARRAY(SELECT jsonb_array_elements_text(v_request.result_payload->'reopened_order_ids'))::uuid[]
    FROM cashea.decode_deposit_receipts(jsonb_build_array(v_request.result_payload)) d;
    RETURN;
  END IF;

  SELECT * INTO STRICT v_receipt
  FROM cashea.apply_deposit_reversal(p_business_id, p_deposit_id, v_note);

  v_result_payload := cashea.deposit_receipt_to_jsonb(
    v_receipt.deposit_id,
    v_receipt.business_id,
    v_receipt.deposit_date,
    v_receipt.received_ves,
    v_receipt.applied_rate,
    v_receipt.original_net_usd,
    v_receipt.expected_net_usd,
    v_receipt.implied_rate,
    v_receipt.difference_usd,
    v_receipt.reference,
    v_receipt.report_business_id,
    v_receipt.report_adjustments,
    v_receipt.adjustment_note,
    v_receipt.created_by,
    v_receipt.created_at
  ) || jsonb_build_object(
    'reverted_at', v_receipt.reverted_at,
    'reverted_by', v_receipt.reverted_by,
    'revert_note', v_receipt.revert_note,
    'reopened_order_ids', to_jsonb(v_receipt.reopened_order_ids)
  );

  UPDATE cashea.deposit_requests r
  SET result_payload = v_result_payload
  WHERE r.business_id = p_business_id
    AND r.user_id = v_actor
    AND r.request_id = p_request_id;

  RETURN QUERY
  SELECT
    v_receipt.deposit_id,
    v_receipt.business_id,
    v_receipt.deposit_date,
    v_receipt.received_ves,
    v_receipt.applied_rate,
    v_receipt.original_net_usd,
    v_receipt.expected_net_usd,
    v_receipt.implied_rate,
    v_receipt.difference_usd,
    v_receipt.reference,
    v_receipt.report_business_id,
    v_receipt.report_adjustments,
    v_receipt.adjustment_note,
    v_receipt.created_by,
    v_receipt.created_at,
    v_receipt.reverted_at,
    v_receipt.reverted_by,
    v_receipt.revert_note,
    v_receipt.reopened_order_ids;
END;
$$;


ALTER FUNCTION "cashea"."revert_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."update_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean DEFAULT false, "p_iva_pct" numeric DEFAULT NULL::numeric, "p_islr_pct" numeric DEFAULT NULL::numeric) RETURNS TABLE("business_id" "uuid", "service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric, "updated_by" "uuid", "updated_at" timestamp with time zone, "recalculated_count" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_rates record;
  v_saved public.app_settings%ROWTYPE;
  v_recalculated integer := 0;
BEGIN
  PERFORM private.require_business_permission(
    p_business_id,
    'cashea.configure',
    'Solo un administrador puede cambiar las tasas de Cashea'
  );

  IF p_service_fee_pct IS NULL
    OR p_advance_fee_pct IS NULL
    OR p_service_fee_pct NOT BETWEEN 0 AND 100
    OR p_advance_fee_pct NOT BETWEEN 0 AND 100
    OR (p_iva_pct IS NOT NULL AND p_iva_pct NOT BETWEEN 0 AND 100)
    OR (p_islr_pct IS NOT NULL AND p_islr_pct NOT BETWEEN 0 AND 100)
  THEN
    RAISE EXCEPTION 'Las tasas de Cashea deben estar entre 0 y 100';
  END IF;

  IF p_service_fee_pct <> round(p_service_fee_pct, 2)
    OR p_advance_fee_pct <> round(p_advance_fee_pct, 2)
    OR (p_iva_pct IS NOT NULL AND p_iva_pct <> round(p_iva_pct, 2))
    OR (p_islr_pct IS NOT NULL AND p_islr_pct <> round(p_islr_pct, 2))
  THEN
    RAISE EXCEPTION 'Las tasas de Cashea admiten como máximo dos decimales';
  END IF;

  PERFORM 1 FROM public.businesses b WHERE b.id = p_business_id FOR NO KEY UPDATE;

  SELECT * INTO v_rates FROM private.get_cashea_rates(p_business_id);

  INSERT INTO public.app_settings (
    business_id,
    cashea_service_fee_pct,
    cashea_advance_fee_pct,
    cashea_iva_pct,
    cashea_islr_pct,
    updated_by,
    updated_at
  )
  VALUES (
    p_business_id,
    p_service_fee_pct,
    p_advance_fee_pct,
    coalesce(p_iva_pct, v_rates.iva_pct),
    coalesce(p_islr_pct, v_rates.islr_pct),
    (SELECT auth.uid()),
    now()
  )
  ON CONFLICT ON CONSTRAINT app_settings_pkey DO UPDATE
  SET cashea_service_fee_pct = excluded.cashea_service_fee_pct,
      cashea_advance_fee_pct = excluded.cashea_advance_fee_pct,
      cashea_iva_pct = coalesce(p_iva_pct, app_settings.cashea_iva_pct),
      cashea_islr_pct = coalesce(p_islr_pct, app_settings.cashea_islr_pct),
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at
  RETURNING * INTO v_saved;

  IF coalesce(p_apply_to_pending, false) THEN
    WITH locked_pending AS (
      SELECT o.id
      FROM public.cashea_orders o
      WHERE o.business_id = p_business_id
        AND o.status = 'pending'::public.cashea_order_status
      ORDER BY o.id
      FOR UPDATE
    )
    UPDATE public.cashea_orders o
    SET service_fee_pct = v_saved.cashea_service_fee_pct,
        advance_fee_pct = v_saved.cashea_advance_fee_pct,
        iva_pct = v_saved.cashea_iva_pct,
        islr_pct = v_saved.cashea_islr_pct,
        expected_net_usd = cashea.expected_net(
          o.total_usd,
          o.financed_usd,
          v_saved.cashea_service_fee_pct,
          v_saved.cashea_advance_fee_pct,
          v_saved.cashea_iva_pct,
          v_saved.cashea_islr_pct,
          o.initial_coupon_usd
        )
    FROM locked_pending lp
    WHERE o.id = lp.id;

    GET DIAGNOSTICS v_recalculated = ROW_COUNT;
  END IF;

  RETURN QUERY
  SELECT
    v_saved.business_id,
    v_saved.cashea_service_fee_pct::numeric,
    v_saved.cashea_advance_fee_pct::numeric,
    v_saved.cashea_iva_pct::numeric,
    v_saved.cashea_islr_pct::numeric,
    v_saved.updated_by,
    v_saved.updated_at,
    v_recalculated;
END;
$$;


ALTER FUNCTION "cashea"."update_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."validate_and_normalize_adjustments"("p_adjustments" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
DECLARE
  v_part record;
  v_delta numeric;
  v_normalized jsonb := '{}'::jsonb;
BEGIN
  IF p_adjustments IS NULL OR jsonb_typeof(p_adjustments) <> 'object' OR p_adjustments = '{}'::jsonb THEN
    RAISE EXCEPTION 'Ajuste de reporte Cashea inválido';
  END IF;

  FOR v_part IN SELECT key, value FROM jsonb_each(p_adjustments) ORDER BY key LOOP
    IF v_part.key NOT IN ('iva_withheld', 'prior_cancellations', 'service_refund', 'bank_errors', 'coupon_reversal')
      OR jsonb_typeof(v_part.value) <> 'number'
    THEN
      RAISE EXCEPTION 'Ajuste de reporte Cashea inválido';
    END IF;

    v_delta := v_part.value::numeric;
    IF v_delta = 0
      OR v_delta <> round(v_delta, 2)
      OR abs(v_delta) >= 10000000000
      OR (v_part.key IN ('iva_withheld', 'service_refund') AND v_delta < 0)
      OR (v_part.key = 'coupon_reversal' AND v_delta > 0)
    THEN
      RAISE EXCEPTION 'Ajuste de reporte Cashea inválido';
    END IF;

    v_normalized := jsonb_set(v_normalized, ARRAY[v_part.key], to_jsonb(v_delta::numeric(12,2)));
  END LOOP;

  RETURN v_normalized;
END;
$$;


ALTER FUNCTION "cashea"."validate_and_normalize_adjustments"("p_adjustments" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."validate_deposit_order_ids"("p_order_ids" "uuid"[]) RETURNS "uuid"[]
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
DECLARE
  v_order_count integer := coalesce(cardinality(p_order_ids), 0);
  v_sorted_order_ids uuid[];
BEGIN
  IF v_order_count = 0 THEN
    RAISE EXCEPTION 'Selecciona al menos una Orden Cashea';
  END IF;

  IF EXISTS (SELECT 1 FROM unnest(p_order_ids) AS x WHERE x IS NULL) THEN
    RAISE EXCEPTION 'Orden Cashea inexistente o perteneciente a otro negocio';
  END IF;

  IF (SELECT count(DISTINCT x) FROM unnest(p_order_ids) AS x) < v_order_count THEN
    RAISE EXCEPTION 'Una Orden Cashea está repetida en el depósito';
  END IF;

  SELECT array_agg(x ORDER BY x) INTO v_sorted_order_ids
  FROM unnest(p_order_ids) AS x;

  RETURN v_sorted_order_ids;
END;
$$;


ALTER FUNCTION "cashea"."validate_deposit_order_ids"("p_order_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."validate_deposit_scalar_inputs"("p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric DEFAULT NULL::numeric) RETURNS "void"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
BEGIN
  IF p_received_ves IS NULL OR p_received_ves <= 0 THEN
    RAISE EXCEPTION 'Los bolívares recibidos deben ser mayores a cero';
  END IF;

  IF p_received_ves <> round(p_received_ves, 2) THEN
    RAISE EXCEPTION 'Los bolívares recibidos admiten como máximo dos decimales';
  END IF;

  IF p_received_ves >= 1000000000000 THEN
    RAISE EXCEPTION 'Los bolívares recibidos exceden el máximo permitido';
  END IF;

  IF p_applied_rate IS NOT NULL THEN
    IF p_applied_rate <= 0 THEN
      RAISE EXCEPTION 'La tasa aplicada debe ser mayor a cero';
    END IF;

    IF p_applied_rate <> round(p_applied_rate, 4) THEN
      RAISE EXCEPTION 'La tasa aplicada admite como máximo cuatro decimales';
    END IF;

    IF p_applied_rate >= 100000000 THEN
      RAISE EXCEPTION 'La tasa aplicada excede el máximo permitido';
    END IF;
  END IF;

  IF p_deposit_date IS NULL THEN
    RAISE EXCEPTION 'La fecha del depósito es requerida';
  END IF;

  IF p_deposit_date > private.business_today() THEN
    RAISE EXCEPTION 'La fecha del depósito no puede ser futura';
  END IF;
END;
$$;


ALTER FUNCTION "cashea"."validate_deposit_scalar_inputs"("p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."void_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") RETURNS TABLE("id" "uuid", "business_id" "uuid", "sale_id" "uuid", "sale_date" "date", "order_number" "text", "invoice_number" "text", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "coupon_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "status" "public"."cashea_order_status", "voided_at" timestamp with time zone, "voided_by" "uuid", "void_reason" "public"."cashea_void_reason", "void_note" "text", "void_exchange_rate" numeric, "can_reattach" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_order public.cashea_orders%rowtype;
  v_note text := btrim(p_note);
  v_void_exchange_rate numeric(12,4);
  v_request_payload jsonb;
  v_request cashea.order_void_requests%rowtype;
BEGIN
  PERFORM private.require_business_permission(
    p_business_id,
    'cashea.manage',
    'Solo un administrador puede anular una Orden Cashea'
  );

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'Falta la clave de confirmación de la anulación.';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'La Orden Cashea es requerida para la anulación.';
  END IF;

  IF p_reason IS NULL THEN
    RAISE EXCEPTION 'El motivo de la anulación es requerido';
  END IF;

  IF nullif(v_note, '') IS NULL THEN
    RAISE EXCEPTION 'La nota de la anulación es requerida';
  END IF;

  v_request_payload := jsonb_build_object(
    'order_id', p_order_id,
    'reason', p_reason::text,
    'note', v_note
  );

  SELECT *
  INTO v_order
  FROM public.cashea_orders o
  WHERE o.business_id = p_business_id
    AND o.id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orden Cashea inexistente o perteneciente a otro negocio';
  END IF;

  INSERT INTO cashea.order_void_requests (
    business_id,
    user_id,
    request_id,
    order_id,
    request_payload
  )
  VALUES (
    p_business_id,
    v_actor,
    p_request_id,
    p_order_id,
    v_request_payload
  )
  ON CONFLICT ON CONSTRAINT order_void_requests_pkey DO NOTHING
  RETURNING * INTO v_request;

  IF NOT FOUND THEN
    SELECT r.* INTO STRICT v_request
    FROM cashea.order_void_requests r
    WHERE r.business_id = p_business_id
      AND r.user_id = v_actor
      AND r.request_id = p_request_id;

    IF v_request.request_payload IS DISTINCT FROM v_request_payload THEN
      RAISE EXCEPTION 'La clave de confirmación ya se usó con otra anulación de Orden Cashea.';
    END IF;

    RETURN QUERY SELECT * FROM cashea.void_order_receipt(p_business_id, v_request.order_id);
    RETURN;
  END IF;

  IF v_order.status = 'collected'::public.cashea_order_status THEN
    RAISE EXCEPTION 'Una Orden Cashea Cobrada no se anula: primero revierte su depósito';
  END IF;

  IF v_order.status = 'voided'::public.cashea_order_status THEN
    RAISE EXCEPTION 'La Orden Cashea ya está anulada';
  END IF;

  IF p_reason = 'customer_return'::public.cashea_void_reason THEN
    SELECT er.rate
    INTO v_void_exchange_rate
    FROM private.current_exchange_rate(p_business_id) er;

    v_void_exchange_rate := COALESCE(v_void_exchange_rate, v_order.exchange_rate);
  ELSE
    v_void_exchange_rate := NULL;
  END IF;

  UPDATE public.cashea_orders
  SET status = 'voided'::public.cashea_order_status,
      voided_at = now(),
      voided_by = v_actor,
      void_reason = p_reason,
      void_note = v_note,
      void_exchange_rate = v_void_exchange_rate
  WHERE public.cashea_orders.business_id = p_business_id
    AND public.cashea_orders.id = p_order_id;

  RETURN QUERY SELECT * FROM cashea.void_order_receipt(p_business_id, p_order_id);
END;
$$;


ALTER FUNCTION "cashea"."void_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "cashea"."void_order_receipt"("p_business_id" "uuid", "p_order_id" "uuid") RETURNS TABLE("id" "uuid", "business_id" "uuid", "sale_id" "uuid", "sale_date" "date", "order_number" "text", "invoice_number" "text", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "coupon_usd" numeric, "initial_coupon_usd" numeric, "receivable_usd" numeric, "status" "public"."cashea_order_status", "voided_at" timestamp with time zone, "voided_by" "uuid", "void_reason" "public"."cashea_void_reason", "void_note" "text", "void_exchange_rate" numeric, "can_reattach" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT
    o.id,
    o.business_id,
    o.sale_id,
    o.sale_date,
    o.order_number,
    o.invoice_number,
    o.total_usd,
    o.paid_today_usd,
    o.financed_usd,
    o.coupon_usd,
    o.initial_coupon_usd,
    o.receivable_usd,
    o.status,
    o.voided_at,
    o.voided_by,
    o.void_reason,
    o.void_note,
    o.void_exchange_rate,
    (
      o.status = 'voided'::public.cashea_order_status
      AND o.void_reason = 'registration_error'::public.cashea_void_reason
      AND o.sale_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.cashea_orders other
        WHERE other.business_id = o.business_id
          AND other.sale_id = o.sale_id
          AND (
            other.status <> 'voided'::public.cashea_order_status
            OR other.void_reason = 'customer_return'::public.cashea_void_reason
          )
      )
    ) AS can_reattach
  FROM cashea.orders o
  WHERE o.business_id = p_business_id
    AND o.id = p_order_id;
$$;


ALTER FUNCTION "cashea"."void_order_receipt"("p_business_id" "uuid", "p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "identity"."list_managed_users"() RETURNS TABLE("id" "uuid", "email" "text", "fullname" "text", "role" "public"."roles", "is_active" boolean, "default_business_id" "uuid", "business_ids" "uuid"[], "created_at" timestamp with time zone, "updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if (select auth.uid()) is null or not private.has_permission('users.manage') then
    raise exception 'Solo un administrador puede consultar usuarios';
  end if;

  return query
  select
    u.id,
    u.email::text,
    u.fullname::text,
    u.role,
    u.is_active,
    u.default_business_id,
    coalesce(
      array(
        select uba.business_id
        from public.user_business_access uba
        join public.businesses b on b.id = uba.business_id and b.is_active
        where uba.user_id = u.id
        order by uba.created_at asc, uba.business_id asc
      ),
      '{}'::uuid[]
    ) as business_ids,
    u.created_at,
    u.updated_at
  from public.users u
  order by u.created_at desc, u.id asc;
end;
$$;


ALTER FUNCTION "identity"."list_managed_users"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "identity"."my_access"() RETURNS TABLE("profile" "public"."users", "permissions" "public"."app_permission"[], "business_ids" "uuid"[])
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  with actor as (
    select u as profile, private.permissions_for(u.role) as grants
    from public.users u
    where u.id = (select auth.uid()) and u.is_active
  ), scoped as (
    select actor.*, array(
      select b.id from public.businesses b
      where b.is_active and 'operations.use' = any(actor.grants)
        and ('businesses.all' = any(actor.grants) or exists (
          select 1 from public.user_business_access a
          where a.user_id = (actor.profile).id and a.business_id = b.id
        ))
      order by b.id
    ) as ids
    from actor
  )
  select profile, case when cardinality(ids) > 0 then grants else '{}'::public.app_permission[] end, ids
  from scoped
$$;


ALTER FUNCTION "identity"."my_access"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "identity"."replace_user_business_access"("p_user_id" "uuid", "p_target_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") RETURNS "uuid"[]
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_business_ids uuid[];
begin
  v_business_ids := identity.validate_business_access_payload(
    p_target_role,
    p_business_ids,
    p_default_business_id,
    p_is_active
  );

  delete from public.user_business_access uba
  where uba.user_id = p_user_id;

  insert into public.user_business_access (user_id, business_id)
  select p_user_id, business_id
  from unnest(v_business_ids) as business_id;

  return v_business_ids;
end;
$$;


ALTER FUNCTION "identity"."replace_user_business_access"("p_user_id" "uuid", "p_target_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "identity"."set_user_business_access"("p_user_id" "uuid", "p_business_ids" "uuid"[], "p_default_business_id" "uuid") RETURNS "public"."users"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_target public.users%rowtype;
  v_result public.users;
begin
  if (select auth.uid()) is null or not private.has_permission('users.manage') then
    raise exception 'Solo un administrador puede gestionar accesos de usuarios';
  end if;

  select u.*
  into v_target
  from public.users u
  where u.id = p_user_id
  for update;

  if not private.has_permission('users.manage') then
    raise exception 'Solo un administrador puede gestionar accesos de usuarios';
  end if;

  if not found then
    raise exception 'Usuario no encontrado';
  end if;

  perform identity.replace_user_business_access(
    p_user_id,
    v_target.role,
    v_target.is_active,
    p_business_ids,
    p_default_business_id
  );

  update public.users u
  set default_business_id = p_default_business_id,
      updated_at = now()
  where u.id = p_user_id
  returning u.*
  into v_result;

  return v_result;
end;
$$;


ALTER FUNCTION "identity"."set_user_business_access"("p_user_id" "uuid", "p_business_ids" "uuid"[], "p_default_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "identity"."update_user"("p_user_id" "uuid", "p_fullname" "text", "p_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") RETURNS TABLE("id" "uuid", "email" "text", "fullname" "text", "role" "public"."roles", "is_active" boolean, "default_business_id" "uuid", "business_ids" "uuid"[], "created_at" timestamp with time zone, "updated_at" timestamp with time zone)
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

  perform 1 from public.users u where u.role = 'admin' and u.is_active order by u.id for update;
  if not private.has_permission('users.manage') then
    raise exception 'Solo un administrador puede actualizar usuarios';
  end if;

  select u.*
  into v_target
  from public.users u
  where u.id = p_user_id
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
       select 1 from public.users u
       where u.id <> p_user_id and u.role = 'admin' and u.is_active
     ) then
    if not p_is_active then
      raise exception 'No puedes desactivar el último administrador activo';
    end if;
    raise exception 'Debe existir al menos un administrador activo';
  end if;

  v_business_ids := identity.replace_user_business_access(
    p_user_id,
    p_role,
    p_is_active,
    p_business_ids,
    p_default_business_id
  );

  update public.users u
  set fullname = trim(p_fullname),
      role = p_role,
      is_active = p_is_active,
      default_business_id = p_default_business_id,
      updated_at = now()
  where u.id = p_user_id
  returning u.*
  into v_result;

  return query
  select
    v_result.id,
    v_result.email::text,
    v_result.fullname::text,
    v_result.role,
    v_result.is_active,
    v_result.default_business_id,
    v_business_ids,
    v_result.created_at,
    v_result.updated_at;
end;
$$;


ALTER FUNCTION "identity"."update_user"("p_user_id" "uuid", "p_fullname" "text", "p_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "identity"."validate_business_access_payload"("p_target_role" "public"."roles", "p_business_ids" "uuid"[], "p_default_business_id" "uuid", "p_is_active" boolean DEFAULT true) RETURNS "uuid"[]
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_business_ids uuid[];
  v_has_global_business_scope boolean;
begin
  select coalesce(array_agg(distinct business_id order by business_id), array[]::uuid[])
  into v_business_ids
  from unnest(coalesce(p_business_ids, array[]::uuid[])) as business_id;

  if exists (
    select 1
    from unnest(v_business_ids) as business_id
    left join public.businesses b on b.id = business_id and b.is_active
    where b.id is null
  ) then
    raise exception 'Uno o más negocios no existen o están inactivos';
  end if;

  if p_default_business_id is null then
    raise exception 'El negocio predeterminado es requerido';
  end if;

  if not exists (
    select 1
    from public.businesses b
    where b.id = p_default_business_id
      and b.is_active
  ) then
    raise exception 'El negocio predeterminado no existe o está inactivo';
  end if;

  v_has_global_business_scope := 'businesses.all'::public.app_permission = any(private.permissions_for(p_target_role));

  if not v_has_global_business_scope then
    if coalesce(p_is_active, true) and cardinality(v_business_ids) = 0 then
      raise exception 'Un empleado activo debe tener al menos un negocio asignado';
    end if;

    if cardinality(v_business_ids) > 0 and p_default_business_id <> all(v_business_ids) then
      raise exception 'El negocio predeterminado debe pertenecer a los negocios asignados';
    end if;
  elsif cardinality(v_business_ids) > 0 and p_default_business_id <> all(v_business_ids) then
    raise exception 'Si se asignan negocios a un administrador, el negocio predeterminado debe pertenecer a esa lista';
  end if;

  return v_business_ids;
end;
$$;


ALTER FUNCTION "identity"."validate_business_access_payload"("p_target_role" "public"."roles", "p_business_ids" "uuid"[], "p_default_business_id" "uuid", "p_is_active" boolean) OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."inventory_movements" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "type" "public"."movement_types" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "quantity" integer NOT NULL,
    "user_id" "uuid" NOT NULL,
    "date" "date" DEFAULT (("now"() AT TIME ZONE 'America/Caracas'::"text"))::"date" NOT NULL,
    "time" time without time zone DEFAULT (("now"() AT TIME ZONE 'America/Caracas'::"text"))::time without time zone NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "return_id" "uuid",
    "stock_before" integer,
    "price_usd" numeric(12,2),
    "price_usd_before" numeric(12,2),
    "description_before" "text",
    "business_id" "uuid" NOT NULL,
    "adjustment_reason" "text",
    "sale_id" "uuid",
    "code_before" "text",
    "code_after" "text",
    "description_after" "text",
    CONSTRAINT "inventory_movements_adjustment_reason_length_check" CHECK ((("adjustment_reason" IS NULL) OR (("char_length"("btrim"("adjustment_reason")) >= 3) AND ("char_length"("btrim"("adjustment_reason")) <= 240)))),
    CONSTRAINT "inventory_movements_adjustment_reason_type_check" CHECK ((("adjustment_reason" IS NULL) OR ("type" = 'edit'::"public"."movement_types"))),
    CONSTRAINT "inventory_movements_quantity_check" CHECK ((("quantity" > 0) OR ("type" = ANY (ARRAY['edit'::"public"."movement_types", 'activation'::"public"."movement_types", 'deactivation'::"public"."movement_types"])))),
    CONSTRAINT "inventory_movements_sale_type_check" CHECK ((("sale_id" IS NULL) OR (("type" = 'exit'::"public"."movement_types") AND ("return_id" IS NULL))))
);


ALTER TABLE "public"."inventory_movements" OWNER TO "postgres";


COMMENT ON COLUMN "public"."inventory_movements"."adjustment_reason" IS 'Motivo operativo obligatorio para los ajustes manuales de existencias.';



CREATE OR REPLACE FUNCTION "inventory"."adjust_product_stock"("p_business_id" "uuid", "p_request_id" "uuid", "p_product_id" "uuid", "p_expected_stock" integer, "p_new_stock" integer, "p_reason" "text") RETURNS "public"."inventory_movements"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_previous_suppression text := current_setting('app.suppress_log_entry', true);
  v_actor uuid := auth.uid();
  v_product public.products%rowtype;
  v_movement public.inventory_movements%rowtype;
  v_reason text := btrim(p_reason);
  v_recorded_at timestamptz;
begin
  perform private.require_business_permission(
    p_business_id, 'products.manage', 'Solo un administrador puede ajustar existencias'
  );

  if p_request_id is null then
    raise exception using errcode = '22023', message = 'Falta la clave de confirmación del ajuste';
  end if;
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

  select * into v_product from public.products
  where business_id = p_business_id and id = p_product_id
  for update;
  if not found then
    raise exception 'Producto no encontrado';
  end if;

  select m.* into v_movement
  from inventory.stock_adjustment_requests r
  join public.inventory_movements m on m.business_id = r.business_id and m.id = r.movement_id
  where r.business_id = p_business_id and r.user_id = v_actor and r.request_id = p_request_id;
  if found then
    if v_movement.product_id <> p_product_id or v_movement.stock_before <> p_expected_stock
      or v_movement.stock_before + v_movement.quantity <> p_new_stock
      or v_movement.adjustment_reason <> v_reason then
      raise exception 'La clave de confirmación ya se usó con otro ajuste.';
    end if;
    return v_movement;
  end if;

  if v_product.stock <> p_expected_stock then
    raise exception using errcode = '40001', message = format(
      'Las existencias cambiaron de %s a %s mientras revisabas el ajuste. Actualiza el producto e inténtalo nuevamente.',
      p_expected_stock, v_product.stock
    );
  end if;
  if p_new_stock = v_product.stock then
    raise exception using errcode = '22023', message = 'Las nuevas existencias deben ser diferentes a las actuales';
  end if;

  v_recorded_at := inventory.stock_movement_time(p_business_id, p_product_id, now());
  perform set_config('app.suppress_log_entry', 'true', true);
  update public.products set stock = p_new_stock, updated_at = v_recorded_at
  where business_id = p_business_id and id = p_product_id;
  perform set_config('app.suppress_log_entry', v_previous_suppression, true);

  insert into public.inventory_movements (
    business_id, type, product_id, quantity, user_id, stock_before, price_usd, adjustment_reason,
    created_at, date, time
  ) values (
    p_business_id, 'edit', p_product_id, p_new_stock - v_product.stock, v_actor,
    v_product.stock, v_product.price_usd, v_reason, v_recorded_at,
    (v_recorded_at at time zone 'America/Caracas')::date, (v_recorded_at at time zone 'America/Caracas')::time
  ) returning * into v_movement;

  insert into inventory.stock_adjustment_requests (business_id, user_id, request_id, movement_id)
  values (p_business_id, v_actor, p_request_id, v_movement.id)
  on conflict (business_id, user_id, request_id) do nothing;
  if not found then
    raise exception 'La clave de confirmación ya se usó con otro ajuste.';
  end if;

  return v_movement;
end;
$$;


ALTER FUNCTION "inventory"."adjust_product_stock"("p_business_id" "uuid", "p_request_id" "uuid", "p_product_id" "uuid", "p_expected_stock" integer, "p_new_stock" integer, "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "inventory"."apply_commercial_exit"("p_business_id" "uuid", "p_product_id" "uuid", "p_quantity" integer, "p_price_usd" numeric, "p_user_id" "uuid", "p_sale_id" "uuid", "p_return_id" "uuid", "p_date" "date", "p_time" time without time zone, "p_created_at" timestamp with time zone) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_product public.products%rowtype;
  v_recorded_at timestamptz;
  v_local_time timestamp;
  v_movement_id uuid;
begin
  select * into v_product
  from public.products
  where business_id = p_business_id and id = p_product_id
  for update;

  if not found then
    raise exception 'Producto inexistente o perteneciente a otro negocio';
  end if;

  if v_product.stock < p_quantity then
    raise exception 'Existencia insuficiente para el producto %', v_product.code;
  end if;

  v_recorded_at := inventory.stock_movement_time(
    p_business_id,
    p_product_id,
    coalesce(p_created_at, now())
  );
  v_local_time := case
    when v_recorded_at = p_created_at then p_date + p_time
    else v_recorded_at at time zone 'America/Caracas'
  end;

  update public.products
  set stock = stock - p_quantity,
      updated_at = greatest(now(), v_recorded_at)
  where business_id = p_business_id and id = p_product_id;

  insert into public.inventory_movements (
    business_id, type, product_id, quantity, user_id, date, time, created_at,
    sale_id, return_id, stock_before, price_usd
  ) values (
    p_business_id, 'exit', p_product_id, p_quantity, p_user_id,
    v_local_time::date, v_local_time::time, v_recorded_at,
    p_sale_id, p_return_id, v_product.stock, p_price_usd
  )
  returning id into v_movement_id;

  return v_movement_id;
end;
$$;


ALTER FUNCTION "inventory"."apply_commercial_exit"("p_business_id" "uuid", "p_product_id" "uuid", "p_quantity" integer, "p_price_usd" numeric, "p_user_id" "uuid", "p_sale_id" "uuid", "p_return_id" "uuid", "p_date" "date", "p_time" time without time zone, "p_created_at" timestamp with time zone) OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "inventory"."entries" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "business_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "request_id" "uuid" NOT NULL,
    "requested_lines" "jsonb" NOT NULL
);


ALTER TABLE "inventory"."entries" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "inventory"."apply_entry_line"("p_entry" "inventory"."entries", "p_number" integer, "p_line" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
declare
  v_edit jsonb := p_line->'catalog_edit';
  v_product_id uuid;
  v_movement_id uuid;
begin
  if jsonb_typeof(p_line->'quantity') is distinct from 'number'
     or p_line->>'quantity' !~ '^[1-9][0-9]*$' then
    raise exception 'La cantidad debe ser un entero positivo.';
  end if;

  if p_line ? 'product_id' then
    if p_line - array['product_id', 'quantity', 'catalog_edit'] <> '{}' or p_line->>'product_id' is null then
      raise exception 'La reposición contiene campos no admitidos.';
    end if;
    v_product_id := (p_line->>'product_id')::uuid;

    if v_edit is not null then
      if jsonb_typeof(v_edit) <> 'object' or v_edit = '{}'
         or v_edit - array['description', 'price_usd'] <> '{}'
         or (v_edit ? 'description' and jsonb_typeof(v_edit->'description') <> 'string')
         or (v_edit ? 'price_usd' and jsonb_typeof(v_edit->'price_usd') <> 'number') then
        raise exception 'Revisa los cambios de descripción y precio del Producto.';
      end if;

      perform inventory.edit_product(
        p_entry.business_id, v_product_id,
        p_description => v_edit->>'description',
        p_price_usd => (v_edit->>'price_usd')::numeric
      );
    end if;
  else
    if jsonb_typeof(p_line->'code') is distinct from 'string' or btrim(p_line->>'code') = ''
       or jsonb_typeof(p_line->'description') is distinct from 'string' or btrim(p_line->>'description') = ''
       or jsonb_typeof(p_line->'price_usd') is distinct from 'number' or (p_line->>'price_usd')::numeric < 0 then
      raise exception 'Revisa el código, la descripción y el precio del Producto nuevo.';
    end if;

    if p_line - array['code', 'description', 'quantity', 'price_usd'] <> '{}' then
      raise exception 'El Producto nuevo contiene campos no admitidos.';
    end if;
    if (p_line->>'price_usd')::numeric <> round((p_line->>'price_usd')::numeric, 2) then
      raise exception 'El precio admite hasta dos decimales.';
    end if;

    insert into public.products (business_id, code, description, price_usd, stock)
    values (p_entry.business_id, btrim(p_line->>'code'), btrim(p_line->>'description'),
            (p_line->>'price_usd')::numeric, 0)
    on conflict (business_id, code) do nothing
    returning id into v_product_id;
    if not found then
      raise exception 'El código % ya existe.', btrim(p_line->>'code');
    end if;
  end if;

  -- The existing entry movement trigger locks the product and applies the stock change.
  insert into public.inventory_movements (business_id, product_id, type, quantity, user_id)
  values (p_entry.business_id, v_product_id, 'entry', (p_line->>'quantity')::integer, p_entry.user_id)
  returning id into v_movement_id;

  insert into inventory.entry_lines (business_id, entry_id, line_number, movement_id, code, description)
  select p_entry.business_id, p_entry.id, p_number, v_movement_id, p.code, p.description
  from public.products p where p.business_id = p_entry.business_id and p.id = v_product_id;
exception
  when raise_exception or invalid_parameter_value then
    raise exception 'Renglón %: %', p_number, sqlerrm;
  when data_exception then
    raise exception 'Renglón %: Revisa el formato y los límites de los datos.', p_number;
end;
$_$;


ALTER FUNCTION "inventory"."apply_entry_line"("p_entry" "inventory"."entries", "p_number" integer, "p_line" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "inventory"."capture_product_identity"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_code text;
  v_description text;
begin
  select p.code, p.description
  into v_code, v_description
  from public.products p
  where p.business_id = new.business_id
    and p.id = new.product_id
  for update;

  if new.product_code is null then
    new.product_code := v_code;
  end if;

  if new.product_description is null then
    new.product_description := v_description;
  end if;

  return new;
end;
$$;


ALTER FUNCTION "inventory"."capture_product_identity"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "inventory"."confirm_entry"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb") RETURNS TABLE("entry_id" "uuid", "business_id" "uuid", "user_id" "uuid", "created_at" timestamp with time zone, "lines" "jsonb")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := auth.uid();
  v_entry inventory.entries%rowtype;
  v_line jsonb;
  v_number integer;
begin
  perform private.require_business_permission(p_business_id, 'operations.use');
  if p_request_id is null then
    raise exception 'Falta la clave de confirmación de la Entrada.';
  end if;

  if jsonb_typeof(p_lines) is distinct from 'array' or p_lines = '[]'::jsonb then
    raise exception 'La Entrada debe tener al menos un renglón.';
  end if;

  insert into inventory.entries (business_id, user_id, request_id, requested_lines)
  values (p_business_id, v_actor, p_request_id, p_lines)
  on conflict on constraint entry_request do nothing
  returning * into v_entry;

  if not found then
    select e.* into strict v_entry from inventory.entries e
    where e.business_id = p_business_id and e.user_id = v_actor and e.request_id = p_request_id;
    if v_entry.requested_lines is distinct from p_lines then
      raise exception 'La clave de confirmación ya se usó con otra Entrada.';
    end if;
  else
    for v_line, v_number in
      select value, ordinality from jsonb_array_elements(p_lines) with ordinality
    loop
      perform inventory.apply_entry_line(v_entry, v_number, v_line);
    end loop;
  end if;

  return query select v_entry.id, p_business_id, v_actor, v_entry.created_at,
    inventory.entry_receipt_lines(p_business_id, v_entry.id);
end;
$$;


ALTER FUNCTION "inventory"."confirm_entry"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "inventory"."edit_product"("p_business_id" "uuid", "p_product_id" "uuid", "p_code" character varying DEFAULT NULL::character varying, "p_description" character varying DEFAULT NULL::character varying, "p_price_usd" numeric DEFAULT NULL::numeric, "p_stock" integer DEFAULT NULL::integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_old public.products%rowtype;
  v_code text;
  v_description text;
  v_price numeric;
begin
  perform private.require_business_permission(
    p_business_id, 'products.manage', 'Solo un administrador puede editar productos'
  );

  select * into v_old from public.products
  where business_id = p_business_id and id = p_product_id for update;
  if not found then
    raise exception 'Producto no encontrado';
  end if;

  if p_stock is not null and p_stock <> v_old.stock then
    raise exception using errcode = '22023',
      message = 'Las existencias deben modificarse mediante un ajuste de inventario';
  end if;

  v_code := coalesce(btrim(p_code), v_old.code);
  v_description := coalesce(btrim(p_description), v_old.description);
  v_price := coalesce(p_price_usd, v_old.price_usd);

  if v_code = '' then
    raise exception using errcode = '22023', message = 'El código es obligatorio';
  elsif char_length(v_code) > 20 then
    raise exception using errcode = '22023', message = 'El código no puede superar 20 caracteres';
  elsif v_description = '' then
    raise exception using errcode = '22023', message = 'La descripción es obligatoria';
  elsif char_length(v_description) > 120 then
    raise exception using errcode = '22023', message = 'La descripción no puede superar 120 caracteres';
  elsif v_price < 0 then
    raise exception using errcode = '22023', message = 'El precio no puede ser negativo';
  elsif v_price > 9999999999.99 or v_price <> round(v_price, 2) then
    raise exception using errcode = '22023', message = 'Revisa el precio y usa hasta dos decimales';
  end if;

  if (v_code, v_description, v_price) = (v_old.code, v_old.description, v_old.price_usd) then
    raise exception using errcode = '22023', message = 'No se detectaron cambios en los datos del producto';
  end if;

  begin
    update public.products
    set code = v_code, description = v_description, price_usd = v_price, updated_at = now()
    where business_id = p_business_id and id = p_product_id;
  exception when unique_violation then
    raise exception using errcode = '23505', message = 'El código ya existe en este negocio. Elige otro código.';
  end;

  insert into public.inventory_movements (
    business_id, product_id, type, quantity, user_id, stock_before, price_usd,
    price_usd_before, code_before, code_after, description_before, description_after
  ) values (
    p_business_id, p_product_id, 'edit', 0, auth.uid(), v_old.stock, v_price,
    nullif(v_old.price_usd, v_price), nullif(v_old.code, v_code), v_code,
    nullif(v_old.description, v_description), v_description
  );

  return jsonb_build_object(
    'id', p_product_id, 'business_id', p_business_id,
    'stock_before', v_old.stock, 'stock_after', v_old.stock,
    'price_usd_before', v_old.price_usd, 'price_usd_after', v_price
  );
end;
$$;


ALTER FUNCTION "inventory"."edit_product"("p_business_id" "uuid", "p_product_id" "uuid", "p_code" character varying, "p_description" character varying, "p_price_usd" numeric, "p_stock" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "inventory"."entry_receipt_lines"("p_business_id" "uuid", "p_entry_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select jsonb_agg(jsonb_build_object(
    'movement_id', m.id, 'product_id', m.product_id, 'quantity', m.quantity,
    'code', l.code, 'description', l.description, 'price_usd', m.price_usd
  ) order by l.line_number)
  from inventory.entry_lines l
  join public.inventory_movements m on m.business_id = l.business_id and m.id = l.movement_id
  where l.business_id = p_business_id and l.entry_id = p_entry_id;
$$;


ALTER FUNCTION "inventory"."entry_receipt_lines"("p_business_id" "uuid", "p_entry_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "inventory"."get_entry"("p_business_id" "uuid", "p_movement_id" "uuid") RETURNS TABLE("entry_id" "uuid", "business_id" "uuid", "created_at" timestamp with time zone, "author_name" "text", "lines" "jsonb")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  perform private.require_business_read_access(p_business_id);

  return query
    select e.id, e.business_id, e.created_at, u.fullname::text,
      inventory.entry_receipt_lines(e.business_id, e.id)
    from inventory.entry_lines l
    join inventory.entries e on e.business_id = l.business_id and e.id = l.entry_id
    join public.users u on u.id = e.user_id
    where l.business_id = p_business_id and l.movement_id = p_movement_id;
  if found then
    return;
  end if;

  return query
    select null::uuid, m.business_id, coalesce(m.created_at, (m.date + m.time) at time zone 'America/Caracas'),
      u.fullname::text, jsonb_build_array(jsonb_build_object(
        'movement_id', m.id, 'product_id', m.product_id, 'quantity', m.quantity,
        'code', p.code, 'description', p.description, 'price_usd', m.price_usd
      ))
    from public.inventory_movements m
    join public.products p on p.business_id = m.business_id and p.id = m.product_id
    join public.users u on u.id = m.user_id
    where m.business_id = p_business_id and m.id = p_movement_id and m.type = 'entry';
end;
$$;


ALTER FUNCTION "inventory"."get_entry"("p_business_id" "uuid", "p_movement_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "inventory"."get_product_history"("p_business_id" "uuid", "p_product_id" "uuid", "p_start_date" "date" DEFAULT NULL::"date", "p_end_date" "date" DEFAULT NULL::"date", "p_show_all" boolean DEFAULT false) RETURNS TABLE("id" "uuid", "business_id" "uuid", "product_id" "uuid", "user_id" "uuid", "type" "public"."movement_types", "quantity" integer, "date" "date", "time" time without time zone, "created_at" timestamp with time zone, "sale_id" "uuid", "return_id" "uuid", "stock_before" integer, "price_usd" numeric, "price_usd_before" numeric, "description_before" "text", "adjustment_reason" "text", "user_fullname" "text", "is_replacement_exit" boolean, "cashea_order_id" "uuid", "cashea_order_number" "text", "cashea_order_status" "public"."cashea_order_status", "cashea_order_void_reason" "public"."cashea_void_reason", "code_before" "text", "code_after" "text", "description_after" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  with date_bounds as (
    select
      case
        when p_show_all then null
        else coalesce(p_start_date, (now() at time zone 'America/Caracas')::date - 29)
      end as start_date,
      case
        when p_show_all then null
        else coalesce(p_end_date, (now() at time zone 'America/Caracas')::date)
      end as end_date
  )
  select
    movement.id,
    movement.business_id,
    movement.product_id,
    movement.user_id,
    movement.type,
    movement.quantity,
    movement.date,
    movement.time,
    movement.created_at,
    movement.sale_id,
    movement.return_id,
    movement.stock_before,
    movement.price_usd,
    movement.price_usd_before,
    movement.description_before,
    movement.adjustment_reason,
    movement_user.fullname,
    (
      movement.type = 'exit'
      and movement.sale_id is not null
      and exists (
        select 1
        from public.returns replacement_return
        where replacement_return.business_id = movement.business_id
          and replacement_return.replacement_sale_id = movement.sale_id
      )
    ) as is_replacement_exit,
    cashea_order.id as cashea_order_id,
    cashea_order.order_number as cashea_order_number,
    cashea_order.status as cashea_order_status,
    cashea_order.void_reason as cashea_order_void_reason,
    movement.code_before,
    movement.code_after,
    movement.description_after
  from public.inventory_movements movement
  join public.users movement_user on movement_user.id = movement.user_id
  left join public.returns linked_return
    on linked_return.business_id = movement.business_id
    and linked_return.id = movement.return_id
  left join lateral (
    select
      co.id,
      co.order_number,
      co.status,
      co.void_reason
    from cashea.commercial_orders co
    where co.business_id = movement.business_id
      and (
        (movement.sale_id is not null and co.sale_id = movement.sale_id)
        or (
          movement.return_id is not null
          and (
            (linked_return.origin_cashea_order_id is not null and co.id = linked_return.origin_cashea_order_id)
            or (
              linked_return.origin_cashea_order_id is null
              and linked_return.origin_sale_id is not null
              and co.sale_id = linked_return.origin_sale_id
            )
          )
        )
      )
    order by (co.status <> 'voided') desc, co.created_at desc, co.id desc
    limit 1
  ) cashea_order on true
  cross join date_bounds
  where movement.business_id = p_business_id
    and movement.product_id = p_product_id
    and (date_bounds.start_date is null or movement.date >= date_bounds.start_date)
    and (date_bounds.end_date is null or movement.date <= date_bounds.end_date)
  order by
    movement.created_at desc nulls last,
    case
      when movement.type = 'exit' then 0
      when movement.type = 'return' then 1
      else 2
    end asc,
    movement.id desc;
$$;


ALTER FUNCTION "inventory"."get_product_history"("p_business_id" "uuid", "p_product_id" "uuid", "p_start_date" "date", "p_end_date" "date", "p_show_all" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "inventory"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text" DEFAULT NULL::"text", "p_limit" integer DEFAULT 5, "p_anchor_date" "date" DEFAULT NULL::"date") RETURNS TABLE("alert_type" "text", "alert_rank" integer, "product_id" "uuid", "business_id" "uuid", "code" "text", "description" "text", "stock" integer, "price_usd" numeric, "active" boolean, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "stagnant_since" "date", "stagnant_days" integer)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
begin
  if p_alert_type not in ('low_stock', 'stagnant') then
    raise exception 'Estado de inventario inválido';
  end if;
  if p_limit < 1 then
    raise exception 'El límite debe ser mayor que cero';
  end if;
  if not private.has_business_access(p_business_id) then
    raise exception 'Negocio inexistente, inactivo o no autorizado';
  end if;

  if p_alert_type is null or p_alert_type = 'low_stock' then
    return query
    select 'low_stock'::text, (row_number() over w)::integer, p.id, p.business_id, p.code::text,
      p.description::text, p.stock, p.price_usd, p.active, p.created_at, p.updated_at, null::date, null::integer
    from public.products p
    where p.business_id = p_business_id and inventory.is_low_stock(p.active, p.stock)
    window w as (order by p.stock, p.code, p.id)
    order by p.stock, p.code, p.id limit p_limit;
  end if;

  if p_alert_type is null or p_alert_type = 'stagnant' then
    return query
    select 'stagnant'::text, (row_number() over w)::integer, s.id, s.business_id, s.code,
      s.description, s.stock, s.price_usd, s.active, s.created_at, s.updated_at, s.stagnant_since, s.stagnant_days
    from inventory.get_product_stock_status(p_business_id, null, p_anchor_date) s
    where s.is_stagnant
    window w as (order by s.stagnant_since, s.code, s.id)
    order by s.stagnant_since, s.code, s.id limit p_limit;
  end if;
end;
$$;


ALTER FUNCTION "inventory"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text", "p_limit" integer, "p_anchor_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "inventory"."get_product_stock_status"("p_business_id" "uuid", "p_product_id" "uuid", "p_anchor_date" "date") RETURNS TABLE("id" "uuid", "business_id" "uuid", "code" "text", "description" "text", "stock" integer, "price_usd" numeric, "active" boolean, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "stagnant_since" "date", "stagnant_days" integer, "has_commercial_exit" boolean, "is_low_stock" boolean, "is_stagnant" boolean)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
declare
  today date := coalesce(p_anchor_date, (now() at time zone 'America/Caracas')::date);
begin
  if not private.has_business_access(p_business_id) then
    raise exception 'Negocio inexistente, inactivo o no autorizado';
  end if;

  return query
  select p.id, p.business_id, p.code::text, p.description::text, p.stock, p.price_usd,
    p.active, p.created_at, p.updated_at, origin.since, elapsed.days,
    last_exit.date is not null, inventory.is_low_stock(p.active, p.stock),
    p.stock > 0 and coalesce(elapsed.days >= 30, false)
  from public.products p
  left join lateral (
    select m.date from public.inventory_movements m
    where m.business_id = p.business_id and m.product_id = p.id and m.type = 'exit'
    order by m.date desc limit 1
  ) last_exit on true
  left join lateral (
    select m.date from public.inventory_movements m
    where last_exit.date is null and m.business_id = p.business_id and m.product_id = p.id
      and m.type in ('entry', 'return', 'edit') and coalesce(m.stock_before, 0) + m.quantity > 0
    order by m.date limit 1
  ) first_stock on true
  cross join lateral (select coalesce(last_exit.date, first_stock.date) as since) origin
  -- Ni la jornada de origen ni la jornada en curso cuentan como días completos.
  left join lateral (select greatest(today - origin.since - 1, 0) as days where origin.since is not null) elapsed on true
  where p.business_id = p_business_id and (p_product_id is null or p.id = p_product_id);
end;
$$;


ALTER FUNCTION "inventory"."get_product_stock_status"("p_business_id" "uuid", "p_product_id" "uuid", "p_anchor_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "inventory"."is_low_stock"("p_active" boolean, "p_stock" integer) RETURNS boolean
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  select p_active and p_stock <= 3
$$;


ALTER FUNCTION "inventory"."is_low_stock"("p_active" boolean, "p_stock" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "inventory"."log_product_entry"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_quantity integer;
begin
  if pg_trigger_depth() > 1 or current_setting('app.suppress_log_entry', true) = 'true' then
    return new;
  end if;

  perform private.require_business_permission(new.business_id, 'operations.use');
  v_quantity := new.stock - case when tg_op = 'INSERT' then 0 else old.stock end;
  if v_quantity > 0 then
    insert into public.inventory_movements (business_id, product_id, type, quantity, user_id)
    values (new.business_id, new.id, 'entry', v_quantity, auth.uid());
  end if;
  return new;
end;
$$;


ALTER FUNCTION "inventory"."log_product_entry"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "inventory"."set_product_active"("p_business_id" "uuid", "p_product_id" "uuid", "p_active" boolean) RETURNS "void"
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


ALTER FUNCTION "inventory"."set_product_active"("p_business_id" "uuid", "p_product_id" "uuid", "p_active" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "inventory"."stock_movement_time"("p_business_id" "uuid", "p_product_id" "uuid", "p_requested_at" timestamp with time zone) RETURNS timestamp with time zone
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  select coalesce((
    select greatest(clock_timestamp(), m.created_at + interval '1 microsecond')
    from public.inventory_movements m
    where m.business_id = p_business_id and m.product_id = p_product_id
      and m.created_at >= p_requested_at
      and (m.type = 'exit' or m.adjustment_reason is not null)
    order by m.created_at desc
    limit 1
  ), p_requested_at);
$$;


ALTER FUNCTION "inventory"."stock_movement_time"("p_business_id" "uuid", "p_product_id" "uuid", "p_requested_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "inventory"."sync_stock_on_entry_movement"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_product public.products%rowtype;
begin
  if new.type <> 'entry' then
    return new;
  end if;

  select * into v_product from public.products
  where business_id = new.business_id and id = new.product_id
  for update;

  if not found then
    raise exception 'Producto inexistente o perteneciente a otro negocio';
  end if;

  new.price_usd := coalesce(new.price_usd, v_product.price_usd);
  if pg_trigger_depth() > 1 then
    new.stock_before := v_product.stock - new.quantity;
  else
    if not v_product.active then
      raise exception 'No se puede agregar existencia a un producto inactivo';
    end if;
    new.stock_before := v_product.stock;
    update public.products set stock = stock + new.quantity, updated_at = now()
    where business_id = new.business_id and id = new.product_id;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "inventory"."sync_stock_on_entry_movement"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."accessible_business_ids"() RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce((select business_ids from identity.my_access()), '{}'::uuid[])
$$;


ALTER FUNCTION "private"."accessible_business_ids"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."adjust_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_order_number" "text", "p_invoice_number" "text", "p_total_usd" numeric, "p_paid_today_usd" numeric, "p_financed_usd" numeric, "p_note" "text", "p_coupon_usd" numeric DEFAULT NULL::numeric, "p_initial_coupon_usd" numeric DEFAULT NULL::numeric) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_coupon_usd numeric;
  v_initial_coupon_usd numeric;
BEGIN
  PERFORM private.require_business_permission(
    p_business_id,
    'cashea.manage',
    'Solo un administrador puede ajustar una Orden Cashea'
  );

  SELECT o.coupon_usd, o.initial_coupon_usd
  INTO v_coupon_usd, v_initial_coupon_usd
  FROM public.cashea_orders o
  WHERE o.business_id = p_business_id
    AND o.id = p_order_id;

  PERFORM cashea.adjust_order(
    p_business_id,
    gen_random_uuid(),
    p_order_id,
    jsonb_build_object(
      'order_number', p_order_number,
      'invoice_number', p_invoice_number,
      'total_usd', p_total_usd,
      'paid_today_usd', p_paid_today_usd,
      'financed_usd', p_financed_usd,
      'coupon_usd', COALESCE(p_coupon_usd, v_coupon_usd, 0),
      'initial_coupon_usd', COALESCE(p_initial_coupon_usd, v_initial_coupon_usd, 0)
    ),
    p_note
  );
END;
$$;


ALTER FUNCTION "private"."adjust_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_order_number" "text", "p_invoice_number" "text", "p_total_usd" numeric, "p_paid_today_usd" numeric, "p_financed_usd" numeric, "p_note" "text", "p_coupon_usd" numeric, "p_initial_coupon_usd" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."allocate_ves_amounts"("p_amounts_usd" numeric[], "p_exchange_rate" numeric) RETURNS numeric[]
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v_rate numeric;
  v_item numeric;
  v_total_usd numeric := 0;
  v_total_ves_cents bigint;
  v_result numeric[];
begin
  v_rate := private.validate_exchange_rate(p_exchange_rate);

  if p_amounts_usd is null or cardinality(p_amounts_usd) = 0 then
    return '{}'::numeric[];
  end if;

  foreach v_item in array p_amounts_usd loop
    v_total_usd := v_total_usd + private.validate_money_amount(v_item, 'El importe en USD');
  end loop;

  v_total_ves_cents := (private.usd_to_ves(v_total_usd, v_rate) * 100)::bigint;

  with items as (
    select
      u.ord,
      u.amount_usd * v_rate * 100 as exact_cents,
      trunc(u.amount_usd * v_rate * 100)::bigint as base_cents,
      (u.amount_usd * v_rate * 100) - trunc(u.amount_usd * v_rate * 100) as rem
    from unnest(p_amounts_usd) with ordinality as u(amount_usd, ord)
  ),
  residual as (
    select v_total_ves_cents - coalesce(sum(base_cents), 0) as diff
    from items
  ),
  ranked as (
    select
      i.ord,
      i.base_cents,
      r.diff,
      row_number() over (
        order by
          case when r.diff >= 0 then -i.rem else i.rem end asc,
          i.ord asc
      ) as rank_pos
    from items i
    cross join residual r
  )
  select array_agg(
    round(
      (
        base_cents + case
          when diff > 0 and rank_pos <= diff then 1
          when diff < 0 and rank_pos <= -diff then -1
          else 0
        end
      )::numeric / 100,
      2
    )
    order by ord
  )
  into v_result
  from ranked;

  return v_result;
end;
$$;


ALTER FUNCTION "private"."allocate_ves_amounts"("p_amounts_usd" numeric[], "p_exchange_rate" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."archive_cash_close_version"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  insert into public.cash_close_previous_versions (business_id, date, closed_by, closed_at)
  values (old.business_id, old.date, old.closed_by, old.closed_at);
  return new;
end;
$$;


ALTER FUNCTION "private"."archive_cash_close_version"() OWNER TO "postgres";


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


ALTER FUNCTION "private"."attach_cashea_order"("p_business_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."business_today"() RETURNS "date"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select (now() at time zone 'America/Caracas')::date
$$;


ALTER FUNCTION "private"."business_today"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."can_write_business"("p_business_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select private.has_business_access(p_business_id)
$$;


ALTER FUNCTION "private"."can_write_business"("p_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."cashea_advance_discount"("financed_usd" numeric, "advance_fee_pct" numeric) RETURNS numeric
    LANGUAGE "sql" IMMUTABLE STRICT
    SET "search_path" TO ''
    AS $$
  select round(financed_usd * advance_fee_pct / 100, 2)
$$;


ALTER FUNCTION "private"."cashea_advance_discount"("financed_usd" numeric, "advance_fee_pct" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."cashea_deduction_breakdown"("p_total_usd" numeric, "p_financed_usd" numeric, "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_iva_pct" numeric, "p_islr_pct" numeric, "p_initial_coupon_usd" numeric DEFAULT 0) RETURNS TABLE("service_fee_usd" numeric, "iva_usd" numeric, "islr_usd" numeric, "advance_discount_usd" numeric, "expected_net_usd" numeric)
    LANGUAGE "sql" IMMUTABLE STRICT
    SET "search_path" TO ''
    AS $$
  SELECT *
  FROM cashea.deduction_breakdown(
    p_total_usd,
    p_financed_usd,
    p_service_fee_pct,
    p_advance_fee_pct,
    p_iva_pct,
    p_islr_pct,
    p_initial_coupon_usd
  )
$$;


ALTER FUNCTION "private"."cashea_deduction_breakdown"("p_total_usd" numeric, "p_financed_usd" numeric, "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_iva_pct" numeric, "p_islr_pct" numeric, "p_initial_coupon_usd" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."cashea_expected_net"("p_total_usd" numeric, "p_financed_usd" numeric, "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_iva_pct" numeric, "p_islr_pct" numeric, "p_initial_coupon_usd" numeric DEFAULT 0) RETURNS numeric
    LANGUAGE "sql" IMMUTABLE STRICT
    SET "search_path" TO ''
    AS $$
  SELECT cashea.expected_net(
    p_total_usd,
    p_financed_usd,
    p_service_fee_pct,
    p_advance_fee_pct,
    p_iva_pct,
    p_islr_pct,
    p_initial_coupon_usd
  )
$$;


ALTER FUNCTION "private"."cashea_expected_net"("p_total_usd" numeric, "p_financed_usd" numeric, "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_iva_pct" numeric, "p_islr_pct" numeric, "p_initial_coupon_usd" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."cashea_pending_rate_groups"("p_business_id" "uuid", "p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date", "p_order_ids" "uuid"[] DEFAULT NULL::"uuid"[]) RETURNS TABLE("orders_count" integer, "oldest_sale_date" "date", "total_usd" numeric, "paid_today_usd" numeric, "financed_usd" numeric, "initial_coupon_usd" numeric, "service_fee_usd" numeric, "iva_usd" numeric, "islr_usd" numeric, "advance_discount_usd" numeric, "expected_net_usd" numeric)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT
    g.orders_count,
    g.oldest_sale_date,
    g.total_usd,
    g.paid_today_usd,
    g.financed_usd,
    g.initial_coupon_usd,
    g.service_fee_usd,
    g.iva_usd,
    g.islr_usd,
    g.advance_discount_usd,
    g.expected_net_usd
  FROM cashea.pending_rate_groups(p_business_id, p_from, p_to, p_order_ids) g
$$;


ALTER FUNCTION "private"."cashea_pending_rate_groups"("p_business_id" "uuid", "p_from" "date", "p_to" "date", "p_order_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_historical_cashea_group"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if tg_op = 'UPDATE' then
    if old.sale_id is null and (
      new.status = 'voided' or
      (new.business_id, new.sale_id, new.sale_date, new.order_number, new.invoice_number,
       new.total_usd, new.paid_today_usd, new.financed_usd, new.exchange_rate,
       new.coupon_usd, new.initial_coupon_usd)
      is distinct from
      (old.business_id, old.sale_id, old.sale_date, old.order_number, old.invoice_number,
       old.total_usd, old.paid_today_usd, old.financed_usd, old.exchange_rate,
       old.coupon_usd, old.initial_coupon_usd)
    ) then
      raise exception 'La orden pertenece a un grupo histórico. Revisa el grupo completo antes de corregirla.';
    end if;
    if (old.sale_id, old.order_number, old.business_id, old.sale_date)
        is not distinct from (new.sale_id, new.order_number, new.business_id, new.sale_date) then
      return new;
    end if;
  end if;

  if new.sale_id is null then
    if new.status = 'voided' or not exists (
      select 1 from private.cashea_historical_groups g
      where g.business_id = new.business_id and g.sale_date = new.sale_date
        and new.order_number = any(g.order_numbers)
    ) then
      raise exception 'La orden sin venta individual requiere un grupo histórico registrado';
    end if;
  elsif exists (
    select 1 from private.cashea_historical_groups g
    where g.business_id = new.business_id and new.sale_id = any(g.ticket_ids)
  ) then
    raise exception 'Esta venta ya contiene iniciales de un grupo histórico Cashea';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."check_historical_cashea_group"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."create_cashea_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_sale_id uuid;
begin
  v_sale_id := private.create_sale(p_business_id, p_items, p_exchange_rate);
  perform private.insert_cashea_order(p_business_id, v_sale_id, p_cashea);

  return v_sale_id;
end;
$$;


ALTER FUNCTION "private"."create_cashea_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."create_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_sale_id uuid;
  v_date date := (now() at time zone 'America/Caracas')::date;
  v_time time := (now() at time zone 'America/Caracas')::time;
  v_item jsonb;
begin
  perform private.require_business_write_access(p_business_id);

  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'La Venta debe contener una lista de Renglones';
  end if;

  if jsonb_array_length(p_items) = 0 then
    raise exception 'La Venta debe contener al menos un Renglón';
  end if;

  if p_exchange_rate is null or p_exchange_rate <= 0 then
    raise exception 'La tasa de cambio es requerida y debe ser mayor a 0';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as items(item)
    where jsonb_typeof(item->'product_id') is distinct from 'string'
      or jsonb_typeof(item->'quantity') is distinct from 'number'
      or jsonb_typeof(item->'price_usd') is distinct from 'number'
      or jsonb_typeof(item->'price_ves') is distinct from 'number'
  ) then
    raise exception 'Cada Renglón debe incluir Producto, cantidad e importes válidos';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as items(item)
    where (item->>'quantity')::numeric <= 0
      or (item->>'quantity')::numeric <> trunc((item->>'quantity')::numeric)
      or (item->>'price_usd')::numeric < 0
      or (item->>'price_ves')::numeric < 0
  ) then
    raise exception 'Cada Renglón debe tener cantidad positiva e importes no negativos';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as items(item)
    left join public.products product
      on product.business_id = p_business_id
      and product.id = (item->>'product_id')::uuid
    where product.id is null
  ) then
    raise exception 'Producto inexistente o perteneciente a otro negocio';
  end if;

  insert into public.sales (
    business_id,
    user_id,
    date,
    time
  )
  values (
    p_business_id,
    v_actor,
    v_date,
    v_time
  )
  returning id into v_sale_id;

  for v_item in
    select item
    from jsonb_array_elements(p_items) as items(item)
    order by item->>'product_id'
  loop
    insert into public.transactions (
      business_id,
      sale_id,
      product_id,
      quantity,
      price_usd,
      price_ves,
      exchange_rate,
      user_id,
      date,
      time
    )
    values (
      p_business_id,
      v_sale_id,
      (v_item->>'product_id')::uuid,
      (v_item->>'quantity')::integer,
      (v_item->>'price_usd')::numeric,
      (v_item->>'price_ves')::numeric,
      p_exchange_rate,
      v_actor,
      v_date,
      v_time
    );
  end loop;

  return v_sale_id;
end;
$$;


ALTER FUNCTION "private"."create_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric) OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."exchange_rates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "rate" numeric(12,4) NOT NULL,
    "source" "public"."exchange_modes" NOT NULL,
    "updated_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "business_id" "uuid" NOT NULL,
    CONSTRAINT "exchange_rates_rate_check" CHECK (("rate" > (0)::numeric))
);


ALTER TABLE "public"."exchange_rates" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."current_exchange_rate"("p_business_id" "uuid") RETURNS SETOF "public"."exchange_rates"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select er.*
  from public.exchange_rates er
  where er.business_id = p_business_id
  order by er.updated_at desc, er.id desc
  limit 1
$$;


ALTER FUNCTION "private"."current_exchange_rate"("p_business_id" "uuid") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cash_closes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "date" "date" DEFAULT (("now"() AT TIME ZONE 'America/Caracas'::"text"))::"date" NOT NULL,
    "total_transactions" integer DEFAULT 0 NOT NULL,
    "total_units_sold" integer DEFAULT 0 NOT NULL,
    "total_usd" numeric(12,2) DEFAULT 0 NOT NULL,
    "total_ves" numeric(12,2) DEFAULT 0 NOT NULL,
    "exchange_rate" numeric(12,4) NOT NULL,
    "closed_by" "uuid" NOT NULL,
    "closed_at" timestamp with time zone DEFAULT "now"(),
    "total_returns" integer DEFAULT 0 NOT NULL,
    "total_returns_usd" numeric(12,2) DEFAULT 0 NOT NULL,
    "total_returns_ves" numeric(12,2) DEFAULT 0 NOT NULL,
    "business_id" "uuid" NOT NULL,
    "total_billed_operations" integer,
    "cashea_receivable_usd" numeric(12,2),
    "cashea_receivable_ves" numeric(12,2),
    "cashea_voided_return_usd" numeric(12,2),
    "cashea_voided_return_ves" numeric(12,2),
    CONSTRAINT "cash_closes_cashea_receivable_usd_check" CHECK ((("cashea_receivable_usd" IS NULL) OR ("cashea_receivable_usd" >= (0)::numeric))),
    CONSTRAINT "cash_closes_cashea_receivable_ves_check" CHECK ((("cashea_receivable_ves" IS NULL) OR ("cashea_receivable_ves" >= (0)::numeric))),
    CONSTRAINT "cash_closes_cashea_voided_return_usd_check" CHECK ((("cashea_voided_return_usd" IS NULL) OR ("cashea_voided_return_usd" >= (0)::numeric))),
    CONSTRAINT "cash_closes_cashea_voided_return_ves_check" CHECK ((("cashea_voided_return_ves" IS NULL) OR ("cashea_voided_return_ves" >= (0)::numeric))),
    CONSTRAINT "cash_closes_total_billed_operations_check" CHECK ((("total_billed_operations" IS NULL) OR ("total_billed_operations" >= 0)))
);


ALTER TABLE "public"."cash_closes" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."generate_daily_cash_close"("p_business_id" "uuid") RETURNS "public"."cash_closes"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_target_date date := (now() at time zone 'America/Caracas')::date;
  v_summary record;
  v_exchange_rate numeric(12,4);
  v_result public.cash_closes;
begin
  perform private.require_business_write_access(p_business_id);

  select *
  into v_summary
  from private.get_cash_close_summary(p_business_id, v_target_date);

  select er.rate
  into v_exchange_rate
  from private.current_exchange_rate(p_business_id) er;

  if v_exchange_rate is null or v_exchange_rate <= 0 then
    raise exception 'El negocio no tiene una tasa de cambio vigente';
  end if;

  insert into public.cash_closes (
    business_id,
    date,
    total_transactions,
    total_billed_operations,
    total_units_sold,
    total_usd,
    total_ves,
    exchange_rate,
    closed_by,
    closed_at,
    total_returns,
    total_returns_usd,
    total_returns_ves,
    cashea_receivable_usd,
    cashea_receivable_ves,
    cashea_voided_return_usd,
    cashea_voided_return_ves
  )
  values (
    p_business_id,
    v_target_date,
    v_summary.total_transactions,
    v_summary.billed_operations,
    v_summary.total_units_sold,
    v_summary.net_usd,
    v_summary.net_ves,
    v_exchange_rate,
    v_actor,
    now(),
    v_summary.total_returns,
    v_summary.total_returns_usd,
    v_summary.total_returns_ves,
    v_summary.cashea_receivable_usd,
    v_summary.cashea_receivable_ves,
    v_summary.cashea_voided_return_usd,
    v_summary.cashea_voided_return_ves
  )
  on conflict (business_id, date) do update
  set
    total_transactions = excluded.total_transactions,
    total_billed_operations = excluded.total_billed_operations,
    total_units_sold = excluded.total_units_sold,
    total_usd = excluded.total_usd,
    total_ves = excluded.total_ves,
    exchange_rate = excluded.exchange_rate,
    closed_by = excluded.closed_by,
    closed_at = excluded.closed_at,
    total_returns = excluded.total_returns,
    total_returns_usd = excluded.total_returns_usd,
    total_returns_ves = excluded.total_returns_ves,
    cashea_receivable_usd = excluded.cashea_receivable_usd,
    cashea_receivable_ves = excluded.cashea_receivable_ves,
    cashea_voided_return_usd = excluded.cashea_voided_return_usd,
    cashea_voided_return_ves = excluded.cashea_voided_return_ves
  returning *
  into v_result;

  return v_result;
end;
$$;


ALTER FUNCTION "private"."generate_daily_cash_close"("p_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."get_cash_close_summary"("p_business_id" "uuid", "p_date" "date") RETURNS TABLE("billed_operations" integer, "total_transactions" integer, "total_units_sold" integer, "total_usd" numeric, "total_ves" numeric, "total_returns" integer, "total_returns_usd" numeric, "total_returns_ves" numeric, "net_usd" numeric, "net_ves" numeric, "cashea_receivable_usd" numeric, "cashea_receivable_ves" numeric, "cashea_voided_return_usd" numeric, "cashea_voided_return_ves" numeric)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select
    summary.billed_operations,
    summary.total_transactions,
    summary.total_units_sold,
    summary.total_usd,
    summary.total_ves,
    summary.total_returns,
    summary.total_returns_usd,
    summary.total_returns_ves,
    summary.net_usd,
    summary.net_ves,
    summary.cashea_receivable_usd,
    summary.cashea_receivable_ves,
    summary.cashea_voided_return_usd,
    summary.cashea_voided_return_ves
  from private.get_sales_period_summary(p_business_id, p_date, p_date) summary
$$;


ALTER FUNCTION "private"."get_cash_close_summary"("p_business_id" "uuid", "p_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."get_cashea_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") RETURNS TABLE("sale_date" "date", "orders_count" integer, "collected_count" integer)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT * FROM cashea.get_collection_status(p_business_id, p_from, p_to)
$$;


ALTER FUNCTION "private"."get_cashea_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."get_cashea_rates"("p_business_id" "uuid") RETURNS TABLE("service_fee_pct" numeric, "advance_fee_pct" numeric, "iva_pct" numeric, "islr_pct" numeric)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select
    coalesce(a.cashea_service_fee_pct, 4.00)::numeric(5,2),
    coalesce(a.cashea_advance_fee_pct, 4.00)::numeric(5,2),
    coalesce(a.cashea_iva_pct, 16.00)::numeric(5,2),
    coalesce(a.cashea_islr_pct, 2.00)::numeric(5,2)
  from (select p_business_id as business_id) target
  left join public.app_settings a
    on a.business_id = target.business_id
$$;


ALTER FUNCTION "private"."get_cashea_rates"("p_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."get_cashea_receivable_summary"("p_business_id" "uuid", "p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date") RETURNS TABLE("financed_usd" numeric, "expected_net_usd" numeric, "orders_count" integer, "oldest_sale_date" "date", "initial_coupon_usd" numeric, "total_usd" numeric, "paid_today_usd" numeric, "service_fee_usd" numeric, "iva_usd" numeric, "islr_usd" numeric, "advance_discount_usd" numeric)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT
    s.financed_usd,
    s.expected_net_usd,
    s.orders_count,
    s.oldest_sale_date,
    s.initial_coupon_usd,
    s.total_usd,
    s.paid_today_usd,
    s.service_fee_usd,
    s.iva_usd,
    s.islr_usd,
    s.advance_discount_usd
  FROM cashea.get_receivable_summary(p_business_id, p_from, p_to) s
$$;


ALTER FUNCTION "private"."get_cashea_receivable_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."get_current_exchange_rate"("p_business_id" "uuid") RETURNS TABLE("id" "uuid", "business_id" "uuid", "rate" numeric, "source" "public"."exchange_modes", "updated_by" "uuid", "updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  perform private.require_business_permission(p_business_id, 'operations.use');

  return query
  select
    er.id,
    er.business_id,
    er.rate,
    er.source,
    er.updated_by,
    er.updated_at
  from private.current_exchange_rate(p_business_id) er;
end;
$$;


ALTER FUNCTION "private"."get_current_exchange_rate"("p_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."get_dashboard_daily_metrics"("p_business_id" "uuid") RETURNS TABLE("dashboard_date" "date", "total_billed_usd" numeric, "total_produced_usd" numeric, "returns_credit_usd" numeric, "billed_operations" integer, "units_sold" integer, "stock_units" integer, "products_in_stock" integer, "low_stock_products" integer, "exchange_rate" numeric, "exchange_rate_source" "public"."exchange_modes", "exchange_rate_updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_dashboard_date date := (now() at time zone 'America/Caracas')::date;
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

  return query
  with cash_close_summary as (
    select *
    from private.get_cash_close_summary(p_business_id, v_dashboard_date)
  ),
  stock_summary as (
    select
      coalesce(sum(product.stock), 0)::integer as stock_units,
      count(*) filter (where product.stock > 0)::integer as products_in_stock,
      count(*) filter (where inventory.is_low_stock(product.active, product.stock))::integer as low_stock_products
    from public.products product
    where product.business_id = p_business_id
  ),
  current_rate as (
    select
      rate.rate as exchange_rate,
      rate.source as exchange_rate_source,
      rate.updated_at as exchange_rate_updated_at
    from private.current_exchange_rate(p_business_id) rate
  )
  select
    v_dashboard_date,
    cash_close_summary.total_usd,
    cash_close_summary.net_usd,
    cash_close_summary.total_returns_usd,
    cash_close_summary.billed_operations,
    cash_close_summary.total_units_sold,
    stock_summary.stock_units,
    stock_summary.products_in_stock,
    stock_summary.low_stock_products,
    current_rate.exchange_rate,
    current_rate.exchange_rate_source,
    current_rate.exchange_rate_updated_at
  from cash_close_summary
  cross join stock_summary
  left join current_rate on true;
end;
$$;


ALTER FUNCTION "private"."get_dashboard_daily_metrics"("p_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."get_dashboard_sales_period"("p_business_id" "uuid", "p_period" "text", "p_anchor_date" "date" DEFAULT NULL::"date", "p_start_date" "date" DEFAULT NULL::"date", "p_end_date" "date" DEFAULT NULL::"date") RETURNS TABLE("period" "text", "current_start" "date", "current_end" "date", "comparison_start" "date", "comparison_end" "date", "current_total_usd" numeric, "previous_total_usd" numeric, "current_operations" integer, "previous_operations" integer, "average_ticket_usd" numeric, "previous_average_ticket_usd" numeric, "bucket_index" integer, "bucket_label" "text", "bucket_start" "date", "bucket_end" "date", "is_available" boolean, "bucket_total_usd" numeric, "comparison_bucket_start" "date", "comparison_bucket_end" "date", "comparison_bucket_total_usd" numeric)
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
  scoped_operations as (
    select
      op.date,
      coalesce(op.total_usd, 0)::numeric as total_usd
    from sales.billed_operations op
    where op.business_id = p_business_id
      and op.date between least(v_comparison_start, v_current_start) and v_current_end
  ),
  daily_totals as (
    select
      date,
      sum(total_usd)::numeric as total_usd
    from scoped_operations
    group by date
  ),
  period_summary as (
    select
      coalesce(sum(total_usd) filter (where date between v_current_start and v_current_end), 0)::numeric
        as current_total_usd,
      coalesce(sum(total_usd) filter (where date between v_comparison_start and v_comparison_end), 0)::numeric
        as previous_total_usd,
      count(*) filter (where date between v_current_start and v_current_end)::integer
        as current_operations,
      count(*) filter (where date between v_comparison_start and v_comparison_end)::integer
        as previous_operations
    from scoped_operations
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


ALTER FUNCTION "private"."get_dashboard_sales_period"("p_business_id" "uuid", "p_period" "text", "p_anchor_date" "date", "p_start_date" "date", "p_end_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."get_dashboard_top_products"("p_business_id" "uuid", "p_period" "text", "p_rank_by" "text", "p_anchor_date" "date" DEFAULT NULL::"date", "p_start_date" "date" DEFAULT NULL::"date", "p_end_date" "date" DEFAULT NULL::"date") RETURNS TABLE("rank" integer, "product_id" "uuid", "code" "text", "description" "text", "units" bigint, "gross_usd" numeric, "participation_percentage" numeric)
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


ALTER FUNCTION "private"."get_dashboard_top_products"("p_business_id" "uuid", "p_period" "text", "p_rank_by" "text", "p_anchor_date" "date", "p_start_date" "date", "p_end_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."get_product_stagnation"("p_business_id" "uuid", "p_product_id" "uuid" DEFAULT NULL::"uuid", "p_anchor_date" "date" DEFAULT NULL::"date") RETURNS TABLE("product_id" "uuid", "stagnant_since" "date", "stagnant_days" integer)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select s.id, s.stagnant_since, s.stagnant_days
  from inventory.get_product_stock_status(p_business_id, p_product_id, p_anchor_date) s
  where s.stagnant_since is not null
$$;


ALTER FUNCTION "private"."get_product_stagnation"("p_business_id" "uuid", "p_product_id" "uuid", "p_anchor_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text" DEFAULT NULL::"text", "p_limit" integer DEFAULT 5, "p_anchor_date" "date" DEFAULT NULL::"date") RETURNS TABLE("alert_type" "text", "alert_rank" integer, "product_id" "uuid", "business_id" "uuid", "code" "text", "description" "text", "stock" integer, "price_usd" numeric, "active" boolean, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "stagnant_since" "date", "stagnant_days" integer)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select * from inventory.get_product_stock_alerts(p_business_id, p_alert_type, p_limit, p_anchor_date)
$$;


ALTER FUNCTION "private"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text", "p_limit" integer, "p_anchor_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."get_sales_period_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") RETURNS TABLE("sales_count" integer, "billed_operations" integer, "total_transactions" integer, "total_units_sold" integer, "total_usd" numeric, "total_ves" numeric, "total_returns" integer, "total_returns_usd" numeric, "total_returns_ves" numeric, "net_usd" numeric, "net_ves" numeric, "cashea_receivable_usd" numeric, "cashea_receivable_ves" numeric, "cashea_voided_return_usd" numeric, "cashea_voided_return_ves" numeric)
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
      cashea_order.preserves_sale_billed_total,
      -- Solo las órdenes creadas con la venta sin ajuste de total conservan el total heredado hasta #162.
      -- Asociar o ajustar el total de la orden conserva el Total facturado de la Venta sin rectificarla.
      case
        when cashea_order.sale_id is not null and not cashea_order.preserves_sale_billed_total
          then cashea_order.paid_today_usd
        else 0
      end as legacy_paid_today_usd,
      case
        when cashea_order.sale_id is not null and not cashea_order.preserves_sale_billed_total
          then sale_ves.paid_today_ves
        else 0
      end as legacy_paid_today_ves,
      cashea_order.receivable_usd,
      sale_ves.receivable_ves,
      void_ves.receivable_ves as voided_return_ves,
      (v_from is null or cashea_order.sale_date >= v_from)
        and (v_to is null or cashea_order.sale_date <= v_to) as is_receivable,
      cashea_order.status = 'voided'
        and cashea_order.void_reason = 'customer_return'
        and (v_from is null or (cashea_order.voided_at at time zone 'America/Caracas')::date >= v_from)
        and (v_to is null or (cashea_order.voided_at at time zone 'America/Caracas')::date <= v_to)
        as is_voided_return
    from cashea.commercial_orders cashea_order
    left join sales.billed_operations sale_op
      on sale_op.business_id = cashea_order.business_id
     and sale_op.sale_id = cashea_order.sale_id
    cross join lateral cashea.order_ves_breakdown(
      cashea_order.total_usd,
      cashea_order.paid_today_usd,
      cashea_order.receivable_usd,
      cashea_order.exchange_rate,
      sale_op.total_usd
    ) sale_ves
    cross join lateral cashea.order_ves_breakdown(
      cashea_order.total_usd,
      cashea_order.paid_today_usd,
      cashea_order.receivable_usd,
      coalesce(cashea_order.void_exchange_rate, cashea_order.exchange_rate),
      sale_op.total_usd
    ) void_ves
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
        )
      )
  ),
  legacy_cashea_sales as (
    select distinct line.sale_id
    from cashea_order_line line
    where line.is_receivable
      and line.sale_id is not null
      and not line.preserves_sale_billed_total
  ),
  operation_summary as (
    select
      count(*) filter (where op.counts_as_sale)::integer as sales_count,
      count(*)::integer as billed_operations,
      coalesce(sum(op.line_count), 0)::integer as total_transactions,
      coalesce(sum(op.units), 0)::integer as total_units_sold,
      coalesce(sum(op.total_usd) filter (where lcs.sale_id is null), 0)::numeric as billed_total_usd,
      coalesce(sum(op.total_ves) filter (where lcs.sale_id is null), 0)::numeric as billed_total_ves
    from sales.billed_operations op
    left join legacy_cashea_sales lcs on lcs.sale_id = op.sale_id
    where op.business_id = p_business_id
      and (v_from is null or op.date >= v_from)
      and (v_to is null or op.date <= v_to)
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
      coalesce(sum(line.legacy_paid_today_usd) filter (where line.is_receivable), 0)::numeric as legacy_paid_today_usd,
      coalesce(sum(line.legacy_paid_today_ves) filter (where line.is_receivable), 0)::numeric as legacy_paid_today_ves,
      coalesce(sum(line.receivable_usd) filter (where line.is_receivable and not line.preserves_sale_billed_total), 0)::numeric
        as legacy_receivable_usd,
      coalesce(sum(line.receivable_ves) filter (where line.is_receivable and not line.preserves_sale_billed_total), 0)::numeric
        as legacy_receivable_ves,
      coalesce(sum(line.receivable_usd) filter (where line.is_receivable and line.preserves_sale_billed_total), 0)::numeric
        as sale_billed_receivable_usd,
      coalesce(sum(line.receivable_ves) filter (where line.is_receivable and line.preserves_sale_billed_total), 0)::numeric
        as sale_billed_receivable_ves,
      coalesce(sum(line.receivable_usd) filter (where line.is_receivable), 0)::numeric as cashea_receivable_usd,
      coalesce(sum(line.receivable_ves) filter (where line.is_receivable), 0)::numeric as cashea_receivable_ves,
      coalesce(sum(line.receivable_usd) filter (where line.is_voided_return), 0)::numeric as cashea_voided_return_usd,
      coalesce(sum(line.voided_return_ves) filter (where line.is_voided_return), 0)::numeric as cashea_voided_return_ves
    from cashea_order_line line
  )
  select
    operation_summary.sales_count,
    operation_summary.billed_operations,
    operation_summary.total_transactions,
    operation_summary.total_units_sold,
    operation_summary.billed_total_usd
      + cashea_summary.legacy_paid_today_usd
      + cashea_summary.legacy_receivable_usd as total_usd,
    operation_summary.billed_total_ves
      + cashea_summary.legacy_paid_today_ves
      + cashea_summary.legacy_receivable_ves as total_ves,
    return_summary.total_returns,
    return_summary.total_returns_usd,
    return_summary.total_returns_ves,
    operation_summary.billed_total_usd
      + cashea_summary.legacy_paid_today_usd
      - cashea_summary.sale_billed_receivable_usd
      - return_summary.total_returns_usd
      + cashea_summary.cashea_voided_return_usd as net_usd,
    operation_summary.billed_total_ves
      + cashea_summary.legacy_paid_today_ves
      - cashea_summary.sale_billed_receivable_ves
      - return_summary.total_returns_ves
      + cashea_summary.cashea_voided_return_ves as net_ves,
    cashea_summary.cashea_receivable_usd,
    cashea_summary.cashea_receivable_ves,
    cashea_summary.cashea_voided_return_usd,
    cashea_summary.cashea_voided_return_ves
  from operation_summary
  cross join return_summary
  cross join cashea_summary;
end;
$$;


ALTER FUNCTION "private"."get_sales_period_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."get_sales_summary"("p_business_id" "uuid", "p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date") RETURNS TABLE("sales_count" integer, "total_usd" numeric, "total_ves" numeric, "total_returns_usd" numeric, "total_returns_ves" numeric, "cashea_receivable_usd" numeric, "cashea_receivable_ves" numeric, "cashea_voided_return_usd" numeric, "cashea_voided_return_ves" numeric, "net_usd" numeric, "net_ves" numeric)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_today date := private.business_today();
  v_from date := case when p_from is null and p_to is null then v_today else p_from end;
  v_to date := case when p_from is null and p_to is null then v_today else p_to end;
begin
  return query
  select
    summary.sales_count,
    summary.total_usd,
    summary.total_ves,
    summary.total_returns_usd,
    summary.total_returns_ves,
    summary.cashea_receivable_usd,
    summary.cashea_receivable_ves,
    summary.cashea_voided_return_usd,
    summary.cashea_voided_return_ves,
    summary.net_usd,
    summary.net_ves
  from private.get_sales_period_summary(p_business_id, v_from, v_to) summary;
end;
$$;


ALTER FUNCTION "private"."get_sales_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."get_unclosed_cash_close_days"("p_business_id" "uuid") RETURNS TABLE("date" "date", "billed_operations" integer, "total_transactions" integer, "total_units_sold" integer, "total_usd" numeric, "total_ves" numeric, "total_returns" integer, "total_returns_usd" numeric, "total_returns_ves" numeric, "net_usd" numeric, "net_ves" numeric, "cashea_receivable_usd" numeric, "cashea_receivable_ves" numeric, "cashea_voided_return_usd" numeric, "cashea_voided_return_ves" numeric)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_today date := (now() at time zone 'America/Caracas')::date;
begin
  perform private.require_business_read_access(p_business_id);

  return query
  with activity_days as (
    select op.date
    from sales.billed_operations op
    where op.business_id = p_business_id
      and op.date < v_today

    union

    select customer_return.date
    from public.returns customer_return
    where customer_return.business_id = p_business_id
      and customer_return.date < v_today

    union

    select (cashea_order.voided_at at time zone 'America/Caracas')::date as date
    from cashea.commercial_orders cashea_order
    where cashea_order.business_id = p_business_id
      and cashea_order.status = 'voided'
      and cashea_order.void_reason = 'customer_return'
      and (cashea_order.voided_at at time zone 'America/Caracas')::date < v_today
  ),
  unclosed_days as (
    select activity_day.date
    from activity_days activity_day
    where not exists (
      select 1
      from public.cash_closes cash_close
      where cash_close.business_id = p_business_id
        and cash_close.date = activity_day.date
    )
  ),
  cashea_receivable_lines as (
    select
      cashea_order.sale_date as date,
      cashea_order.sale_id,
      cashea_order.preserves_sale_billed_total,
      case
        when cashea_order.sale_id is not null and not cashea_order.preserves_sale_billed_total
          then cashea_order.paid_today_usd
        else 0
      end as legacy_paid_today_usd,
      case
        when cashea_order.sale_id is not null and not cashea_order.preserves_sale_billed_total
          then sale_ves.paid_today_ves
        else 0
      end as legacy_paid_today_ves,
      cashea_order.receivable_usd,
      sale_ves.receivable_ves
    from cashea.commercial_orders cashea_order
    join unclosed_days day on day.date = cashea_order.sale_date
    left join sales.billed_operations sale_op
      on sale_op.business_id = cashea_order.business_id
     and sale_op.sale_id = cashea_order.sale_id
    cross join lateral cashea.order_ves_breakdown(
      cashea_order.total_usd,
      cashea_order.paid_today_usd,
      cashea_order.receivable_usd,
      cashea_order.exchange_rate,
      sale_op.total_usd
    ) sale_ves
    where cashea_order.business_id = p_business_id
  ),
  legacy_cashea_sales as (
    select distinct line.date, line.sale_id
    from cashea_receivable_lines line
    where line.sale_id is not null
      and not line.preserves_sale_billed_total
  ),
  cashea_receivable_by_day as (
    select
      line.date,
      coalesce(sum(line.legacy_paid_today_usd), 0)::numeric as legacy_paid_today_usd,
      coalesce(sum(line.legacy_paid_today_ves), 0)::numeric as legacy_paid_today_ves,
      coalesce(sum(line.receivable_usd) filter (where not line.preserves_sale_billed_total), 0)::numeric
        as legacy_receivable_usd,
      coalesce(sum(line.receivable_ves) filter (where not line.preserves_sale_billed_total), 0)::numeric
        as legacy_receivable_ves,
      coalesce(sum(line.receivable_usd) filter (where line.preserves_sale_billed_total), 0)::numeric
        as sale_billed_receivable_usd,
      coalesce(sum(line.receivable_ves) filter (where line.preserves_sale_billed_total), 0)::numeric
        as sale_billed_receivable_ves,
      coalesce(sum(line.receivable_usd), 0)::numeric as receivable_usd,
      coalesce(sum(line.receivable_ves), 0)::numeric as receivable_ves
    from cashea_receivable_lines line
    group by line.date
  ),
  cashea_voided_by_day as (
    select
      (cashea_order.voided_at at time zone 'America/Caracas')::date as date,
      coalesce(sum(cashea_order.receivable_usd), 0)::numeric as voided_return_usd,
      coalesce(sum(void_ves.receivable_ves), 0)::numeric as voided_return_ves
    from cashea.commercial_orders cashea_order
    join unclosed_days day on day.date = (cashea_order.voided_at at time zone 'America/Caracas')::date
    left join sales.billed_operations sale_op
      on sale_op.business_id = cashea_order.business_id
     and sale_op.sale_id = cashea_order.sale_id
    cross join lateral cashea.order_ves_breakdown(
      cashea_order.total_usd,
      cashea_order.paid_today_usd,
      cashea_order.receivable_usd,
      coalesce(cashea_order.void_exchange_rate, cashea_order.exchange_rate),
      sale_op.total_usd
    ) void_ves
    where cashea_order.business_id = p_business_id
      and cashea_order.status = 'voided'
      and cashea_order.void_reason = 'customer_return'
    group by (cashea_order.voided_at at time zone 'America/Caracas')::date
  ),
  operations_by_day as (
    select
      op.date,
      count(*)::integer as billed_operations,
      coalesce(sum(op.line_count), 0)::integer as total_transactions,
      coalesce(sum(op.units), 0)::integer as total_units_sold,
      coalesce(sum(op.total_usd) filter (where lcs.sale_id is null), 0)::numeric as billed_total_usd,
      coalesce(sum(op.total_ves) filter (where lcs.sale_id is null), 0)::numeric as billed_total_ves
    from sales.billed_operations op
    join unclosed_days day on day.date = op.date
    left join legacy_cashea_sales lcs
      on lcs.date = op.date
      and lcs.sale_id = op.sale_id
    where op.business_id = p_business_id
    group by op.date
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
    coalesce(ops.billed_operations, 0)::integer,
    coalesce(ops.total_transactions, 0)::integer,
    coalesce(ops.total_units_sold, 0)::integer,
    coalesce(ops.billed_total_usd, 0)
      + coalesce(cr.legacy_paid_today_usd, 0)
      + coalesce(cr.legacy_receivable_usd, 0) as total_usd,
    coalesce(ops.billed_total_ves, 0)
      + coalesce(cr.legacy_paid_today_ves, 0)
      + coalesce(cr.legacy_receivable_ves, 0) as total_ves,
    coalesce(ret.total_returns, 0)::integer,
    coalesce(ret.total_returns_usd, 0)::numeric,
    coalesce(ret.total_returns_ves, 0)::numeric,
    coalesce(ops.billed_total_usd, 0)
      + coalesce(cr.legacy_paid_today_usd, 0)
      - coalesce(cr.sale_billed_receivable_usd, 0)
      - coalesce(ret.total_returns_usd, 0)
      + coalesce(cv.voided_return_usd, 0) as net_usd,
    coalesce(ops.billed_total_ves, 0)
      + coalesce(cr.legacy_paid_today_ves, 0)
      - coalesce(cr.sale_billed_receivable_ves, 0)
      - coalesce(ret.total_returns_ves, 0)
      + coalesce(cv.voided_return_ves, 0) as net_ves,
    coalesce(cr.receivable_usd, 0)::numeric,
    coalesce(cr.receivable_ves, 0)::numeric,
    coalesce(cv.voided_return_usd, 0)::numeric,
    coalesce(cv.voided_return_ves, 0)::numeric
  from unclosed_days day
  left join operations_by_day ops on ops.date = day.date
  left join returns_by_day ret on ret.date = day.date
  left join cashea_receivable_by_day cr on cr.date = day.date
  left join cashea_voided_by_day cv on cv.date = day.date
  order by day.date desc;
end;
$$;


ALTER FUNCTION "private"."get_unclosed_cash_close_days"("p_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  insert into public.users (id, email, fullname, role, default_business_id)
  values (
    new.id,
    new.email,
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'fullname'), ''),
      'employee' || nextval('public.new_user_fallback_seq')
    ),
    'employee',
    (
      select b.id
      from public.businesses b
      where b.is_active
      order by b.created_at, b.id
      limit 1
    )
  );

  return new;
end;
$$;


ALTER FUNCTION "private"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."has_business_access"("p_business_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select coalesce(p_business_id = any(private.accessible_business_ids()), false)
$$;


ALTER FUNCTION "private"."has_business_access"("p_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."has_permission"("p_permission" "public"."app_permission") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (select 1 from identity.my_access() where p_permission = any(permissions))
$$;


ALTER FUNCTION "private"."has_permission"("p_permission" "public"."app_permission") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."insert_cashea_order"("p_business_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") RETURNS "uuid"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select cashea.create_order_for_sale(p_business_id, p_sale_id, p_cashea);
$$;


ALTER FUNCTION "private"."insert_cashea_order"("p_business_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."permissions_for"("p_role" "public"."roles") RETURNS "public"."app_permission"[]
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select case p_role
    when 'employee' then array['operations.use']::public.app_permission[]
    when 'admin' then array[
      'operations.use', 'businesses.all', 'users.manage', 'products.manage',
      'returns.refund', 'cashea.manage', 'cashea.configure', 'cashea.attach_past'
    ]::public.app_permission[]
    else '{}'::public.app_permission[]
  end
$$;


ALTER FUNCTION "private"."permissions_for"("p_role" "public"."roles") OWNER TO "postgres";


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


ALTER FUNCTION "private"."process_cashea_return"("p_business_id" "uuid", "p_order_id" "uuid", "p_mode" "text", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_note" "text", "p_new_items" "jsonb", "p_new_cashea" "jsonb", "p_use_order_total_credit" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."process_return"("p_business_id" "uuid", "p_type" "text", "p_returned_items" "jsonb", "p_new_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text", "p_origin_sale_id" "uuid", "p_pending_cashea_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_return_id uuid;
  v_exchange_rate numeric(12,4);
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

  v_exchange_rate := private.validate_exchange_rate(p_exchange_rate);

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
      ) then
        raise exception 'Producto de cambio inexistente o de otro negocio';
      end if;
    end loop;
  end if;

  select coalesce(sum((item->>'price_usd')::numeric * (item->>'quantity')::integer), 0)
  into v_credit_usd
  from jsonb_array_elements(p_returned_items) item;

  v_credit_ves := private.usd_to_ves(v_credit_usd, v_exchange_rate);

  if p_new_items is not null and jsonb_array_length(p_new_items) > 0 then
    select coalesce(sum((item->>'price_usd')::numeric * (item->>'quantity')::integer), 0)
    into v_new_total_usd
    from jsonb_array_elements(p_new_items) item;

    v_new_total_ves := private.usd_to_ves(v_new_total_usd, v_exchange_rate);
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
    v_exchange_rate,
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
        v_exchange_rate,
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
    'exchange_rate', v_exchange_rate,
    'date', v_date,
    'time', v_time
  );
end;
$$;


ALTER FUNCTION "private"."process_return"("p_business_id" "uuid", "p_type" "text", "p_returned_items" "jsonb", "p_new_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text", "p_origin_sale_id" "uuid", "p_pending_cashea_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."process_return_item"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_return public.returns%rowtype;
  v_product public.products%rowtype;
begin
  select *
  into v_return
  from public.returns
  where business_id = new.business_id
    and id = new.return_id;

  if not found then
    raise exception 'Devolución inexistente o perteneciente a otro negocio';
  end if;

  select *
  into v_product
  from public.products
  where business_id = new.business_id
    and id = new.product_id
  for update;

  if not found then
    raise exception 'Producto inexistente o perteneciente a otro negocio';
  end if;

  update public.products
  set stock = stock + new.quantity,
      updated_at = now()
  where business_id = new.business_id
    and id = new.product_id;

  insert into public.inventory_movements (
    business_id,
    type,
    product_id,
    quantity,
    user_id,
    date,
    time,
    created_at,
    return_id,
    stock_before,
    price_usd
  )
  values (
    new.business_id,
    'return',
    new.product_id,
    new.quantity,
    v_return.user_id,
    v_return.date,
    v_return.time,
    now(),
    new.return_id,
    v_product.stock,
    new.price_usd
  );

  return new;
end;
$$;


ALTER FUNCTION "private"."process_return_item"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."process_sale_transaction"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  perform inventory.apply_commercial_exit(
    new.business_id,
    new.product_id,
    new.quantity,
    new.price_usd,
    new.user_id,
    new.sale_id,
    new.return_id,
    new.date,
    new.time,
    new.created_at
  );
  return new;
end;
$$;


ALTER FUNCTION "private"."process_sale_transaction"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."record_exchange_rate"("p_business_id" "uuid", "p_rate" numeric, "p_source" "public"."exchange_modes" DEFAULT 'manual'::"public"."exchange_modes") RETURNS TABLE("id" "uuid", "business_id" "uuid", "rate" numeric, "source" "public"."exchange_modes", "updated_by" "uuid", "updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_rate numeric;
begin
  perform private.require_business_permission(p_business_id, 'operations.use');
  v_rate := private.validate_exchange_rate(p_rate);

  if p_source is null then
    raise exception 'El origen de la tasa de cambio es requerido';
  end if;

  return query
  insert into public.exchange_rates (
    business_id,
    rate,
    source,
    updated_by,
    updated_at
  )
  values (
    p_business_id,
    v_rate,
    p_source,
    (select auth.uid()),
    clock_timestamp()
  )
  returning
    public.exchange_rates.id,
    public.exchange_rates.business_id,
    public.exchange_rates.rate,
    public.exchange_rates.source,
    public.exchange_rates.updated_by,
    public.exchange_rates.updated_at;
end;
$$;


ALTER FUNCTION "private"."record_exchange_rate"("p_business_id" "uuid", "p_rate" numeric, "p_source" "public"."exchange_modes") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."register_adjusted_cashea_deposits"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_report_business_id" "uuid", "p_adjustments" "jsonb", "p_note" "text" DEFAULT NULL::"text", "p_applied_rate" numeric DEFAULT NULL::numeric, "p_reference" "text" DEFAULT NULL::"text") RETURNS TABLE("business_id" "uuid", "deposit_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_prepared record;
BEGIN
  IF NOT private.has_permission('cashea.manage') THEN
    RAISE EXCEPTION 'Solo un administrador puede registrar un Depósito Cashea';
  END IF;

  IF p_report_business_id IS NULL THEN
    RAISE EXCEPTION 'Negocio inexistente, inactivo o no autorizado';
  END IF;

  IF p_adjustments IS NULL THEN
    RAISE EXCEPTION 'Ajuste de reporte Cashea inválido';
  END IF;

  SELECT * INTO STRICT v_prepared
  FROM cashea.prepare_deposits_batch(
    p_entries => p_entries,
    p_total_received_ves => p_total_received_ves,
    p_deposit_date => p_deposit_date,
    p_applied_rate => p_applied_rate,
    p_report_business_id => p_report_business_id,
    p_adjustments => p_adjustments,
    p_adjustment_note => p_note,
    p_require_original_net => true
  );

  RETURN QUERY
  SELECT r.business_id, r.deposit_id
  FROM cashea.execute_deposits_batch(
    p_canonical_entries => v_prepared.canonical_entries,
    p_deposit_date => p_deposit_date,
    p_applied_rate => p_applied_rate,
    p_reference => p_reference,
    p_report_business_id => p_report_business_id,
    p_adjustment_note => p_note,
    p_require_positive_original_net => (jsonb_array_length(v_prepared.canonical_entries) > 1)
  ) r;
END;
$$;


ALTER FUNCTION "private"."register_adjusted_cashea_deposits"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_report_business_id" "uuid", "p_adjustments" "jsonb", "p_note" "text", "p_applied_rate" numeric, "p_reference" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."register_cashea_deposit"("p_business_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric DEFAULT NULL::numeric, "p_reference" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT r.deposit_id
  FROM cashea.apply_single_deposit(
    p_business_id => p_business_id,
    p_order_ids => p_order_ids,
    p_received_ves => p_received_ves,
    p_deposit_date => p_deposit_date,
    p_applied_rate => p_applied_rate,
    p_reference => p_reference
  ) r
$$;


ALTER FUNCTION "private"."register_cashea_deposit"("p_business_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."register_cashea_deposits_across_businesses"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric DEFAULT NULL::numeric, "p_reference" "text" DEFAULT NULL::"text", "p_report_business_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("business_id" "uuid", "deposit_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_prepared record;
BEGIN
  SELECT * INTO STRICT v_prepared
  FROM cashea.prepare_deposits_batch(
    p_entries => p_entries,
    p_total_received_ves => p_total_received_ves,
    p_deposit_date => p_deposit_date,
    p_applied_rate => p_applied_rate,
    p_report_business_id => p_report_business_id,
    p_adjustments => NULL,
    p_adjustment_note => NULL,
    p_require_original_net => false
  );

  RETURN QUERY
  SELECT r.business_id, r.deposit_id
  FROM cashea.execute_deposits_batch(
    p_canonical_entries => v_prepared.canonical_entries,
    p_deposit_date => p_deposit_date,
    p_applied_rate => p_applied_rate,
    p_reference => p_reference,
    p_report_business_id => p_report_business_id,
    p_adjustment_note => NULL,
    p_require_positive_original_net => false
  ) r;
END;
$$;


ALTER FUNCTION "private"."register_cashea_deposits_across_businesses"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_report_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."remember_cashea_order_deposit"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  insert into public.cashea_order_deposit_reversals (business_id, order_id, deposit_id, collected_at)
  values (old.business_id, old.id, old.deposit_id, old.collected_at);
  return null;
end;
$$;


ALTER FUNCTION "private"."remember_cashea_order_deposit"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."require_business_permission"("p_business_id" "uuid", "p_permission" "public"."app_permission", "p_error_message" "text" DEFAULT 'Solo un administrador puede realizar esta acción'::"text") RETURNS "void"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
begin
  perform private.require_business_write_access(p_business_id);
  if not private.has_permission(p_permission) then
    raise exception '%', p_error_message;
  end if;
end;
$$;


ALTER FUNCTION "private"."require_business_permission"("p_business_id" "uuid", "p_permission" "public"."app_permission", "p_error_message" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."require_business_read_access"("p_business_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not private.has_business_access(p_business_id)
    or not exists (
      select 1
      from public.businesses b
      where b.id = p_business_id
        and b.is_active
    )
  then
    raise exception 'Negocio inexistente, inactivo o no autorizado';
  end if;
end;
$$;


ALTER FUNCTION "private"."require_business_read_access"("p_business_id" "uuid") OWNER TO "postgres";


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


ALTER FUNCTION "private"."require_business_write_access"("p_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."revert_cashea_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  PERFORM * FROM cashea.apply_deposit_reversal(p_business_id, p_deposit_id, p_note);
END;
$$;


ALTER FUNCTION "private"."revert_cashea_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."round_money"("p_amount" numeric) RETURNS numeric
    LANGUAGE "sql" IMMUTABLE STRICT
    SET "search_path" TO ''
    AS $$
  select round(p_amount, 2)
$$;


ALTER FUNCTION "private"."round_money"("p_amount" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."update_cashea_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean DEFAULT false, "p_iva_pct" numeric DEFAULT NULL::numeric, "p_islr_pct" numeric DEFAULT NULL::numeric) RETURNS integer
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT u.recalculated_count
  FROM cashea.update_settings(
    p_business_id,
    p_service_fee_pct,
    p_advance_fee_pct,
    p_apply_to_pending,
    p_iva_pct,
    p_islr_pct
  ) u
$$;


ALTER FUNCTION "private"."update_cashea_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."usd_to_ves"("p_amount_usd" numeric, "p_exchange_rate" numeric) RETURNS numeric
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v_amount_usd numeric;
  v_rate numeric;
begin
  v_amount_usd := private.validate_money_amount(p_amount_usd, 'El importe en USD');
  v_rate := private.validate_exchange_rate(p_exchange_rate);
  return private.round_money(v_amount_usd * v_rate);
end;
$$;


ALTER FUNCTION "private"."usd_to_ves"("p_amount_usd" numeric, "p_exchange_rate" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."validate_cashea_order_input"("p_cashea" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
begin
  if p_cashea is null or jsonb_typeof(p_cashea) <> 'object' then
    raise exception 'Los datos de la Orden Cashea son requeridos';
  end if;

  if jsonb_typeof(p_cashea->'order_number') is distinct from 'string'
    or jsonb_typeof(p_cashea->'invoice_number') is distinct from 'string'
    or jsonb_typeof(p_cashea->'total_usd') is distinct from 'number'
    or jsonb_typeof(p_cashea->'paid_today_usd') is distinct from 'number'
    or jsonb_typeof(p_cashea->'financed_usd') is distinct from 'number'
    or (
      p_cashea ? 'coupon_usd'
      and jsonb_typeof(p_cashea->'coupon_usd') not in ('number', 'null')
    )
    or (
      p_cashea ? 'initial_coupon_usd'
      and jsonb_typeof(p_cashea->'initial_coupon_usd') not in ('number', 'null')
    )
  then
    raise exception 'La Orden Cashea debe incluir número de orden, número de factura y montos válidos';
  end if;

  perform private.validate_cashea_order_values(
    p_cashea->>'order_number',
    p_cashea->>'invoice_number',
    (p_cashea->>'total_usd')::numeric,
    (p_cashea->>'paid_today_usd')::numeric,
    (p_cashea->>'financed_usd')::numeric,
    coalesce((p_cashea->>'coupon_usd')::numeric, 0),
    coalesce((p_cashea->>'initial_coupon_usd')::numeric, 0)
  );
end;
$$;


ALTER FUNCTION "private"."validate_cashea_order_input"("p_cashea" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."validate_cashea_order_values"("p_order_number" "text", "p_invoice_number" "text", "p_total_usd" numeric, "p_paid_today_usd" numeric, "p_financed_usd" numeric, "p_coupon_usd" numeric DEFAULT 0, "p_initial_coupon_usd" numeric DEFAULT 0) RETURNS "void"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v_order_number text := btrim(p_order_number);
  v_invoice_number text := btrim(p_invoice_number);
  v_coupon_usd numeric := coalesce(p_coupon_usd, 0);
  v_initial_coupon_usd numeric := coalesce(p_initial_coupon_usd, 0);
begin
  if p_order_number is null
    or p_invoice_number is null
    or p_total_usd is null
    or p_paid_today_usd is null
    or p_financed_usd is null
  then
    raise exception 'La Orden Cashea debe incluir número de orden, número de factura y montos válidos';
  end if;

  if char_length(v_order_number) not between 1 and 40 then
    raise exception 'El número de orden Cashea es requerido y admite como máximo 40 caracteres';
  end if;

  if char_length(v_invoice_number) not between 1 and 40 then
    raise exception 'El número de factura es requerido y admite como máximo 40 caracteres';
  end if;

  if p_total_usd <> round(p_total_usd, 2)
    or p_paid_today_usd <> round(p_paid_today_usd, 2)
    or p_financed_usd <> round(p_financed_usd, 2)
    or v_coupon_usd <> round(v_coupon_usd, 2)
    or v_initial_coupon_usd <> round(v_initial_coupon_usd, 2)
  then
    raise exception 'Los montos de la Orden Cashea admiten como máximo dos decimales';
  end if;

  if p_total_usd >= 10000000000
    or p_paid_today_usd >= 10000000000
    or p_financed_usd >= 10000000000
    or v_coupon_usd >= 10000000000
    or v_initial_coupon_usd >= 10000000000
  then
    raise exception 'Los montos de la Orden Cashea exceden el máximo permitido';
  end if;

  if p_total_usd <= 0 then
    raise exception 'El total de la Orden Cashea debe ser mayor a 0';
  end if;

  if p_financed_usd <= 0 then
    raise exception 'El Monto financiado debe ser mayor a 0';
  end if;

  if p_paid_today_usd < 0 then
    raise exception 'La Inicial no puede ser negativa';
  end if;

  if v_coupon_usd < 0 or v_coupon_usd > p_total_usd then
    raise exception 'El cupón de la Orden Cashea debe estar entre 0 y el total de la orden';
  end if;

  if v_initial_coupon_usd < 0 then
    raise exception 'El cupón en cuota inicial no puede ser negativo';
  end if;

  if v_initial_coupon_usd > v_coupon_usd then
    raise exception 'El cupón en cuota inicial no puede superar el cupón de la orden';
  end if;

  if abs(p_paid_today_usd + v_initial_coupon_usd + p_financed_usd - p_total_usd) > 0.01 then
    if v_initial_coupon_usd > 0 then
      raise exception 'Inicial más Cupón inicial más Monto financiado debe coincidir con el total de la Orden Cashea';
    end if;
    raise exception 'Inicial más Monto financiado debe coincidir con el total de la Orden Cashea';
  end if;
end;
$$;


ALTER FUNCTION "private"."validate_cashea_order_values"("p_order_number" "text", "p_invoice_number" "text", "p_total_usd" numeric, "p_paid_today_usd" numeric, "p_financed_usd" numeric, "p_coupon_usd" numeric, "p_initial_coupon_usd" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."validate_cashea_receivable_cap"("p_financed_usd" numeric, "p_initial_coupon_usd" numeric, "p_sale_total_usd" numeric) RETURNS "void"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v_initial_coupon_usd numeric := coalesce(p_initial_coupon_usd, 0);
begin
  if p_financed_usd + v_initial_coupon_usd > p_sale_total_usd then
    if v_initial_coupon_usd > 0 then
      raise exception 'El Monto financiado más el cupón inicial no puede superar el total de la Venta';
    end if;
    raise exception 'El Monto financiado no puede superar el total de la Venta';
  end if;
end;
$$;


ALTER FUNCTION "private"."validate_cashea_receivable_cap"("p_financed_usd" numeric, "p_initial_coupon_usd" numeric, "p_sale_total_usd" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."validate_exchange_rate"("p_rate" numeric) RETURNS numeric
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
begin
  if p_rate is null or p_rate <= 0 then
    raise exception 'La tasa de cambio debe ser mayor a 0';
  end if;

  if p_rate <> round(p_rate, 4) then
    raise exception 'La tasa de cambio admite como máximo cuatro decimales';
  end if;

  if p_rate >= 100000000 then
    raise exception 'La tasa de cambio excede el máximo permitido';
  end if;

  return round(p_rate, 4);
end;
$$;


ALTER FUNCTION "private"."validate_exchange_rate"("p_rate" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."validate_money_amount"("p_amount" numeric, "p_label" "text" DEFAULT 'El importe'::"text") RETURNS numeric
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
begin
  if p_amount is null then
    raise exception '% es requerido', p_label;
  end if;

  if p_amount <> round(p_amount, 2) then
    raise exception '% admite como máximo dos decimales', p_label;
  end if;

  if abs(p_amount) >= 1000000000000 then
    raise exception '% excede el máximo permitido', p_label;
  end if;

  return round(p_amount, 2);
end;
$$;


ALTER FUNCTION "private"."validate_money_amount"("p_amount" numeric, "p_label" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."ves_to_usd"("p_amount_ves" numeric, "p_exchange_rate" numeric) RETURNS numeric
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v_amount_ves numeric;
  v_rate numeric;
begin
  v_amount_ves := private.validate_money_amount(p_amount_ves, 'El importe en bolívares');
  v_rate := private.validate_exchange_rate(p_exchange_rate);
  return private.round_money(v_amount_ves / v_rate);
end;
$$;


ALTER FUNCTION "private"."ves_to_usd"("p_amount_ves" numeric, "p_exchange_rate" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."void_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  PERFORM cashea.void_order(p_business_id, gen_random_uuid(), p_order_id, p_reason, p_note);
END;
$$;


ALTER FUNCTION "private"."void_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."adjust_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_order_number" "text", "p_invoice_number" "text", "p_total_usd" numeric, "p_paid_today_usd" numeric, "p_financed_usd" numeric, "p_note" "text", "p_coupon_usd" numeric DEFAULT NULL::numeric, "p_initial_coupon_usd" numeric DEFAULT NULL::numeric) RETURNS "void"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select private.adjust_cashea_order($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
$_$;


ALTER FUNCTION "public"."adjust_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_order_number" "text", "p_invoice_number" "text", "p_total_usd" numeric, "p_paid_today_usd" numeric, "p_financed_usd" numeric, "p_note" "text", "p_coupon_usd" numeric, "p_initial_coupon_usd" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."adjust_product_stock"("p_business_id" "uuid", "p_product_id" "uuid", "p_expected_stock" integer, "p_new_stock" integer, "p_reason" "text") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select jsonb_build_object(
    'id', a.product_id, 'business_id', a.business_id, 'stock_before', a.stock_before,
    'stock_after', a.stock_after, 'quantity', a.quantity, 'reason', a.reason
  ) from api.adjust_product_stock($1, gen_random_uuid(), $2, $3, $4, $5) a;
$_$;


ALTER FUNCTION "public"."adjust_product_stock"("p_business_id" "uuid", "p_product_id" "uuid", "p_expected_stock" integer, "p_new_stock" integer, "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_set_user_business_access"("p_user_id" "uuid", "p_business_ids" "uuid"[], "p_default_business_id" "uuid") RETURNS "public"."users"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select identity.set_user_business_access($1, $2, $3)
$_$;


ALTER FUNCTION "public"."admin_set_user_business_access"("p_user_id" "uuid", "p_business_ids" "uuid"[], "p_default_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_update_user"("p_user_id" "uuid", "p_fullname" "text", "p_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") RETURNS "public"."users"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select row(
    m.id,
    m.role,
    m.email::character varying(120),
    m.fullname::character varying(120),
    m.created_at,
    m.updated_at,
    m.default_business_id,
    m.is_active
  )::public.users
  from identity.update_user($1, $2, $3, $4, $5, $6) m
$_$;


ALTER FUNCTION "public"."admin_update_user"("p_user_id" "uuid", "p_fullname" "text", "p_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."attach_cashea_order"("p_business_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") RETURNS "uuid"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select private.attach_cashea_order($1, $2, $3)
$_$;


ALTER FUNCTION "public"."attach_cashea_order"("p_business_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_cashea_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb") RETURNS "uuid"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select private.create_cashea_sale($1, $2, $3, $4)
$_$;


ALTER FUNCTION "public"."create_cashea_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric) RETURNS "uuid"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select private.create_sale($1, $2, $3)
$_$;


ALTER FUNCTION "public"."create_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."edit_product"("p_business_id" "uuid", "p_product_id" "uuid", "p_code" character varying DEFAULT NULL::character varying, "p_description" character varying DEFAULT NULL::character varying, "p_price_usd" numeric DEFAULT NULL::numeric, "p_stock" integer DEFAULT NULL::integer) RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select inventory.edit_product($1, $2, $3, $4, $5, $6);
$_$;


ALTER FUNCTION "public"."edit_product"("p_business_id" "uuid", "p_product_id" "uuid", "p_code" character varying, "p_description" character varying, "p_price_usd" numeric, "p_stock" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_daily_cash_close"("p_business_id" "uuid") RETURNS "public"."cash_closes"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select private.generate_daily_cash_close($1)
$_$;


ALTER FUNCTION "public"."generate_daily_cash_close"("p_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_cash_close_summary"("p_business_id" "uuid", "p_date" "date" DEFAULT NULL::"date") RETURNS TABLE("billed_operations" integer, "total_transactions" integer, "total_units_sold" integer, "total_usd" numeric, "total_ves" numeric, "total_returns" integer, "total_returns_usd" numeric, "total_returns_ves" numeric, "net_usd" numeric, "net_ves" numeric, "cashea_receivable_usd" numeric, "cashea_receivable_ves" numeric, "cashea_voided_return_usd" numeric, "cashea_voided_return_ves" numeric)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select *
  from private.get_cash_close_summary(
    p_business_id,
    coalesce(p_date, (now() at time zone 'America/Caracas')::date)
  )
$$;


ALTER FUNCTION "public"."get_cash_close_summary"("p_business_id" "uuid", "p_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_cashea_collection_status"("p_business_id" "uuid", "p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date") RETURNS TABLE("sale_date" "date", "orders_count" integer, "collected_count" integer)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select * from private.get_cashea_collection_status(p_business_id, p_from, p_to)
$$;


ALTER FUNCTION "public"."get_cashea_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_cashea_receivable_summary"("p_business_id" "uuid", "p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date") RETURNS TABLE("financed_usd" numeric, "expected_net_usd" numeric, "orders_count" integer, "oldest_sale_date" "date", "initial_coupon_usd" numeric, "total_usd" numeric, "paid_today_usd" numeric, "service_fee_usd" numeric, "iva_usd" numeric, "islr_usd" numeric, "advance_discount_usd" numeric)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select * from private.get_cashea_receivable_summary(p_business_id, p_from, p_to)
$$;


ALTER FUNCTION "public"."get_cashea_receivable_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_dashboard_daily_metrics"("p_business_id" "uuid") RETURNS TABLE("dashboard_date" "date", "total_billed_usd" numeric, "total_produced_usd" numeric, "returns_credit_usd" numeric, "billed_operations" integer, "units_sold" integer, "stock_units" integer, "products_in_stock" integer, "low_stock_products" integer, "exchange_rate" numeric, "exchange_rate_source" "public"."exchange_modes", "exchange_rate_updated_at" timestamp with time zone)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select *
  from private.get_dashboard_daily_metrics(p_business_id)
$$;


ALTER FUNCTION "public"."get_dashboard_daily_metrics"("p_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_dashboard_sales_period"("p_business_id" "uuid", "p_period" "text" DEFAULT 'week'::"text", "p_start_date" "date" DEFAULT NULL::"date", "p_end_date" "date" DEFAULT NULL::"date") RETURNS TABLE("period" "text", "current_start" "date", "current_end" "date", "comparison_start" "date", "comparison_end" "date", "current_total_usd" numeric, "previous_total_usd" numeric, "current_operations" integer, "previous_operations" integer, "average_ticket_usd" numeric, "previous_average_ticket_usd" numeric, "bucket_index" integer, "bucket_label" "text", "bucket_start" "date", "bucket_end" "date", "is_available" boolean, "bucket_total_usd" numeric, "comparison_bucket_start" "date", "comparison_bucket_end" "date", "comparison_bucket_total_usd" numeric)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select *
  from private.get_dashboard_sales_period(p_business_id, p_period, null, p_start_date, p_end_date)
$$;


ALTER FUNCTION "public"."get_dashboard_sales_period"("p_business_id" "uuid", "p_period" "text", "p_start_date" "date", "p_end_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_dashboard_top_products"("p_business_id" "uuid", "p_period" "text" DEFAULT 'week'::"text", "p_rank_by" "text" DEFAULT 'units'::"text", "p_start_date" "date" DEFAULT NULL::"date", "p_end_date" "date" DEFAULT NULL::"date") RETURNS TABLE("rank" integer, "product_id" "uuid", "code" "text", "description" "text", "units" bigint, "gross_usd" numeric, "participation_percentage" numeric)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select *
  from private.get_dashboard_top_products(
    p_business_id, p_period, p_rank_by, null, p_start_date, p_end_date
  )
$$;


ALTER FUNCTION "public"."get_dashboard_top_products"("p_business_id" "uuid", "p_period" "text", "p_rank_by" "text", "p_start_date" "date", "p_end_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_product_history"("p_business_id" "uuid", "p_product_id" "uuid", "p_start_date" "date" DEFAULT NULL::"date", "p_end_date" "date" DEFAULT NULL::"date", "p_show_all" boolean DEFAULT false) RETURNS TABLE("id" "uuid", "business_id" "uuid", "product_id" "uuid", "user_id" "uuid", "type" "public"."movement_types", "quantity" integer, "date" "date", "time" time without time zone, "created_at" timestamp with time zone, "sale_id" "uuid", "return_id" "uuid", "stock_before" integer, "price_usd" numeric, "price_usd_before" numeric, "description_before" "text", "adjustment_reason" "text", "user_fullname" "text", "is_replacement_exit" boolean, "cashea_order_id" "uuid", "cashea_order_number" "text", "cashea_order_status" "public"."cashea_order_status", "cashea_order_void_reason" "public"."cashea_void_reason")
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $_$
  select h.id, h.business_id, h.product_id, h.user_id, h.type, h.quantity, h.date, h.time,
    h.created_at, h.sale_id, h.return_id, h.stock_before, h.price_usd, h.price_usd_before,
    h.description_before, h.adjustment_reason, h.user_fullname, h.is_replacement_exit,
    h.cashea_order_id, h.cashea_order_number, h.cashea_order_status, h.cashea_order_void_reason
  from inventory.get_product_history($1, $2, $3, $4, $5) h;
$_$;


ALTER FUNCTION "public"."get_product_history"("p_business_id" "uuid", "p_product_id" "uuid", "p_start_date" "date", "p_end_date" "date", "p_show_all" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_product_stagnation"("p_business_id" "uuid", "p_product_id" "uuid") RETURNS TABLE("stagnant_since" "date", "stagnant_days" integer)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select stagnation.stagnant_since, stagnation.stagnant_days
  from private.get_product_stagnation(p_business_id, p_product_id, null) stagnation
  where stagnation.product_id = p_product_id
$$;


ALTER FUNCTION "public"."get_product_stagnation"("p_business_id" "uuid", "p_product_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text" DEFAULT NULL::"text", "p_limit" integer DEFAULT 5, "p_created_date" "date" DEFAULT NULL::"date") RETURNS TABLE("alert_type" "text", "alert_rank" integer, "product_id" "uuid", "business_id" "uuid", "code" "text", "description" "text", "stock" integer, "price_usd" numeric, "active" boolean, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "stagnant_since" "date", "stagnant_days" integer)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select alerts.*
  from private.get_product_stock_alerts(p_business_id, p_alert_type, p_limit, null) alerts
  where p_created_date is null
    or (alerts.created_at at time zone 'America/Caracas')::date = p_created_date
$$;


ALTER FUNCTION "public"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text", "p_limit" integer, "p_created_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_sales_summary"("p_business_id" "uuid", "p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date") RETURNS TABLE("sales_count" integer, "total_usd" numeric, "total_ves" numeric, "total_returns_usd" numeric, "total_returns_ves" numeric, "cashea_receivable_usd" numeric, "cashea_receivable_ves" numeric, "cashea_voided_return_usd" numeric, "cashea_voided_return_ves" numeric, "net_usd" numeric, "net_ves" numeric)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select * from private.get_sales_summary(p_business_id, p_from, p_to)
$$;


ALTER FUNCTION "public"."get_sales_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_unclosed_cash_close_days"("p_business_id" "uuid") RETURNS TABLE("date" "date", "billed_operations" integer, "total_transactions" integer, "total_units_sold" integer, "total_usd" numeric, "total_ves" numeric, "total_returns" integer, "total_returns_usd" numeric, "total_returns_ves" numeric, "net_usd" numeric, "net_ves" numeric, "cashea_receivable_usd" numeric, "cashea_receivable_ves" numeric, "cashea_voided_return_usd" numeric, "cashea_voided_return_ves" numeric)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select * from private.get_unclosed_cash_close_days(p_business_id)
$$;


ALTER FUNCTION "public"."get_unclosed_cash_close_days"("p_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_managed_users"() RETURNS SETOF "public"."users"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
begin
  if not private.has_permission('users.manage') then
    return;
  end if;

  return query
  select
    m.id,
    m.role,
    m.email::character varying(120),
    m.fullname::character varying(120),
    m.created_at,
    m.updated_at,
    m.default_business_id,
    m.is_active
  from identity.list_managed_users() m;
end;
$$;


ALTER FUNCTION "public"."list_managed_users"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."my_access"() RETURNS TABLE("profile" "public"."users", "permissions" "public"."app_permission"[], "business_ids" "uuid"[])
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select * from identity.my_access()
$$;


ALTER FUNCTION "public"."my_access"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."process_cashea_return"("p_business_id" "uuid", "p_order_id" "uuid", "p_mode" "text", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_note" "text", "p_new_items" "jsonb" DEFAULT NULL::"jsonb", "p_new_cashea" "jsonb" DEFAULT NULL::"jsonb", "p_use_order_total_credit" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select private.process_cashea_return($1, $2, $3, $4, $5, $6, $7, $8, $9)
$_$;


ALTER FUNCTION "public"."process_cashea_return"("p_business_id" "uuid", "p_order_id" "uuid", "p_mode" "text", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_note" "text", "p_new_items" "jsonb", "p_new_cashea" "jsonb", "p_use_order_total_credit" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."process_return"("p_business_id" "uuid", "p_type" "text", "p_returned_items" "jsonb", "p_new_items" "jsonb" DEFAULT NULL::"jsonb", "p_exchange_rate" numeric DEFAULT NULL::numeric, "p_notes" "text" DEFAULT NULL::"text", "p_origin_sale_id" "uuid" DEFAULT NULL::"uuid", "p_pending_cashea_order_id" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select private.process_return($1, $2, $3, $4, $5, $6, $7, $8)
$_$;


ALTER FUNCTION "public"."process_return"("p_business_id" "uuid", "p_type" "text", "p_returned_items" "jsonb", "p_new_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text", "p_origin_sale_id" "uuid", "p_pending_cashea_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."register_adjusted_cashea_deposits"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_report_business_id" "uuid", "p_adjustments" "jsonb", "p_note" "text" DEFAULT NULL::"text", "p_applied_rate" numeric DEFAULT NULL::numeric, "p_reference" "text" DEFAULT NULL::"text") RETURNS TABLE("business_id" "uuid", "deposit_id" "uuid")
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select * from private.register_adjusted_cashea_deposits($1, $2, $3, $4, $5, $6, $7, $8)
$_$;


ALTER FUNCTION "public"."register_adjusted_cashea_deposits"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_report_business_id" "uuid", "p_adjustments" "jsonb", "p_note" "text", "p_applied_rate" numeric, "p_reference" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."register_cashea_deposit"("p_business_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric DEFAULT NULL::numeric, "p_reference" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select private.register_cashea_deposit($1, $2, $3, $4, $5, $6)
$_$;


ALTER FUNCTION "public"."register_cashea_deposit"("p_business_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."register_cashea_deposits_across_businesses"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric DEFAULT NULL::numeric, "p_reference" "text" DEFAULT NULL::"text", "p_report_business_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("business_id" "uuid", "deposit_id" "uuid")
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select r.business_id, r.deposit_id
  from private.register_cashea_deposits_across_businesses($1, $2, $3, $4, $5, $6) r
$_$;


ALTER FUNCTION "public"."register_cashea_deposits_across_businesses"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_report_business_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."revert_cashea_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") RETURNS "void"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select private.revert_cashea_deposit($1, $2, $3)
$_$;


ALTER FUNCTION "public"."revert_cashea_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_product_active"("p_business_id" "uuid", "p_product_id" "uuid", "p_active" boolean) RETURNS "void"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select inventory.set_product_active($1, $2, $3);
$_$;


ALTER FUNCTION "public"."set_product_active"("p_business_id" "uuid", "p_product_id" "uuid", "p_active" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_cashea_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean DEFAULT false, "p_iva_pct" numeric DEFAULT NULL::numeric, "p_islr_pct" numeric DEFAULT NULL::numeric) RETURNS integer
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select private.update_cashea_settings($1, $2, $3, $4, $5, $6)
$_$;


ALTER FUNCTION "public"."update_cashea_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."void_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") RETURNS "void"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select private.void_cashea_order($1, $2, $3, $4)
$_$;


ALTER FUNCTION "public"."void_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "returns"."assert_origin_sale_compatible"("p_business_id" "uuid", "p_sale_id" "uuid", "p_allow_collected_cashea" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_order cashea.commercial_orders%rowtype;
begin
  if p_sale_id is null then
    return;
  end if;

  select *
  into v_order
  from cashea.commercial_orders co
  where co.business_id = p_business_id
    and co.sale_id = p_sale_id
  order by
    case when co.status <> 'voided'::public.cashea_order_status then 0 else 1 end,
    co.created_at desc,
    co.id desc
  limit 1;

  if not found then
    return;
  end if;

  if v_order.status = 'pending'::public.cashea_order_status then
    raise exception 'Las devoluciones de Ventas con Orden Cashea pendiente deben registrarse desde Cashea.';
  end if;

  if v_order.status = 'voided'::public.cashea_order_status
     and v_order.void_reason = 'customer_return'::public.cashea_void_reason then
    raise exception 'La Venta de origen ya fue devuelta mediante anulación de su Orden Cashea.';
  end if;

  if v_order.status = 'collected'::public.cashea_order_status and not p_allow_collected_cashea then
    raise exception 'Para una Venta con Orden Cashea cobrada solo se admite Cambio sin alterar la orden.';
  end if;
end;
$$;


ALTER FUNCTION "returns"."assert_origin_sale_compatible"("p_business_id" "uuid", "p_sale_id" "uuid", "p_allow_collected_cashea" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "returns"."confirm_exchange"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text" DEFAULT NULL::"text") RETURNS TABLE("return_id" "uuid", "business_id" "uuid", "user_id" "uuid", "type" "public"."return_types", "credit_usd" numeric, "credit_ves" numeric, "new_purchase_usd" numeric, "new_purchase_ves" numeric, "difference_usd" numeric, "difference_ves" numeric, "exchange_rate" numeric, "date" "date", "time" time without time zone, "created_at" timestamp with time zone, "notes" "text", "origin_sale_id" "uuid", "origin_cashea_order_id" "uuid", "replacement_sale_id" "uuid", "returned_items" "jsonb", "exchange_items" "jsonb")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_exchange_rate numeric(12,4);
  v_notes text := nullif(btrim(p_notes), '');
  v_item jsonb;
  v_line_number integer;
  v_product_id uuid;
  v_quantity integer;
  v_price_usd numeric(12,2);
  v_price_ves numeric(12,2);
  v_line_total_ves numeric(12,2);
  v_normalized_returned_items jsonb;
  v_normalized_exchange_items jsonb;
  v_returned_line_totals_usd numeric[];
  v_exchange_line_totals_usd numeric[];
  v_returned_product_ids uuid[];
  v_returned_origin_tx_ids uuid[];
  v_exchange_product_ids uuid[];
  v_distinct_product_ids uuid[];
  v_allocated_returned_ves numeric[];
  v_allocated_exchange_ves numeric[];
  v_credit_usd numeric(12,2);
  v_credit_ves numeric;
  v_new_purchase_usd numeric(12,2);
  v_new_purchase_ves numeric;
  v_diff_usd numeric(12,2);
  v_diff_ves numeric(12,2);
  v_origin_sale_id uuid;
  v_request_payload jsonb;
  v_request returns.return_requests%rowtype;
  v_return public.returns%rowtype;
  v_exchange_tx public.transactions%rowtype;
  v_returned_receipt_lines jsonb;
  v_exchange_receipt_lines jsonb := '[]'::jsonb;
  v_now timestamptz := now();
  v_date date := (v_now at time zone 'America/Caracas')::date;
  v_time time := (v_now at time zone 'America/Caracas')::time;
begin
  perform private.require_business_permission(p_business_id, 'operations.use');

  if p_request_id is null then
    raise exception 'Falta la clave de confirmación del Cambio.';
  end if;

  if p_exchange_rate is null or p_exchange_rate <= 0 then
    raise exception 'La tasa de cambio es requerida y debe ser mayor a 0';
  end if;

  v_exchange_rate := private.validate_exchange_rate(p_exchange_rate);

  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'El motivo del cambio no puede superar 500 caracteres.';
  end if;

  select
    v.normalized_items,
    v.line_totals_usd,
    v.product_ids,
    v.origin_transaction_ids,
    v.total_usd,
    v.origin_sale_id
  into
    v_normalized_returned_items,
    v_returned_line_totals_usd,
    v_returned_product_ids,
    v_returned_origin_tx_ids,
    v_credit_usd,
    v_origin_sale_id
  from returns.validate_returned_lines(
    p_business_id,
    p_returned_items,
    'Debe indicar al menos un producto devuelto.',
    'de entrada',
    'El Valor de lo devuelto',
    true
  ) v;

  select v.normalized_items, v.line_totals_usd, v.product_ids, v.total_usd
  into v_normalized_exchange_items, v_exchange_line_totals_usd, v_exchange_product_ids, v_new_purchase_usd
  from returns.validate_return_lines(
    p_exchange_items,
    'Debe indicar al menos un producto de salida para el Cambio.',
    'de salida',
    'La Nueva compra'
  ) v;

  v_diff_usd := v_new_purchase_usd - v_credit_usd;

  if v_diff_usd < 0 then
    perform private.require_business_permission(
      p_business_id,
      'returns.refund',
      'Solo un administrador puede procesar cambios con saldo a favor'
    );
  end if;

  v_request_payload := jsonb_build_object(
    'returned_items', v_normalized_returned_items,
    'exchange_items', v_normalized_exchange_items,
    'exchange_rate', v_exchange_rate,
    'notes', v_notes
  );

  insert into returns.return_requests (
    business_id,
    user_id,
    request_id,
    operation_kind,
    request_payload
  )
  values (
    p_business_id,
    v_actor,
    p_request_id,
    'ordinary_exchange',
    v_request_payload
  )
  on conflict on constraint return_requests_pkey do nothing
  returning * into v_request;

  if not found then
    select *
    into strict v_request
    from returns.return_requests r
    where r.business_id = p_business_id
      and r.user_id = v_actor
      and r.request_id = p_request_id;

    if v_request.operation_kind <> 'ordinary_exchange'
       or v_request.request_payload is distinct from v_request_payload then
      raise exception 'La clave de confirmación ya se usó con otro Cambio o Devolución.';
    end if;

    return query
    select
      r.id,
      r.business_id,
      r.user_id,
      r.type,
      r.credit_usd,
      r.credit_ves,
      (r.credit_usd + r.difference_usd)::numeric(12,2),
      (r.credit_ves + r.difference_ves)::numeric(12,2),
      r.difference_usd,
      r.difference_ves,
      r.exchange_rate,
      r.date,
      r.time,
      r.created_at,
      r.notes,
      r.origin_sale_id,
      r.origin_cashea_order_id,
      r.replacement_sale_id,
      v_request.receipt_lines,
      v_request.exchange_receipt_lines
    from public.returns r
    where r.business_id = p_business_id
      and r.id = v_request.return_id;
    return;
  end if;

  perform returns.lock_and_validate_origins(
    p_business_id,
    v_normalized_returned_items,
    v_returned_origin_tx_ids,
    'de entrada',
    true
  );

  select array_agg(distinct id order by id)
  into v_distinct_product_ids
  from unnest(v_returned_product_ids || v_exchange_product_ids) as u(id);

  perform p.id
  from public.products p
  where p.business_id = p_business_id
    and p.id = any(v_distinct_product_ids)
  order by p.id
  for update;

  v_credit_ves := private.usd_to_ves(v_credit_usd, v_exchange_rate);
  if v_credit_ves >= 10000000000 then
    raise exception 'El Valor de lo devuelto en bolívares excede el máximo permitido.';
  end if;

  v_new_purchase_ves := private.usd_to_ves(v_new_purchase_usd, v_exchange_rate);
  if v_new_purchase_ves >= 10000000000 then
    raise exception 'La Nueva compra en bolívares excede el máximo permitido.';
  end if;

  v_diff_ves := v_new_purchase_ves - v_credit_ves;
  v_allocated_returned_ves := private.allocate_ves_amounts(v_returned_line_totals_usd, v_exchange_rate);
  v_allocated_exchange_ves := private.allocate_ves_amounts(v_exchange_line_totals_usd, v_exchange_rate);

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
    created_at,
    notes,
    origin_sale_id,
    origin_cashea_order_id,
    replacement_sale_id
  )
  values (
    p_business_id,
    'exchange',
    v_credit_usd,
    v_credit_ves,
    v_diff_usd,
    v_diff_ves,
    v_exchange_rate,
    v_actor,
    v_date,
    v_time,
    v_now,
    v_notes,
    v_origin_sale_id,
    null,
    null
  )
  returning * into v_return;

  v_returned_receipt_lines := returns.insert_returned_items(
    p_business_id,
    v_return.id,
    v_normalized_returned_items,
    v_returned_line_totals_usd,
    v_allocated_returned_ves,
    v_exchange_rate,
    'de entrada'
  );

  for v_item, v_line_number in
    select value, ordinality::integer
    from jsonb_array_elements(v_normalized_exchange_items) with ordinality
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;
    v_price_usd := (v_item->>'price_usd')::numeric;

    if not exists (
      select 1
      from public.products p
      where p.business_id = p_business_id
        and p.id = v_product_id
    ) then
      raise exception 'Renglón % de salida: Producto de cambio inexistente o perteneciente a otro negocio.', v_line_number;
    end if;

    v_line_total_ves := v_allocated_exchange_ves[v_line_number];
    v_price_ves := private.usd_to_ves(v_price_usd, v_exchange_rate);

    if v_price_ves <= 0 then
      raise exception 'Renglón % de salida: El importe convertido en bolívares debe ser mayor a 0.', v_line_number;
    end if;

    insert into public.transactions (
      business_id,
      return_id,
      sale_id,
      line_number,
      product_id,
      quantity,
      price_usd,
      price_ves,
      total_ves,
      exchange_rate,
      user_id,
      date,
      time,
      created_at
    )
    values (
      p_business_id,
      v_return.id,
      null,
      v_line_number,
      v_product_id,
      v_quantity,
      v_price_usd,
      v_price_ves,
      v_line_total_ves,
      v_exchange_rate,
      v_actor,
      v_date,
      v_time,
      v_now
    )
    returning * into v_exchange_tx;

    v_exchange_receipt_lines := v_exchange_receipt_lines || jsonb_build_array(
      jsonb_build_object(
        'id', v_exchange_tx.id,
        'line_number', v_exchange_tx.line_number,
        'product_id', v_exchange_tx.product_id,
        'product_code', v_exchange_tx.product_code,
        'product_description', v_exchange_tx.product_description,
        'quantity', v_exchange_tx.quantity,
        'price_usd', v_exchange_tx.price_usd,
        'price_ves', v_exchange_tx.price_ves,
        'total_usd', v_exchange_tx.total_usd,
        'total_ves', v_exchange_tx.total_ves
      )
    );
  end loop;

  update returns.return_requests
  set return_id = v_return.id,
      receipt_lines = v_returned_receipt_lines,
      exchange_receipt_lines = v_exchange_receipt_lines
  where returns.return_requests.business_id = p_business_id
    and returns.return_requests.user_id = v_actor
    and returns.return_requests.request_id = p_request_id;

  return query
  select
    v_return.id,
    v_return.business_id,
    v_return.user_id,
    v_return.type,
    v_return.credit_usd,
    v_return.credit_ves,
    v_new_purchase_usd::numeric(12,2),
    v_new_purchase_ves::numeric(12,2),
    v_return.difference_usd,
    v_return.difference_ves,
    v_return.exchange_rate,
    v_return.date,
    v_return.time,
    v_return.created_at,
    v_return.notes,
    v_return.origin_sale_id,
    v_return.origin_cashea_order_id,
    v_return.replacement_sale_id,
    v_returned_receipt_lines,
    v_exchange_receipt_lines;
end;
$$;


ALTER FUNCTION "returns"."confirm_exchange"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "returns"."confirm_standalone_refund"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text" DEFAULT NULL::"text") RETURNS TABLE("return_id" "uuid", "business_id" "uuid", "user_id" "uuid", "type" "public"."return_types", "credit_usd" numeric, "credit_ves" numeric, "difference_usd" numeric, "difference_ves" numeric, "exchange_rate" numeric, "date" "date", "time" time without time zone, "created_at" timestamp with time zone, "notes" "text", "origin_sale_id" "uuid", "origin_cashea_order_id" "uuid", "replacement_sale_id" "uuid", "returned_items" "jsonb")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_exchange_rate numeric(12,4);
  v_notes text := nullif(btrim(p_notes), '');
  v_normalized_items jsonb;
  v_line_totals_usd numeric[];
  v_product_ids uuid[];
  v_origin_tx_ids uuid[];
  v_distinct_product_ids uuid[];
  v_allocated_line_ves numeric[];
  v_credit_usd numeric(12,2);
  v_credit_ves numeric;
  v_diff_usd numeric(12,2);
  v_diff_ves numeric(12,2);
  v_origin_sale_id uuid;
  v_request_payload jsonb;
  v_request returns.return_requests%rowtype;
  v_return public.returns%rowtype;
  v_receipt_lines jsonb;
  v_now timestamptz := now();
  v_date date := (v_now at time zone 'America/Caracas')::date;
  v_time time := (v_now at time zone 'America/Caracas')::time;
begin
  perform private.require_business_permission(
    p_business_id,
    'returns.refund',
    'Solo un administrador puede procesar devoluciones'
  );

  if p_request_id is null then
    raise exception 'Falta la clave de confirmación de la Devolución.';
  end if;

  if p_exchange_rate is null or p_exchange_rate <= 0 then
    raise exception 'La tasa de cambio es requerida y debe ser mayor a 0';
  end if;

  v_exchange_rate := private.validate_exchange_rate(p_exchange_rate);

  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'El motivo de la devolución no puede superar 500 caracteres.';
  end if;

  select
    v.normalized_items,
    v.line_totals_usd,
    v.product_ids,
    v.origin_transaction_ids,
    v.total_usd,
    v.origin_sale_id
  into
    v_normalized_items,
    v_line_totals_usd,
    v_product_ids,
    v_origin_tx_ids,
    v_credit_usd,
    v_origin_sale_id
  from returns.validate_returned_lines(
    p_business_id,
    p_returned_items,
    'Debe indicar al menos un producto devuelto.',
    '',
    'El Valor de lo devuelto',
    false
  ) v;

  v_request_payload := jsonb_build_object(
    'returned_items', v_normalized_items,
    'exchange_rate', v_exchange_rate,
    'notes', v_notes
  );

  insert into returns.return_requests (
    business_id,
    user_id,
    request_id,
    operation_kind,
    request_payload
  )
  values (
    p_business_id,
    v_actor,
    p_request_id,
    'standalone_refund',
    v_request_payload
  )
  on conflict on constraint return_requests_pkey do nothing
  returning * into v_request;

  if not found then
    select *
    into strict v_request
    from returns.return_requests r
    where r.business_id = p_business_id
      and r.user_id = v_actor
      and r.request_id = p_request_id;

    if v_request.operation_kind <> 'standalone_refund'
       or v_request.request_payload is distinct from v_request_payload then
      raise exception 'La clave de confirmación ya se usó con otra Devolución.';
    end if;

    return query
    select
      r.id,
      r.business_id,
      r.user_id,
      r.type,
      r.credit_usd,
      r.credit_ves,
      r.difference_usd,
      r.difference_ves,
      r.exchange_rate,
      r.date,
      r.time,
      r.created_at,
      r.notes,
      r.origin_sale_id,
      r.origin_cashea_order_id,
      r.replacement_sale_id,
      v_request.receipt_lines
    from public.returns r
    where r.business_id = p_business_id
      and r.id = v_request.return_id;
    return;
  end if;

  perform returns.lock_and_validate_origins(
    p_business_id,
    v_normalized_items,
    v_origin_tx_ids,
    '',
    false
  );

  select array_agg(distinct id order by id)
  into v_distinct_product_ids
  from unnest(v_product_ids) as u(id);

  perform p.id
  from public.products p
  where p.business_id = p_business_id
    and p.id = any(v_distinct_product_ids)
  order by p.id
  for update;

  v_credit_ves := private.usd_to_ves(v_credit_usd, v_exchange_rate);
  if v_credit_ves >= 10000000000 then
    raise exception 'El Valor de lo devuelto en bolívares excede el máximo permitido.';
  end if;
  v_diff_usd := -v_credit_usd;
  v_diff_ves := -v_credit_ves;
  v_allocated_line_ves := private.allocate_ves_amounts(v_line_totals_usd, v_exchange_rate);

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
    created_at,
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
    v_now,
    v_notes,
    v_origin_sale_id,
    null,
    null
  )
  returning * into v_return;

  v_receipt_lines := returns.insert_returned_items(
    p_business_id,
    v_return.id,
    v_normalized_items,
    v_line_totals_usd,
    v_allocated_line_ves,
    v_exchange_rate,
    ''
  );

  update returns.return_requests
  set return_id = v_return.id,
      receipt_lines = v_receipt_lines
  where returns.return_requests.business_id = p_business_id
    and returns.return_requests.user_id = v_actor
    and returns.return_requests.request_id = p_request_id;

  return query
  select
    v_return.id,
    v_return.business_id,
    v_return.user_id,
    v_return.type,
    v_return.credit_usd,
    v_return.credit_ves,
    v_return.difference_usd,
    v_return.difference_ves,
    v_return.exchange_rate,
    v_return.date,
    v_return.time,
    v_return.created_at,
    v_return.notes,
    v_return.origin_sale_id,
    v_return.origin_cashea_order_id,
    v_return.replacement_sale_id,
    v_receipt_lines;
end;
$$;


ALTER FUNCTION "returns"."confirm_standalone_refund"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "returns"."delivery_kind"("p_sale_id" "uuid", "p_return_id" "uuid") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select case
    when p_sale_id is not null then 'sale'::text
    when p_return_id is not null then 'exchange'::text
    else 'legacy_sale'::text
  end;
$$;


ALTER FUNCTION "returns"."delivery_kind"("p_sale_id" "uuid", "p_return_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "returns"."enforce_return_item_origin"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_origin_tx public.transactions%rowtype;
  v_return_type public.return_types;
  v_total_returned integer;
begin
  if new.origin_transaction_id is null then
    return new;
  end if;

  select *
  into v_origin_tx
  from public.transactions t
  where t.business_id = new.business_id
    and t.id = new.origin_transaction_id
  for update;

  if not found then
    raise exception 'La entrega de origen no existe o pertenece a otro negocio.';
  end if;

  if v_origin_tx.product_id is distinct from new.product_id then
    raise exception 'El producto no coincide con la entrega de origen.';
  end if;

  if v_origin_tx.return_id is not distinct from new.return_id then
    raise exception 'Una devolución no puede vincularse a una salida generada por ella misma.';
  end if;

  if v_origin_tx.price_usd is distinct from new.price_usd then
    raise exception 'El precio unitario no coincide con la entrega de origen.';
  end if;

  select r.type
  into v_return_type
  from public.returns r
  where r.business_id = new.business_id
    and r.id = new.return_id;

  perform returns.assert_origin_sale_compatible(
    new.business_id,
    v_origin_tx.sale_id,
    v_return_type = 'exchange'::public.return_types
  );

  select coalesce(sum(ri.quantity), 0)::integer
  into v_total_returned
  from public.return_items ri
  where ri.business_id = new.business_id
    and ri.origin_transaction_id = new.origin_transaction_id;

  if v_total_returned > v_origin_tx.quantity then
    raise exception 'La cantidad devuelta excede las unidades disponibles de la entrega de origen.';
  end if;

  return new;
end;
$$;


ALTER FUNCTION "returns"."enforce_return_item_origin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "returns"."insert_returned_items"("p_business_id" "uuid", "p_return_id" "uuid", "p_normalized_items" "jsonb", "p_line_totals_usd" numeric[], "p_allocated_line_ves" numeric[], "p_exchange_rate" numeric, "p_line_label" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_item jsonb;
  v_line_number integer;
  v_line_prefix text;
  v_product_id uuid;
  v_quantity integer;
  v_price_usd numeric(12,2);
  v_price_ves numeric(12,2);
  v_line_total_ves numeric(12,2);
  v_origin_tx_id uuid;
  v_origin_tx public.transactions%rowtype;
  v_origin_delivery_kind text;
  v_return_item public.return_items%rowtype;
  v_receipt_lines jsonb := '[]'::jsonb;
begin
  for v_item, v_line_number in
    select value, ordinality::integer
    from jsonb_array_elements(p_normalized_items) with ordinality
  loop
    v_line_prefix := case
      when nullif(btrim(p_line_label), '') is null then format('Renglón %s', v_line_number)
      else format('Renglón %s %s', v_line_number, btrim(p_line_label))
    end;

    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;
    v_price_usd := (v_item->>'price_usd')::numeric;
    v_origin_tx_id := case
      when v_item ? 'origin_transaction_id' then (v_item->>'origin_transaction_id')::uuid
      else null
    end;

    if not exists (
      select 1
      from public.products p
      where p.business_id = p_business_id
        and p.id = v_product_id
    ) then
      raise exception '%: Producto devuelto inexistente o perteneciente a otro negocio.', v_line_prefix;
    end if;

    v_origin_tx := null;
    v_origin_delivery_kind := null;
    if v_origin_tx_id is not null then
      select *
      into strict v_origin_tx
      from public.transactions t
      where t.business_id = p_business_id
        and t.id = v_origin_tx_id;

      v_origin_delivery_kind := returns.delivery_kind(v_origin_tx.sale_id, v_origin_tx.return_id);
    end if;

    v_line_total_ves := p_allocated_line_ves[v_line_number];
    v_price_ves := case
      when v_quantity = 1 then v_line_total_ves
      else private.usd_to_ves(v_price_usd, p_exchange_rate)
    end;

    if v_price_ves <= 0 then
      raise exception '%: El importe convertido en bolívares debe ser mayor a 0.', v_line_prefix;
    end if;

    insert into public.return_items (
      business_id,
      return_id,
      product_id,
      origin_transaction_id,
      product_code,
      product_description,
      quantity,
      price_usd,
      price_ves
    )
    values (
      p_business_id,
      p_return_id,
      v_product_id,
      v_origin_tx_id,
      v_origin_tx.product_code,
      v_origin_tx.product_description,
      v_quantity,
      v_price_usd,
      v_price_ves
    )
    returning * into v_return_item;

    v_receipt_lines := v_receipt_lines || jsonb_build_array(
      jsonb_build_object(
        'id', v_return_item.id,
        'product_id', v_return_item.product_id,
        'product_code', v_return_item.product_code,
        'product_description', v_return_item.product_description,
        'quantity', v_return_item.quantity,
        'price_usd', v_return_item.price_usd,
        'price_ves', v_return_item.price_ves,
        'total_usd', p_line_totals_usd[v_line_number],
        'total_ves', v_line_total_ves,
        'origin_transaction_id', v_return_item.origin_transaction_id,
        'origin_delivery_kind', v_origin_delivery_kind,
        'origin_sale_id', v_origin_tx.sale_id,
        'origin_return_id', v_origin_tx.return_id
      )
    );
  end loop;

  return v_receipt_lines;
end;
$$;


ALTER FUNCTION "returns"."insert_returned_items"("p_business_id" "uuid", "p_return_id" "uuid", "p_normalized_items" "jsonb", "p_line_totals_usd" numeric[], "p_allocated_line_ves" numeric[], "p_exchange_rate" numeric, "p_line_label" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "returns"."lock_and_validate_origins"("p_business_id" "uuid", "p_normalized_items" "jsonb", "p_origin_transaction_ids" "uuid"[], "p_line_label" "text", "p_allow_collected_cashea" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_distinct_origin_ids uuid[];
  v_item jsonb;
  v_line_number integer;
  v_line_prefix text;
  v_origin_tx_id uuid;
  v_product_id uuid;
  v_quantity integer;
  v_price_usd numeric(12,2);
  v_origin_tx public.transactions%rowtype;
  v_already_returned integer;
  v_prior_in_request integer;
  v_available integer;
begin
  if p_origin_transaction_ids is null or cardinality(p_origin_transaction_ids) = 0 then
    return;
  end if;

  select array_agg(distinct id order by id)
  into v_distinct_origin_ids
  from unnest(p_origin_transaction_ids) as u(id);

  perform t.id
  from public.transactions t
  where t.business_id = p_business_id
    and t.id = any(v_distinct_origin_ids)
  order by t.id
  for update;

  for v_item, v_line_number in
    select value, ordinality::integer
    from jsonb_array_elements(p_normalized_items) with ordinality
  loop
    if not (v_item ? 'origin_transaction_id') then
      continue;
    end if;

    v_line_prefix := case
      when nullif(btrim(p_line_label), '') is null then format('Renglón %s', v_line_number)
      else format('Renglón %s %s', v_line_number, btrim(p_line_label))
    end;

    v_origin_tx_id := (v_item->>'origin_transaction_id')::uuid;
    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;
    v_price_usd := (v_item->>'price_usd')::numeric;

    select *
    into v_origin_tx
    from public.transactions t
    where t.business_id = p_business_id
      and t.id = v_origin_tx_id;

    if not found then
      raise exception '%: La entrega de origen no existe o pertenece a otro negocio.', v_line_prefix;
    end if;

    if v_origin_tx.product_id is distinct from v_product_id then
      raise exception '%: El producto no coincide con la entrega de origen.', v_line_prefix;
    end if;

    if v_origin_tx.price_usd is distinct from v_price_usd then
      raise exception '%: El precio unitario no coincide con la entrega de origen.', v_line_prefix;
    end if;

    begin
      perform returns.assert_origin_sale_compatible(
        p_business_id,
        v_origin_tx.sale_id,
        p_allow_collected_cashea
      );
    exception
      when raise_exception then
        raise exception '%: %', v_line_prefix, sqlerrm;
    end;

    select coalesce(sum(ri.quantity), 0)::integer
    into v_already_returned
    from public.return_items ri
    where ri.business_id = p_business_id
      and ri.origin_transaction_id = v_origin_tx_id;

    select coalesce(sum((prev.value->>'quantity')::integer), 0)::integer
    into v_prior_in_request
    from jsonb_array_elements(p_normalized_items) with ordinality as prev(value, ord)
    where prev.ord < v_line_number
      and prev.value ? 'origin_transaction_id'
      and (prev.value->>'origin_transaction_id')::uuid = v_origin_tx_id;

    v_available := greatest(v_origin_tx.quantity - v_already_returned - v_prior_in_request, 0);

    if v_quantity > v_available then
      raise exception '%: La cantidad devuelta excede las unidades disponibles de la entrega de origen (disponibles: %).',
        v_line_prefix,
        v_available;
    end if;
  end loop;
end;
$$;


ALTER FUNCTION "returns"."lock_and_validate_origins"("p_business_id" "uuid", "p_normalized_items" "jsonb", "p_origin_transaction_ids" "uuid"[], "p_line_label" "text", "p_allow_collected_cashea" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "returns"."validate_return_lines"("p_items" "jsonb", "p_empty_message" "text", "p_line_label" "text", "p_total_label" "text") RETURNS TABLE("normalized_items" "jsonb", "line_totals_usd" numeric[], "product_ids" "uuid"[], "total_usd" numeric)
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
declare
  v_item jsonb;
  v_line_number integer;
  v_product_id uuid;
  v_quantity integer;
  v_price_usd numeric(12,2);
  v_line_total_usd numeric(12,2);
  v_normalized jsonb := '[]'::jsonb;
  v_totals numeric[] := '{}'::numeric[];
  v_product_ids uuid[] := '{}'::uuid[];
  v_sum_usd numeric := 0;
begin
  if p_items is null
     or jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception '%', p_empty_message;
  end if;

  for v_item, v_line_number in
    select value, ordinality::integer
    from jsonb_array_elements(p_items) with ordinality
  loop
    begin
      if jsonb_typeof(v_item) is distinct from 'object' then
        raise exception 'Cada renglón debe ser un objeto válido.';
      end if;

      if v_item - array['product_id', 'quantity', 'price_usd'] <> '{}'::jsonb then
        raise exception 'El renglón contiene campos no admitidos.';
      end if;

      if jsonb_typeof(v_item->'product_id') is distinct from 'string' then
        raise exception 'El producto es requerido.';
      end if;
      v_product_id := (v_item->>'product_id')::uuid;

      if jsonb_typeof(v_item->'quantity') is distinct from 'number'
         or v_item->>'quantity' !~ '^[1-9][0-9]*$' then
        raise exception 'La cantidad debe ser un entero positivo.';
      end if;
      v_quantity := (v_item->>'quantity')::integer;

      if jsonb_typeof(v_item->'price_usd') is distinct from 'number' then
        raise exception 'El precio unitario es requerido.';
      end if;
      v_price_usd := private.validate_money_amount((v_item->>'price_usd')::numeric, 'El precio unitario');
      if v_price_usd <= 0 then
        raise exception 'El precio unitario debe ser mayor a 0.';
      end if;
      if v_price_usd >= 10000000000 then
        raise exception 'El precio unitario excede el máximo permitido.';
      end if;

      v_line_total_usd := private.validate_money_amount(v_price_usd * v_quantity, 'El importe del renglón');
      if v_line_total_usd >= 10000000000 then
        raise exception 'El importe del renglón excede el máximo permitido.';
      end if;
    exception
      when raise_exception or invalid_parameter_value then
        raise exception 'Renglón % %: %', v_line_number, p_line_label, sqlerrm;
      when data_exception then
        raise exception 'Renglón % %: Revisa el formato y los límites de los datos.', v_line_number, p_line_label;
    end;

    v_sum_usd := private.validate_money_amount(v_sum_usd + v_line_total_usd, p_total_label);
    if v_sum_usd >= 10000000000 then
      raise exception '% excede el máximo permitido.', p_total_label;
    end if;

    v_product_ids := array_append(v_product_ids, v_product_id);
    v_totals := array_append(v_totals, v_line_total_usd);
    v_normalized := v_normalized || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product_id,
        'quantity', v_quantity,
        'price_usd', v_price_usd
      )
    );
  end loop;

  return query select v_normalized, v_totals, v_product_ids, v_sum_usd::numeric(12,2);
end;
$_$;


ALTER FUNCTION "returns"."validate_return_lines"("p_items" "jsonb", "p_empty_message" "text", "p_line_label" "text", "p_total_label" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "returns"."validate_returned_lines"("p_business_id" "uuid", "p_items" "jsonb", "p_empty_message" "text", "p_line_label" "text", "p_total_label" "text", "p_allow_collected_cashea" boolean) RETURNS TABLE("normalized_items" "jsonb", "line_totals_usd" numeric[], "product_ids" "uuid"[], "origin_transaction_ids" "uuid"[], "total_usd" numeric, "origin_sale_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_item jsonb;
  v_line_number integer;
  v_line_prefix text;
  v_product_id uuid;
  v_quantity integer;
  v_price_usd numeric(12,2);
  v_has_price boolean;
  v_origin_tx_id uuid;
  v_origin_tx public.transactions%rowtype;
  v_line_total_usd numeric(12,2);
  v_normalized jsonb := '[]'::jsonb;
  v_normalized_line jsonb;
  v_totals numeric[] := '{}'::numeric[];
  v_product_ids uuid[] := '{}'::uuid[];
  v_origin_tx_ids uuid[] := '{}'::uuid[];
  v_sum_usd numeric := 0;
  v_all_from_single_sale boolean := true;
  v_candidate_sale_id uuid := null;
begin
  if p_items is null
     or jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception '%', p_empty_message;
  end if;

  for v_item, v_line_number in
    select value, ordinality::integer
    from jsonb_array_elements(p_items) with ordinality
  loop
    v_line_prefix := case
      when nullif(btrim(p_line_label), '') is null then format('Renglón %s', v_line_number)
      else format('Renglón %s %s', v_line_number, btrim(p_line_label))
    end;

    begin
      if jsonb_typeof(v_item) is distinct from 'object' then
        raise exception 'Cada renglón debe ser un objeto válido.';
      end if;

      if v_item - array['product_id', 'quantity', 'price_usd', 'origin_transaction_id'] <> '{}'::jsonb then
        raise exception 'El renglón contiene campos no admitidos.';
      end if;

      if jsonb_typeof(v_item->'product_id') is distinct from 'string' then
        raise exception 'El producto es requerido.';
      end if;
      v_product_id := (v_item->>'product_id')::uuid;

      if jsonb_typeof(v_item->'quantity') is distinct from 'number'
         or v_item->>'quantity' !~ '^[1-9][0-9]*$' then
        raise exception 'La cantidad debe ser un entero positivo.';
      end if;
      v_quantity := (v_item->>'quantity')::integer;

      v_origin_tx_id := null;
      if v_item ? 'origin_transaction_id' and jsonb_typeof(v_item->'origin_transaction_id') is distinct from 'null' then
        if jsonb_typeof(v_item->'origin_transaction_id') is distinct from 'string' then
          raise exception 'La entrega de origen no es válida.';
        end if;
        v_origin_tx_id := (v_item->>'origin_transaction_id')::uuid;
      end if;

      v_has_price := v_item ? 'price_usd' and jsonb_typeof(v_item->'price_usd') is distinct from 'null';
      v_price_usd := null;
      if v_has_price or v_origin_tx_id is null then
        if jsonb_typeof(v_item->'price_usd') is distinct from 'number' then
          raise exception 'El precio unitario es requerido.';
        end if;
        v_price_usd := private.validate_money_amount((v_item->>'price_usd')::numeric, 'El precio unitario');
        if v_price_usd <= 0 then
          raise exception 'El precio unitario debe ser mayor a 0.';
        end if;
        if v_price_usd >= 10000000000 then
          raise exception 'El precio unitario excede el máximo permitido.';
        end if;
      end if;

      if v_origin_tx_id is not null then
        select *
        into v_origin_tx
        from public.transactions t
        where t.business_id = p_business_id
          and t.id = v_origin_tx_id;

        if not found then
          raise exception 'La entrega de origen no existe o pertenece a otro negocio.';
        end if;

        if v_origin_tx.product_id is distinct from v_product_id then
          raise exception 'El producto no coincide con la entrega de origen.';
        end if;

        perform returns.assert_origin_sale_compatible(
          p_business_id,
          v_origin_tx.sale_id,
          p_allow_collected_cashea
        );

        if v_price_usd is null then
          v_price_usd := v_origin_tx.price_usd;
        elsif v_price_usd is distinct from v_origin_tx.price_usd then
          raise exception 'El precio unitario no coincide con la entrega de origen.';
        end if;

        if v_origin_tx.sale_id is null then
          v_all_from_single_sale := false;
        elsif v_candidate_sale_id is null then
          v_candidate_sale_id := v_origin_tx.sale_id;
        elsif v_candidate_sale_id is distinct from v_origin_tx.sale_id then
          v_all_from_single_sale := false;
        end if;

        v_origin_tx_ids := array_append(v_origin_tx_ids, v_origin_tx_id);
      else
        v_all_from_single_sale := false;
      end if;

      v_line_total_usd := private.validate_money_amount(v_price_usd * v_quantity, 'El importe del renglón');
      if v_line_total_usd >= 10000000000 then
        raise exception 'El importe del renglón excede el máximo permitido.';
      end if;
    exception
      when raise_exception or invalid_parameter_value then
        raise exception '%: %', v_line_prefix, sqlerrm;
      when data_exception then
        raise exception '%: Revisa el formato y los límites de los datos.', v_line_prefix;
    end;

    v_sum_usd := private.validate_money_amount(v_sum_usd + v_line_total_usd, p_total_label);
    if v_sum_usd >= 10000000000 then
      raise exception '% excede el máximo permitido.', p_total_label;
    end if;

    v_product_ids := array_append(v_product_ids, v_product_id);
    v_totals := array_append(v_totals, v_line_total_usd);

    v_normalized_line := jsonb_build_object(
      'product_id', v_product_id,
      'quantity', v_quantity,
      'price_usd', v_price_usd
    );
    if v_origin_tx_id is not null then
      v_normalized_line := v_normalized_line || jsonb_build_object('origin_transaction_id', v_origin_tx_id);
    end if;

    v_normalized := v_normalized || jsonb_build_array(v_normalized_line);
  end loop;

  return query
  select
    v_normalized,
    v_totals,
    v_product_ids,
    v_origin_tx_ids,
    v_sum_usd::numeric(12,2),
    case when v_all_from_single_sale then v_candidate_sale_id else null end;
end;
$_$;


ALTER FUNCTION "returns"."validate_returned_lines"("p_business_id" "uuid", "p_items" "jsonb", "p_empty_message" "text", "p_line_label" "text", "p_total_label" "text", "p_allow_collected_cashea" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "sales"."cashea_sale_receipt"("p_business_id" "uuid", "p_sale_id" "uuid") RETURNS TABLE("sale_id" "uuid", "business_id" "uuid", "user_id" "uuid", "date" "date", "time" time without time zone, "created_at" timestamp with time zone, "exchange_rate" numeric, "products_total_usd" numeric, "products_total_ves" numeric, "surcharge_usd" numeric, "surcharge_ves" numeric, "total_usd" numeric, "total_ves" numeric, "lines" "jsonb", "cashea_order" "jsonb")
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  select
    r.sale_id,
    r.business_id,
    r.user_id,
    r.date,
    r."time",
    r.created_at,
    r.exchange_rate,
    r.products_total_usd,
    r.products_total_ves,
    r.surcharge_usd,
    r.surcharge_ves,
    r.total_usd,
    r.total_ves,
    r.lines,
    jsonb_build_object(
      'id', co.id,
      'order_number', co.order_number,
      'invoice_number', co.invoice_number,
      'status', co.status,
      'total_usd', co.total_usd,
      'paid_today_usd', co.paid_today_usd,
      'paid_today_ves', ves.paid_today_ves,
      'financed_usd', co.financed_usd,
      'coupon_usd', co.coupon_usd,
      'initial_coupon_usd', co.initial_coupon_usd,
      'receivable_usd', (co.financed_usd + co.initial_coupon_usd)::numeric(12,2),
      'receivable_ves', ves.receivable_ves,
      'expected_net_usd', co.expected_net_usd,
      'exchange_rate', co.exchange_rate,
      'is_squared', ves.is_squared
    ) as cashea_order
  from sales.sale_receipt(p_business_id, p_sale_id) r
  join lateral (
    select o.*
    from public.cashea_orders o
    where o.business_id = r.business_id
      and o.sale_id = r.sale_id
      and o.attached_at is null
    order by
      case when o.status <> 'voided'::public.cashea_order_status then 0 else 1 end,
      o.created_at asc,
      o.id asc
    limit 1
  ) co on true
  cross join lateral cashea.order_ves_breakdown(
    co.total_usd,
    co.paid_today_usd,
    (co.financed_usd + co.initial_coupon_usd)::numeric(12,2),
    co.exchange_rate,
    r.total_usd
  ) ves;
$$;


ALTER FUNCTION "sales"."cashea_sale_receipt"("p_business_id" "uuid", "p_sale_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "sales"."confirm_cashea_sale"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb", "p_surcharge_usd" numeric DEFAULT 0) RETURNS TABLE("sale_id" "uuid", "business_id" "uuid", "user_id" "uuid", "date" "date", "time" time without time zone, "created_at" timestamp with time zone, "exchange_rate" numeric, "products_total_usd" numeric, "products_total_ves" numeric, "surcharge_usd" numeric, "surcharge_ves" numeric, "total_usd" numeric, "total_ves" numeric, "lines" "jsonb", "cashea_order" "jsonb")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_actor uuid := (select auth.uid());
  v_exchange_rate numeric(12,4);
  v_surcharge_usd numeric(12,2);
  v_surcharge_ves numeric(12,2);
  v_line jsonb;
  v_number integer;
  v_product_id uuid;
  v_quantity integer;
  v_price_usd numeric(12,2);
  v_line_total_usd numeric(12,2);
  v_products_total_usd numeric := 0;
  v_sale_total_usd numeric(12,2);
  v_product_ids uuid[] := '{}';
  v_quantities integer[] := '{}';
  v_prices_usd numeric(12,2)[] := '{}';
  v_line_totals_usd numeric[] := '{}';
  v_normalized_lines jsonb := '[]'::jsonb;
  v_normalized_cashea jsonb;
  v_request_payload jsonb;
  v_request sales.sale_requests%rowtype;
  v_distinct_product_ids uuid[];
  v_locked_count integer;
  v_alloc_inputs numeric[];
  v_alloc_ves numeric[];
  v_line_count integer;
  v_now timestamptz;
  v_date date;
  v_time time without time zone;
  v_sale_id uuid;
  v_idx integer;
  v_price_ves numeric(12,2);
begin
  perform private.require_business_permission(p_business_id, 'operations.use');

  if p_request_id is null then
    raise exception 'Falta la clave de confirmación de la Venta.';
  end if;

  if jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'La Venta debe contener una lista de Renglones';
  end if;

  if jsonb_array_length(p_lines) = 0 then
    raise exception 'La Venta debe contener al menos un Renglón';
  end if;

  if p_cashea is null or jsonb_typeof(p_cashea) is distinct from 'object' then
    raise exception 'Los datos de la Orden Cashea son requeridos';
  end if;

  if p_cashea - array[
    'order_number',
    'invoice_number',
    'total_usd',
    'paid_today_usd',
    'financed_usd',
    'coupon_usd',
    'initial_coupon_usd'
  ] <> '{}' then
    raise exception 'La Orden Cashea contiene campos no admitidos.';
  end if;

  v_exchange_rate := private.validate_exchange_rate(p_exchange_rate);
  v_surcharge_usd := private.validate_money_amount(coalesce(p_surcharge_usd, 0), 'El recargo en USD');
  if v_surcharge_usd < 0 then
    raise exception 'El recargo en USD no puede ser negativo';
  end if;

  perform private.validate_cashea_order_input(p_cashea);

  v_normalized_cashea := jsonb_build_object(
    'order_number', btrim(p_cashea->>'order_number'),
    'invoice_number', btrim(p_cashea->>'invoice_number'),
    'total_usd', round((p_cashea->>'total_usd')::numeric, 2),
    'paid_today_usd', round((p_cashea->>'paid_today_usd')::numeric, 2),
    'financed_usd', round((p_cashea->>'financed_usd')::numeric, 2),
    'coupon_usd', round(coalesce((p_cashea->>'coupon_usd')::numeric, 0), 2),
    'initial_coupon_usd', round(coalesce((p_cashea->>'initial_coupon_usd')::numeric, 0), 2)
  );

  for v_line, v_number in
    select value, ordinality::integer
    from jsonb_array_elements(p_lines) with ordinality
  loop
    begin
      if jsonb_typeof(v_line) is distinct from 'object'
         or v_line - array['product_id', 'quantity', 'price_usd'] <> '{}' then
        raise exception 'El Renglón contiene campos no admitidos.';
      end if;

      if jsonb_typeof(v_line->'product_id') is distinct from 'string'
         or btrim(v_line->>'product_id') = '' then
        raise exception 'Falta el Producto del Renglón.';
      end if;
      v_product_id := (v_line->>'product_id')::uuid;

      if jsonb_typeof(v_line->'quantity') is distinct from 'number'
         or v_line->>'quantity' !~ '^[1-9][0-9]*$' then
        raise exception 'La cantidad debe ser un entero positivo.';
      end if;
      v_quantity := (v_line->>'quantity')::integer;

      if jsonb_typeof(v_line->'price_usd') is distinct from 'number' then
        raise exception 'El precio en USD es requerido.';
      end if;
      v_price_usd := private.validate_money_amount((v_line->>'price_usd')::numeric, 'El precio en USD');
      if v_price_usd <= 0 then
        raise exception 'El precio en USD debe ser mayor a 0.';
      end if;

      v_line_total_usd := private.validate_money_amount(
        private.round_money(v_price_usd * v_quantity),
        'El subtotal del Renglón en USD'
      );
    exception
      when raise_exception or invalid_parameter_value then
        raise exception 'Renglón %: %', v_number, sqlerrm;
      when data_exception then
        raise exception 'Renglón %: Revisa el formato y los límites de los datos.', v_number;
    end;

    v_products_total_usd := v_products_total_usd + v_line_total_usd;
    v_product_ids := array_append(v_product_ids, v_product_id);
    v_quantities := array_append(v_quantities, v_quantity);
    v_prices_usd := array_append(v_prices_usd, v_price_usd);
    v_line_totals_usd := array_append(v_line_totals_usd, v_line_total_usd);
    v_normalized_lines := v_normalized_lines || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product_id,
        'quantity', v_quantity,
        'price_usd', v_price_usd
      )
    );
  end loop;

  v_sale_total_usd := private.validate_money_amount(
    v_products_total_usd + v_surcharge_usd,
    'El total de la Venta'
  );

  perform private.validate_cashea_receivable_cap(
    (v_normalized_cashea->>'financed_usd')::numeric,
    (v_normalized_cashea->>'initial_coupon_usd')::numeric,
    v_sale_total_usd
  );

  v_request_payload := jsonb_build_object(
    'kind', 'cashea',
    'exchange_rate', v_exchange_rate,
    'surcharge_usd', v_surcharge_usd,
    'lines', v_normalized_lines,
    'cashea', v_normalized_cashea
  );

  insert into sales.sale_requests (business_id, user_id, request_id, request_payload)
  values (p_business_id, v_actor, p_request_id, v_request_payload)
  on conflict on constraint sale_requests_pkey do nothing
  returning * into v_request;

  if not found then
    select r.* into strict v_request
    from sales.sale_requests r
    where r.business_id = p_business_id
      and r.user_id = v_actor
      and r.request_id = p_request_id;

    if v_request.request_payload is distinct from v_request_payload then
      raise exception 'La clave de confirmación ya se usó con otra Venta.';
    end if;

    return query select * from sales.cashea_sale_receipt(p_business_id, v_request.sale_id);
    return;
  end if;

  select array_agg(distinct id order by id)
  into v_distinct_product_ids
  from unnest(v_product_ids) as u(id);

  select count(*)
  into v_locked_count
  from (
    select p.id
    from public.products p
    where p.business_id = p_business_id
      and p.id = any(v_distinct_product_ids)
    order by p.id
    for update
  ) locked_products;

  if v_locked_count <> cardinality(v_distinct_product_ids) then
    raise exception 'Producto inexistente o perteneciente a otro negocio';
  end if;

  v_line_count := cardinality(v_product_ids);
  v_alloc_inputs := case
    when v_surcharge_usd > 0 then v_line_totals_usd || array[v_surcharge_usd]
    else v_line_totals_usd
  end;
  v_alloc_ves := private.allocate_ves_amounts(v_alloc_inputs, v_exchange_rate);
  v_surcharge_ves := case
    when v_surcharge_usd > 0 then v_alloc_ves[v_line_count + 1]
    else 0::numeric(12,2)
  end;

  v_now := now();
  v_date := (v_now at time zone 'America/Caracas')::date;
  v_time := (v_now at time zone 'America/Caracas')::time;

  insert into public.sales (
    business_id,
    user_id,
    date,
    time,
    created_at,
    exchange_rate,
    surcharge_usd,
    surcharge_ves
  ) values (
    p_business_id,
    v_actor,
    v_date,
    v_time,
    v_now,
    v_exchange_rate,
    v_surcharge_usd,
    v_surcharge_ves
  )
  returning id into v_sale_id;

  update sales.sale_requests r
  set sale_id = v_sale_id
  where r.business_id = p_business_id
    and r.user_id = v_actor
    and r.request_id = p_request_id;

  for v_idx in 1..v_line_count loop
    v_price_ves := private.usd_to_ves(v_prices_usd[v_idx], v_exchange_rate);

    insert into public.transactions (
      business_id,
      sale_id,
      line_number,
      product_id,
      quantity,
      price_usd,
      price_ves,
      total_ves,
      exchange_rate,
      user_id,
      date,
      time,
      created_at
    ) values (
      p_business_id,
      v_sale_id,
      v_idx,
      v_product_ids[v_idx],
      v_quantities[v_idx],
      v_prices_usd[v_idx],
      v_price_ves,
      v_alloc_ves[v_idx],
      v_exchange_rate,
      v_actor,
      v_date,
      v_time,
      v_now
    );
  end loop;

  perform cashea.create_order_for_sale(p_business_id, v_sale_id, v_normalized_cashea);

  return query select * from sales.cashea_sale_receipt(p_business_id, v_sale_id);
end;
$_$;


ALTER FUNCTION "sales"."confirm_cashea_sale"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb", "p_surcharge_usd" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "sales"."confirm_sale"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb", "p_exchange_rate" numeric, "p_surcharge_usd" numeric DEFAULT 0) RETURNS TABLE("sale_id" "uuid", "business_id" "uuid", "user_id" "uuid", "date" "date", "time" time without time zone, "created_at" timestamp with time zone, "exchange_rate" numeric, "products_total_usd" numeric, "products_total_ves" numeric, "surcharge_usd" numeric, "surcharge_ves" numeric, "total_usd" numeric, "total_ves" numeric, "lines" "jsonb")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_actor uuid := (select auth.uid());
  v_exchange_rate numeric(12,4);
  v_surcharge_usd numeric(12,2);
  v_surcharge_ves numeric(12,2);
  v_line jsonb;
  v_number integer;
  v_product_id uuid;
  v_quantity integer;
  v_price_usd numeric(12,2);
  v_line_total_usd numeric(12,2);
  v_product_ids uuid[] := '{}';
  v_quantities integer[] := '{}';
  v_prices_usd numeric(12,2)[] := '{}';
  v_line_totals_usd numeric[] := '{}';
  v_normalized_lines jsonb := '[]'::jsonb;
  v_request_payload jsonb;
  v_request sales.sale_requests%rowtype;
  v_distinct_product_ids uuid[];
  v_locked_count integer;
  v_alloc_inputs numeric[];
  v_alloc_ves numeric[];
  v_line_count integer;
  v_now timestamptz;
  v_date date;
  v_time time without time zone;
  v_sale_id uuid;
  v_idx integer;
  v_price_ves numeric(12,2);
begin
  perform private.require_business_permission(p_business_id, 'operations.use');

  if p_request_id is null then
    raise exception 'Falta la clave de confirmación de la Venta.';
  end if;

  if jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'La Venta debe contener una lista de Renglones';
  end if;

  if jsonb_array_length(p_lines) = 0 then
    raise exception 'La Venta debe contener al menos un Renglón';
  end if;

  v_exchange_rate := private.validate_exchange_rate(p_exchange_rate);
  v_surcharge_usd := private.validate_money_amount(coalesce(p_surcharge_usd, 0), 'El recargo en USD');
  if v_surcharge_usd < 0 then
    raise exception 'El recargo en USD no puede ser negativo';
  end if;

  for v_line, v_number in
    select value, ordinality::integer
    from jsonb_array_elements(p_lines) with ordinality
  loop
    begin
      if jsonb_typeof(v_line) is distinct from 'object'
         or v_line - array['product_id', 'quantity', 'price_usd'] <> '{}' then
        raise exception 'El Renglón contiene campos no admitidos.';
      end if;

      if jsonb_typeof(v_line->'product_id') is distinct from 'string'
         or btrim(v_line->>'product_id') = '' then
        raise exception 'Falta el Producto del Renglón.';
      end if;
      v_product_id := (v_line->>'product_id')::uuid;

      if jsonb_typeof(v_line->'quantity') is distinct from 'number'
         or v_line->>'quantity' !~ '^[1-9][0-9]*$' then
        raise exception 'La cantidad debe ser un entero positivo.';
      end if;
      v_quantity := (v_line->>'quantity')::integer;

      if jsonb_typeof(v_line->'price_usd') is distinct from 'number' then
        raise exception 'El precio en USD es requerido.';
      end if;
      v_price_usd := private.validate_money_amount((v_line->>'price_usd')::numeric, 'El precio en USD');
      if v_price_usd <= 0 then
        raise exception 'El precio en USD debe ser mayor a 0.';
      end if;

      v_line_total_usd := private.validate_money_amount(
        private.round_money(v_price_usd * v_quantity),
        'El subtotal del Renglón en USD'
      );
    exception
      when raise_exception or invalid_parameter_value then
        raise exception 'Renglón %: %', v_number, sqlerrm;
      when data_exception then
        raise exception 'Renglón %: Revisa el formato y los límites de los datos.', v_number;
    end;

    v_product_ids := array_append(v_product_ids, v_product_id);
    v_quantities := array_append(v_quantities, v_quantity);
    v_prices_usd := array_append(v_prices_usd, v_price_usd);
    v_line_totals_usd := array_append(v_line_totals_usd, v_line_total_usd);
    v_normalized_lines := v_normalized_lines || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product_id,
        'quantity', v_quantity,
        'price_usd', v_price_usd
      )
    );
  end loop;

  v_request_payload := jsonb_build_object(
    'exchange_rate', v_exchange_rate,
    'surcharge_usd', v_surcharge_usd,
    'lines', v_normalized_lines
  );

  insert into sales.sale_requests (business_id, user_id, request_id, request_payload)
  values (p_business_id, v_actor, p_request_id, v_request_payload)
  on conflict on constraint sale_requests_pkey do nothing
  returning * into v_request;

  if not found then
    select r.* into strict v_request
    from sales.sale_requests r
    where r.business_id = p_business_id
      and r.user_id = v_actor
      and r.request_id = p_request_id;

    if v_request.request_payload is distinct from v_request_payload then
      raise exception 'La clave de confirmación ya se usó con otra Venta.';
    end if;

    return query select * from sales.sale_receipt(p_business_id, v_request.sale_id);
    return;
  end if;

  select array_agg(distinct id order by id)
  into v_distinct_product_ids
  from unnest(v_product_ids) as u(id);

  select count(*)
  into v_locked_count
  from (
    select p.id
    from public.products p
    where p.business_id = p_business_id
      and p.id = any(v_distinct_product_ids)
    order by p.id
    for update
  ) locked_products;

  if v_locked_count <> cardinality(v_distinct_product_ids) then
    raise exception 'Producto inexistente o perteneciente a otro negocio';
  end if;

  v_line_count := cardinality(v_product_ids);
  v_alloc_inputs := case
    when v_surcharge_usd > 0 then v_line_totals_usd || array[v_surcharge_usd]
    else v_line_totals_usd
  end;
  v_alloc_ves := private.allocate_ves_amounts(v_alloc_inputs, v_exchange_rate);
  v_surcharge_ves := case
    when v_surcharge_usd > 0 then v_alloc_ves[v_line_count + 1]
    else 0::numeric(12,2)
  end;

  v_now := now();
  v_date := (v_now at time zone 'America/Caracas')::date;
  v_time := (v_now at time zone 'America/Caracas')::time;

  insert into public.sales (
    business_id,
    user_id,
    date,
    time,
    created_at,
    exchange_rate,
    surcharge_usd,
    surcharge_ves
  ) values (
    p_business_id,
    v_actor,
    v_date,
    v_time,
    v_now,
    v_exchange_rate,
    v_surcharge_usd,
    v_surcharge_ves
  )
  returning id into v_sale_id;

  update sales.sale_requests r
  set sale_id = v_sale_id
  where r.business_id = p_business_id
    and r.user_id = v_actor
    and r.request_id = p_request_id;

  for v_idx in 1..v_line_count loop
    v_price_ves := private.usd_to_ves(v_prices_usd[v_idx], v_exchange_rate);

    insert into public.transactions (
      business_id,
      sale_id,
      line_number,
      product_id,
      quantity,
      price_usd,
      price_ves,
      total_ves,
      exchange_rate,
      user_id,
      date,
      time,
      created_at
    ) values (
      p_business_id,
      v_sale_id,
      v_idx,
      v_product_ids[v_idx],
      v_quantities[v_idx],
      v_prices_usd[v_idx],
      v_price_ves,
      v_alloc_ves[v_idx],
      v_exchange_rate,
      v_actor,
      v_date,
      v_time,
      v_now
    );
  end loop;

  return query select * from sales.sale_receipt(p_business_id, v_sale_id);
end;
$_$;


ALTER FUNCTION "sales"."confirm_sale"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb", "p_exchange_rate" numeric, "p_surcharge_usd" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "sales"."default_transaction_total_ves"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if new.total_ves is null then
    new.total_ves := round(new.price_ves * new.quantity, 2);
  end if;
  return new;
end;
$$;


ALTER FUNCTION "sales"."default_transaction_total_ves"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "sales"."sale_receipt"("p_business_id" "uuid", "p_sale_id" "uuid") RETURNS TABLE("sale_id" "uuid", "business_id" "uuid", "user_id" "uuid", "date" "date", "time" time without time zone, "created_at" timestamp with time zone, "exchange_rate" numeric, "products_total_usd" numeric, "products_total_ves" numeric, "surcharge_usd" numeric, "surcharge_ves" numeric, "total_usd" numeric, "total_ves" numeric, "lines" "jsonb")
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  select
    s.id as sale_id,
    s.business_id,
    s.user_id,
    s.date,
    s.time,
    s.created_at,
    coalesce(s.exchange_rate, agg.exchange_rate) as exchange_rate,
    agg.products_total_usd::numeric(12,2),
    agg.products_total_ves::numeric(12,2),
    s.surcharge_usd,
    s.surcharge_ves,
    (agg.products_total_usd + s.surcharge_usd)::numeric(12,2) as total_usd,
    (agg.products_total_ves + s.surcharge_ves)::numeric(12,2) as total_ves,
    agg.lines
  from public.sales s
  join lateral (
    select
      min(t.exchange_rate)::numeric(12,4) as exchange_rate,
      sum(t.total_usd) as products_total_usd,
      sum(t.total_ves) as products_total_ves,
      jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'line_number', t.line_number,
          'product_id', t.product_id,
          'product_code', t.product_code,
          'product_description', t.product_description,
          'quantity', t.quantity,
          'price_usd', t.price_usd,
          'price_ves', t.price_ves,
          'total_usd', t.total_usd,
          'total_ves', t.total_ves
        )
        order by coalesce(t.line_number, 2147483647), t.created_at, t.id
      ) as lines
    from public.transactions t
    where t.business_id = s.business_id
      and t.sale_id = s.id
      and t.return_id is null
  ) agg on true
  where s.business_id = p_business_id
    and s.id = p_sale_id;
$$;


ALTER FUNCTION "sales"."sale_receipt"("p_business_id" "uuid", "p_sale_id" "uuid") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."businesses" (
    "id" "uuid" NOT NULL,
    "name" character varying(120) NOT NULL,
    "slug" character varying(80) NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."businesses" OWNER TO "postgres";


CREATE OR REPLACE VIEW "api"."accessible_businesses" WITH ("security_invoker"='true') AS
 SELECT "id",
    "name",
    "slug",
    "is_active",
    "created_at",
    "updated_at"
   FROM "public"."businesses";


ALTER VIEW "api"."accessible_businesses" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."returns" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "type" "public"."return_types" NOT NULL,
    "credit_usd" numeric(12,2) NOT NULL,
    "credit_ves" numeric(12,2) NOT NULL,
    "difference_usd" numeric(12,2) DEFAULT 0 NOT NULL,
    "difference_ves" numeric(12,2) DEFAULT 0 NOT NULL,
    "exchange_rate" numeric(12,4) NOT NULL,
    "user_id" "uuid" NOT NULL,
    "date" "date" DEFAULT (("now"() AT TIME ZONE 'America/Caracas'::"text"))::"date" NOT NULL,
    "time" time without time zone DEFAULT (("now"() AT TIME ZONE 'America/Caracas'::"text"))::time without time zone NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "notes" "text",
    "business_id" "uuid" NOT NULL,
    "origin_sale_id" "uuid",
    "origin_cashea_order_id" "uuid",
    "replacement_sale_id" "uuid",
    CONSTRAINT "returns_credit_usd_check" CHECK (("credit_usd" >= (0)::numeric)),
    CONSTRAINT "returns_credit_ves_check" CHECK (("credit_ves" >= (0)::numeric)),
    CONSTRAINT "returns_exchange_rate_check" CHECK (("exchange_rate" > (0)::numeric)),
    CONSTRAINT "returns_origin_cashea_order_requires_sale_check" CHECK ((("origin_cashea_order_id" IS NULL) OR ("origin_sale_id" IS NOT NULL))),
    CONSTRAINT "returns_replacement_sale_check" CHECK ((("replacement_sale_id" IS NULL) OR (("origin_cashea_order_id" IS NOT NULL) AND ("replacement_sale_id" <> "origin_sale_id"))))
);


ALTER TABLE "public"."returns" OWNER TO "postgres";


COMMENT ON COLUMN "public"."returns"."origin_sale_id" IS 'Venta original a la que corresponde esta Devolución o Cambio (opcional; ADR 0003).';



COMMENT ON COLUMN "public"."returns"."origin_cashea_order_id" IS 'Orden Cashea anulada por devolución del cliente enlazada a esta Devolución (opcional; ADR 0003).';



COMMENT ON COLUMN "public"."returns"."replacement_sale_id" IS 'Nueva Venta o Venta Cashea de reemplazo creada atómicamente junto a esta Devolución (opcional; ADR 0003).';



CREATE TABLE IF NOT EXISTS "public"."sales" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "business_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "date" "date" DEFAULT (("now"() AT TIME ZONE 'America/Caracas'::"text"))::"date" NOT NULL,
    "time" time without time zone DEFAULT (("now"() AT TIME ZONE 'America/Caracas'::"text"))::time without time zone NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "exchange_rate" numeric(12,4),
    "surcharge_usd" numeric(12,2) DEFAULT 0 NOT NULL,
    "surcharge_ves" numeric(12,2) DEFAULT 0 NOT NULL,
    CONSTRAINT "sales_exchange_rate_check" CHECK ((("exchange_rate" IS NULL) OR ("exchange_rate" > (0)::numeric))),
    CONSTRAINT "sales_surcharge_consistency_check" CHECK (((("surcharge_usd" = (0)::numeric) AND ("surcharge_ves" = (0)::numeric)) OR ("surcharge_usd" > (0)::numeric))),
    CONSTRAINT "sales_surcharge_usd_check" CHECK ((("surcharge_usd" >= (0)::numeric) AND ("surcharge_usd" = "round"("surcharge_usd", 2)))),
    CONSTRAINT "sales_surcharge_ves_check" CHECK ((("surcharge_ves" >= (0)::numeric) AND ("surcharge_ves" = "round"("surcharge_ves", 2))))
);


ALTER TABLE "public"."sales" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."transactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "product_id" "uuid" NOT NULL,
    "quantity" integer NOT NULL,
    "price_usd" numeric(12,2) NOT NULL,
    "price_ves" numeric(12,2) NOT NULL,
    "exchange_rate" numeric(12,4) NOT NULL,
    "user_id" "uuid" NOT NULL,
    "date" "date" DEFAULT (("now"() AT TIME ZONE 'America/Caracas'::"text"))::"date" NOT NULL,
    "time" time without time zone DEFAULT (("now"() AT TIME ZONE 'America/Caracas'::"text"))::time without time zone NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "total_usd" numeric(12,2) GENERATED ALWAYS AS (("price_usd" * ("quantity")::numeric)) STORED,
    "total_ves" numeric(12,2) NOT NULL,
    "return_id" "uuid",
    "business_id" "uuid" NOT NULL,
    "sale_id" "uuid",
    "product_code" "text",
    "product_description" "text",
    "line_number" integer,
    CONSTRAINT "transactions_exchange_rate_check" CHECK (("exchange_rate" > (0)::numeric)),
    CONSTRAINT "transactions_line_number_check" CHECK ((("line_number" IS NULL) OR ("line_number" > 0))),
    CONSTRAINT "transactions_price_usd_check" CHECK (("price_usd" > (0)::numeric)),
    CONSTRAINT "transactions_price_ves_check" CHECK (("price_ves" > (0)::numeric)),
    CONSTRAINT "transactions_quantity_check" CHECK (("quantity" > 0)),
    CONSTRAINT "transactions_sale_or_return_check" CHECK ((("sale_id" IS NULL) OR ("return_id" IS NULL))),
    CONSTRAINT "transactions_total_ves_check" CHECK ((("total_ves" >= (0)::numeric) AND ("total_ves" = "round"("total_ves", 2))))
);


ALTER TABLE "public"."transactions" OWNER TO "postgres";


CREATE OR REPLACE VIEW "sales"."billed_operations" WITH ("security_invoker"='true') AS
 SELECT ('sale:'::"text" || ("s"."id")::"text") AS "id",
    "s"."business_id",
    'sale'::"text" AS "operation_kind",
    true AS "counts_as_sale",
    (EXISTS ( SELECT 1
           FROM "public"."returns" "rr"
          WHERE (("rr"."business_id" = "s"."business_id") AND ("rr"."replacement_sale_id" = "s"."id")))) AS "is_replacement_sale",
    "s"."id" AS "sale_id",
    NULL::"uuid" AS "return_id",
    "s"."user_id",
    "s"."date",
    "s"."time",
    "s"."created_at",
    COALESCE("s"."exchange_rate", "agg"."exchange_rate") AS "exchange_rate",
    "agg"."line_count",
    "agg"."units",
    ("agg"."products_total_usd" + "s"."surcharge_usd") AS "total_usd",
    ("agg"."products_total_ves" + "s"."surcharge_ves") AS "total_ves",
    "agg"."products_total_usd",
    "agg"."products_total_ves",
    "s"."surcharge_usd",
    "s"."surcharge_ves"
   FROM ("public"."sales" "s"
     JOIN LATERAL ( SELECT ("min"("t"."exchange_rate"))::numeric(12,4) AS "exchange_rate",
            ("count"(*))::integer AS "line_count",
            ("sum"("t"."quantity"))::integer AS "units",
            "sum"("t"."total_usd") AS "products_total_usd",
            "sum"("t"."total_ves") AS "products_total_ves"
           FROM "public"."transactions" "t"
          WHERE (("t"."business_id" = "s"."business_id") AND ("t"."sale_id" = "s"."id") AND ("t"."return_id" IS NULL))
         HAVING ("count"(*) > 0)) "agg" ON (true))
UNION ALL
 SELECT ('legacy:'::"text" || ("t"."id")::"text") AS "id",
    "t"."business_id",
    'legacy_sale'::"text" AS "operation_kind",
    true AS "counts_as_sale",
    false AS "is_replacement_sale",
    NULL::"uuid" AS "sale_id",
    NULL::"uuid" AS "return_id",
    "t"."user_id",
    "t"."date",
    "t"."time",
    "t"."created_at",
    "t"."exchange_rate",
    1 AS "line_count",
    "t"."quantity" AS "units",
    ("t"."total_usd")::numeric AS "total_usd",
    ("t"."total_ves")::numeric AS "total_ves",
    ("t"."total_usd")::numeric AS "products_total_usd",
    ("t"."total_ves")::numeric AS "products_total_ves",
    (0)::numeric(12,2) AS "surcharge_usd",
    (0)::numeric(12,2) AS "surcharge_ves"
   FROM "public"."transactions" "t"
  WHERE (("t"."sale_id" IS NULL) AND ("t"."return_id" IS NULL))
UNION ALL
 SELECT ('exchange:'::"text" || ("r"."id")::"text") AS "id",
    "r"."business_id",
    'exchange'::"text" AS "operation_kind",
    false AS "counts_as_sale",
    false AS "is_replacement_sale",
    NULL::"uuid" AS "sale_id",
    "r"."id" AS "return_id",
    "r"."user_id",
    "r"."date",
    "r"."time",
    "r"."created_at",
    "r"."exchange_rate",
    "agg"."line_count",
    "agg"."units",
    "agg"."products_total_usd" AS "total_usd",
    "agg"."products_total_ves" AS "total_ves",
    "agg"."products_total_usd",
    "agg"."products_total_ves",
    (0)::numeric(12,2) AS "surcharge_usd",
    (0)::numeric(12,2) AS "surcharge_ves"
   FROM ("public"."returns" "r"
     JOIN LATERAL ( SELECT ("count"(*))::integer AS "line_count",
            ("sum"("t"."quantity"))::integer AS "units",
            "sum"("t"."total_usd") AS "products_total_usd",
            "sum"("t"."total_ves") AS "products_total_ves"
           FROM "public"."transactions" "t"
          WHERE (("t"."business_id" = "r"."business_id") AND ("t"."return_id" = "r"."id") AND ("t"."sale_id" IS NULL))
         HAVING ("count"(*) > 0)) "agg" ON (true));


ALTER VIEW "sales"."billed_operations" OWNER TO "postgres";


CREATE OR REPLACE VIEW "api"."billed_operations" WITH ("security_invoker"='true') AS
 SELECT "id",
    "business_id",
    "operation_kind",
    "counts_as_sale",
    "is_replacement_sale",
    "sale_id",
    "return_id",
    "user_id",
    "date",
    "time",
    "created_at",
    "exchange_rate",
    "line_count",
    "units",
    "total_usd",
    "total_ves",
    "products_total_usd",
    "products_total_ves",
    "surcharge_usd",
    "surcharge_ves"
   FROM "sales"."billed_operations";


ALTER VIEW "api"."billed_operations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cashea_deposits" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "business_id" "uuid" NOT NULL,
    "deposit_date" "date" NOT NULL,
    "received_ves" numeric(14,2) NOT NULL,
    "applied_rate" numeric(12,4),
    "expected_net_usd" numeric(12,2) NOT NULL,
    "implied_rate" numeric(12,4),
    "difference_usd" numeric(12,2),
    "reference" "text",
    "reverted_at" timestamp with time zone,
    "reverted_by" "uuid",
    "revert_note" "text",
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "report_business_id" "uuid",
    "original_net_usd" numeric(12,2),
    "report_adjustments" "jsonb",
    "adjustment_note" "text",
    CONSTRAINT "cashea_deposit_adjustment_check" CHECK (((("original_net_usd" IS NULL) AND ("report_adjustments" IS NULL) AND ("adjustment_note" IS NULL)) OR (("original_net_usd" IS NOT NULL) AND ("report_adjustments" IS NOT NULL) AND ("jsonb_typeof"("report_adjustments") = 'object'::"text") AND ("report_adjustments" <> '{}'::"jsonb") AND ("length"("adjustment_note") <= 500)))),
    CONSTRAINT "cashea_deposits_applied_rate_check" CHECK ((("applied_rate" IS NULL) OR ("applied_rate" > (0)::numeric))),
    CONSTRAINT "cashea_deposits_difference_requires_rate_check" CHECK ((("difference_usd" IS NULL) OR ("applied_rate" IS NOT NULL))),
    CONSTRAINT "cashea_deposits_implied_rate_check" CHECK ((("implied_rate" IS NULL) OR ("implied_rate" > (0)::numeric))),
    CONSTRAINT "cashea_deposits_received_ves_check" CHECK (("received_ves" > (0)::numeric)),
    CONSTRAINT "cashea_deposits_reference_check" CHECK ((("reference" IS NULL) OR (("btrim"("reference") <> ''::"text") AND ("reference" = "btrim"("reference"))))),
    CONSTRAINT "cashea_deposits_report_business_check" CHECK (("report_business_id" <> "business_id")),
    CONSTRAINT "cashea_deposits_revert_check" CHECK (((("reverted_at" IS NULL) AND ("reverted_by" IS NULL) AND ("revert_note" IS NULL)) OR (("reverted_at" IS NOT NULL) AND ("reverted_by" IS NOT NULL) AND ("revert_note" IS NOT NULL) AND ("btrim"("revert_note") <> ''::"text"))))
);


ALTER TABLE "public"."cashea_deposits" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cashea_orders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "business_id" "uuid" NOT NULL,
    "sale_id" "uuid",
    "sale_date" "date" NOT NULL,
    "exchange_rate" numeric(12,4) NOT NULL,
    "order_number" "text" NOT NULL,
    "invoice_number" "text" NOT NULL,
    "total_usd" numeric(12,2) NOT NULL,
    "paid_today_usd" numeric(12,2) NOT NULL,
    "financed_usd" numeric(12,2) NOT NULL,
    "service_fee_pct" numeric(5,2) NOT NULL,
    "advance_fee_pct" numeric(5,2) NOT NULL,
    "expected_net_usd" numeric(12,2) NOT NULL,
    "status" "public"."cashea_order_status" DEFAULT 'pending'::"public"."cashea_order_status" NOT NULL,
    "deposit_id" "uuid",
    "collected_at" timestamp with time zone,
    "voided_at" timestamp with time zone,
    "voided_by" "uuid",
    "void_reason" "public"."cashea_void_reason",
    "void_note" "text",
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "coupon_usd" numeric(12,2) DEFAULT 0 NOT NULL,
    "attached_at" timestamp with time zone,
    "iva_pct" numeric(5,2) DEFAULT 16,
    "islr_pct" numeric(5,2) DEFAULT 2,
    "advance_discount_usd" numeric(12,2) GENERATED ALWAYS AS ("private"."cashea_advance_discount"("financed_usd", "advance_fee_pct")) STORED NOT NULL,
    "initial_coupon_usd" numeric(12,2) DEFAULT 0 NOT NULL,
    "void_exchange_rate" numeric(12,4),
    CONSTRAINT "cashea_orders_amounts_sum_check" CHECK (("abs"(((("paid_today_usd" + "initial_coupon_usd") + "financed_usd") - "total_usd")) <= 0.01)),
    CONSTRAINT "cashea_orders_coupon_usd_check" CHECK (((("coupon_usd" >= (0)::numeric) AND ("coupon_usd" <= "total_usd")) AND ("coupon_usd" = "round"("coupon_usd", 2)))),
    CONSTRAINT "cashea_orders_exchange_rate_check" CHECK (("exchange_rate" > (0)::numeric)),
    CONSTRAINT "cashea_orders_fee_pct_check" CHECK (((("service_fee_pct" >= (0)::numeric) AND ("service_fee_pct" <= (100)::numeric)) AND (("advance_fee_pct" >= (0)::numeric) AND ("advance_fee_pct" <= (100)::numeric)))),
    CONSTRAINT "cashea_orders_financed_usd_check" CHECK (("financed_usd" > (0)::numeric)),
    CONSTRAINT "cashea_orders_initial_coupon_usd_check" CHECK ((("initial_coupon_usd" >= (0)::numeric) AND ("initial_coupon_usd" <= "coupon_usd") AND ("initial_coupon_usd" = "round"("initial_coupon_usd", 2)))),
    CONSTRAINT "cashea_orders_invoice_number_check" CHECK ((("invoice_number" = "btrim"("invoice_number")) AND (("char_length"("invoice_number") >= 1) AND ("char_length"("invoice_number") <= 40)))),
    CONSTRAINT "cashea_orders_islr_pct_check" CHECK ((("islr_pct" >= (0)::numeric) AND ("islr_pct" <= (100)::numeric))),
    CONSTRAINT "cashea_orders_iva_pct_check" CHECK ((("iva_pct" >= (0)::numeric) AND ("iva_pct" <= (100)::numeric))),
    CONSTRAINT "cashea_orders_order_number_check" CHECK ((("order_number" = "btrim"("order_number")) AND (("char_length"("order_number") >= 1) AND ("char_length"("order_number") <= 40)))),
    CONSTRAINT "cashea_orders_paid_today_usd_check" CHECK (("paid_today_usd" >= (0)::numeric)),
    CONSTRAINT "cashea_orders_status_check" CHECK (((("status" = 'pending'::"public"."cashea_order_status") AND ("deposit_id" IS NULL) AND ("collected_at" IS NULL) AND ("voided_at" IS NULL) AND ("voided_by" IS NULL) AND ("void_reason" IS NULL) AND ("void_note" IS NULL)) OR (("status" = 'collected'::"public"."cashea_order_status") AND ("deposit_id" IS NOT NULL) AND ("collected_at" IS NOT NULL) AND ("voided_at" IS NULL) AND ("voided_by" IS NULL) AND ("void_reason" IS NULL) AND ("void_note" IS NULL)) OR (("status" = 'voided'::"public"."cashea_order_status") AND ("deposit_id" IS NULL) AND ("collected_at" IS NULL) AND ("voided_at" IS NOT NULL) AND ("voided_by" IS NOT NULL) AND ("void_reason" IS NOT NULL) AND ("void_note" IS NOT NULL) AND ("btrim"("void_note") <> ''::"text")))),
    CONSTRAINT "cashea_orders_tax_rates_check" CHECK (((("iva_pct" IS NOT NULL) AND ("islr_pct" IS NOT NULL)) OR (("status" <> 'pending'::"public"."cashea_order_status") AND ("iva_pct" IS NULL) AND ("islr_pct" IS NULL)))),
    CONSTRAINT "cashea_orders_total_usd_check" CHECK (("total_usd" > (0)::numeric)),
    CONSTRAINT "cashea_orders_void_exchange_rate_check" CHECK ((("void_exchange_rate" IS NULL) OR ("void_exchange_rate" > (0)::numeric))),
    CONSTRAINT "cashea_orders_void_exchange_rate_reason_check" CHECK ((("void_exchange_rate" IS NULL) OR (("status" = 'voided'::"public"."cashea_order_status") AND ("void_reason" = 'customer_return'::"public"."cashea_void_reason"))))
);


ALTER TABLE "public"."cashea_orders" OWNER TO "postgres";


COMMENT ON COLUMN "public"."cashea_orders"."sale_id" IS 'Venta individual. Solo las órdenes de grupos históricos de iniciales ya registradas carecen de venta individual.';



COMMENT ON COLUMN "public"."cashea_orders"."paid_today_usd" IS 'Inicial (GLOSSARY.md): importe pagado directamente por el cliente a la tienda al realizar la Venta Cashea. El nombre histórico de columna paid_today_usd se mantiene por compatibilidad.';



COMMENT ON COLUMN "public"."cashea_orders"."advance_fee_pct" IS 'Porcentaje de descuento sobre el Monto financiado (nombre histórico advance_fee_pct conservado por compatibilidad).';



COMMENT ON COLUMN "public"."cashea_orders"."coupon_usd" IS 'Importe total del cupón o beneficio aplicado a la Orden Cashea (informativo; incluye la porción en cuota inicial y en cuotas futuras).';



COMMENT ON COLUMN "public"."cashea_orders"."initial_coupon_usd" IS 'Porción del cupón que Cashea cubre en la cuota inicial y reembolsa a la tienda sin comisión de adelanto; forma parte del Por cobrar Cashea junto con financed_usd.';



COMMENT ON COLUMN "public"."cashea_orders"."void_exchange_rate" IS 'Tasa de cambio vigente al anular la Orden Cashea por devolución del cliente; valora Cashea anulado por devolución en bolívares.';



CREATE OR REPLACE VIEW "cashea"."orders" WITH ("security_invoker"='true') AS
 SELECT "o"."id",
    "o"."business_id",
    "o"."sale_id",
    "o"."sale_date",
    "o"."exchange_rate",
    "o"."order_number",
    "o"."invoice_number",
    "o"."total_usd",
    "o"."paid_today_usd",
    "o"."financed_usd",
    "o"."coupon_usd",
    "o"."initial_coupon_usd",
    (("o"."financed_usd" + "o"."initial_coupon_usd"))::numeric(12,2) AS "receivable_usd",
    "o"."service_fee_pct",
    "o"."advance_fee_pct",
    "o"."iva_pct",
    "o"."islr_pct",
    "o"."advance_discount_usd",
    "o"."expected_net_usd",
    "o"."status",
    "o"."deposit_id",
    "o"."collected_at",
    "o"."voided_at",
    "o"."voided_by",
    "o"."void_reason",
    "o"."void_note",
    "o"."created_by",
    "o"."created_at",
    "o"."attached_at",
    "o"."void_exchange_rate",
    "d"."report_business_id",
    ("rb"."name")::"text" AS "report_business_name",
        CASE
            WHEN (("o"."sale_id" IS NULL) OR ("sale_agg"."products_total_usd" IS NULL)) THEN NULL::numeric(12,2)
            ELSE (("sale_agg"."products_total_usd" + COALESCE("s"."surcharge_usd", (0)::numeric)))::numeric(12,2)
        END AS "sale_total_usd",
        CASE
            WHEN (("o"."sale_id" IS NULL) OR ("sale_agg"."products_total_usd" IS NULL)) THEN NULL::numeric(12,2)
            ELSE (("o"."total_usd" - ("sale_agg"."products_total_usd" + COALESCE("s"."surcharge_usd", (0)::numeric))))::numeric(12,2)
        END AS "discrepancy_usd",
    (("o"."sale_id" IS NOT NULL) AND ("o"."status" <> 'voided'::"public"."cashea_order_status") AND ("sale_agg"."products_total_usd" IS NOT NULL) AND ("o"."total_usd" <> ("sale_agg"."products_total_usd" + COALESCE("s"."surcharge_usd", (0)::numeric)))) AS "has_pending_discrepancy",
        CASE
            WHEN (("o"."sale_id" IS NULL) OR ("sale_agg"."products_total_ves" IS NULL)) THEN NULL::numeric(14,2)
            ELSE (("sale_agg"."products_total_ves" + COALESCE("s"."surcharge_ves", (0)::numeric)))::numeric(14,2)
        END AS "sale_total_ves",
    (EXISTS ( SELECT 1
           FROM "public"."cashea_order_adjustments" "a"
          WHERE (("a"."business_id" = "o"."business_id") AND ("a"."order_id" = "o"."id")))) AS "has_adjustments",
    (("o"."sale_id" IS NOT NULL) AND (("o"."attached_at" IS NOT NULL) OR (EXISTS ( SELECT 1
           FROM "public"."cashea_order_adjustments" "a"
          WHERE (("a"."business_id" = "o"."business_id") AND ("a"."order_id" = "o"."id") AND ("a"."previous_total_usd" IS DISTINCT FROM "a"."new_total_usd")))))) AS "preserves_sale_billed_total"
   FROM (((("public"."cashea_orders" "o"
     LEFT JOIN "public"."cashea_deposits" "d" ON ((("d"."business_id" = "o"."business_id") AND ("d"."id" = "o"."deposit_id"))))
     LEFT JOIN "public"."businesses" "rb" ON (("rb"."id" = "d"."report_business_id")))
     LEFT JOIN "public"."sales" "s" ON ((("s"."business_id" = "o"."business_id") AND ("s"."id" = "o"."sale_id"))))
     LEFT JOIN LATERAL ( SELECT "sum"("t"."total_usd") AS "products_total_usd",
            "sum"("t"."total_ves") AS "products_total_ves"
           FROM "public"."transactions" "t"
          WHERE (("t"."business_id" = "o"."business_id") AND ("t"."sale_id" = "o"."sale_id") AND ("t"."return_id" IS NULL))) "sale_agg" ON (("o"."sale_id" IS NOT NULL)));


ALTER VIEW "cashea"."orders" OWNER TO "postgres";


CREATE OR REPLACE VIEW "cashea"."commercial_orders" WITH ("security_invoker"='true') AS
 SELECT "id",
    "business_id",
    "sale_id",
    "sale_date",
    "order_number",
    "invoice_number",
    "status",
    "void_reason",
    "total_usd",
    "paid_today_usd",
    "financed_usd",
    "coupon_usd",
    "initial_coupon_usd",
    "receivable_usd",
    "exchange_rate",
    "void_exchange_rate",
    "attached_at",
    "collected_at",
    "voided_at",
    "created_at",
    "sale_total_usd",
    "discrepancy_usd",
    "has_pending_discrepancy",
    "has_adjustments",
    "preserves_sale_billed_total"
   FROM "cashea"."orders" "o"
  WHERE (("status" <> 'voided'::"public"."cashea_order_status") OR ("void_reason" = 'customer_return'::"public"."cashea_void_reason"));


ALTER VIEW "cashea"."commercial_orders" OWNER TO "postgres";


CREATE OR REPLACE VIEW "api"."cashea_commercial_orders" WITH ("security_invoker"='true') AS
 SELECT "id",
    "business_id",
    "sale_id",
    "sale_date",
    "order_number",
    "invoice_number",
    "status",
    "void_reason",
    "total_usd",
    "paid_today_usd",
    "financed_usd",
    "coupon_usd",
    "initial_coupon_usd",
    "receivable_usd",
    "exchange_rate",
    "void_exchange_rate",
    "attached_at",
    "collected_at",
    "voided_at",
    "created_at",
    "sale_total_usd",
    "discrepancy_usd",
    "has_pending_discrepancy",
    "has_adjustments"
   FROM "cashea"."commercial_orders";


ALTER VIEW "api"."cashea_commercial_orders" OWNER TO "postgres";


CREATE OR REPLACE VIEW "api"."cashea_orders" WITH ("security_invoker"='true') AS
 SELECT "id",
    "business_id",
    "sale_id",
    "sale_date",
    "exchange_rate",
    "order_number",
    "invoice_number",
    "total_usd",
    "paid_today_usd",
    "financed_usd",
    "coupon_usd",
    "initial_coupon_usd",
    "receivable_usd",
    "service_fee_pct",
    "advance_fee_pct",
    "iva_pct",
    "islr_pct",
    "advance_discount_usd",
    "expected_net_usd",
    "status",
    "deposit_id",
    "collected_at",
    "voided_at",
    "voided_by",
    "void_reason",
    "void_note",
    "created_by",
    "created_at",
    "attached_at",
    "void_exchange_rate",
    "report_business_id",
    "report_business_name",
    "sale_total_usd",
    "discrepancy_usd",
    "has_pending_discrepancy",
    "has_adjustments"
   FROM "cashea"."orders";


ALTER VIEW "api"."cashea_orders" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."products" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "code" character varying(20) NOT NULL,
    "description" character varying(120) NOT NULL,
    "stock" integer NOT NULL,
    "price_usd" numeric(12,2) NOT NULL,
    "active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "business_id" "uuid" NOT NULL,
    CONSTRAINT "products_price_usd_check" CHECK (("price_usd" >= (0)::numeric)),
    CONSTRAINT "products_stock_check" CHECK (("stock" >= 0))
);


ALTER TABLE "public"."products" OWNER TO "postgres";


CREATE OR REPLACE VIEW "api"."entry_products" WITH ("security_invoker"='true') AS
 SELECT "business_id",
    "id",
    "code",
    "description",
    "price_usd",
    "stock",
    "active",
    "created_at"
   FROM "public"."products";


ALTER VIEW "api"."entry_products" OWNER TO "postgres";


CREATE OR REPLACE VIEW "api"."exchange_rates" WITH ("security_invoker"='true') AS
 SELECT "id",
    "business_id",
    "rate",
    "source",
    "updated_by",
    "updated_at"
   FROM "public"."exchange_rates";


ALTER VIEW "api"."exchange_rates" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."return_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "return_id" "uuid" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "quantity" integer NOT NULL,
    "price_usd" numeric(12,2) NOT NULL,
    "price_ves" numeric(12,2) NOT NULL,
    "business_id" "uuid" NOT NULL,
    "product_code" "text",
    "product_description" "text",
    "origin_transaction_id" "uuid",
    CONSTRAINT "return_items_price_usd_check" CHECK (("price_usd" > (0)::numeric)),
    CONSTRAINT "return_items_price_ves_check" CHECK (("price_ves" > (0)::numeric)),
    CONSTRAINT "return_items_quantity_check" CHECK (("quantity" > 0))
);


ALTER TABLE "public"."return_items" OWNER TO "postgres";


COMMENT ON COLUMN "public"."return_items"."origin_transaction_id" IS 'Renglón de entrega efectiva (Venta, Cambio o Venta heredada) del que proviene este Producto devuelto (opcional; ADR 0009, 0010).';



CREATE OR REPLACE VIEW "returns"."return_lines" WITH ("security_invoker"='true') AS
 SELECT "ri"."id",
    "ri"."business_id",
    "ri"."return_id",
    "r"."type" AS "return_type",
    "r"."date" AS "return_date",
    "r"."created_at" AS "return_created_at",
    "ri"."product_id",
    COALESCE("ri"."product_code", ("p"."code")::"text") AS "product_code",
    COALESCE("ri"."product_description", ("p"."description")::"text") AS "product_description",
    (("ri"."product_code" IS NULL) OR ("ri"."product_description" IS NULL)) AS "is_current_product_reference",
    "ri"."quantity",
    "ri"."price_usd",
    "ri"."price_ves",
    "ri"."origin_transaction_id",
        CASE
            WHEN ("ot"."id" IS NULL) THEN NULL::"text"
            ELSE "returns"."delivery_kind"("ot"."sale_id", "ot"."return_id")
        END AS "origin_delivery_kind",
    "ot"."sale_id" AS "origin_sale_id",
    "ot"."return_id" AS "origin_return_id",
    "ot"."date" AS "origin_date",
    "ot"."created_at" AS "origin_created_at",
    "ot"."line_number" AS "origin_line_number",
        CASE
            WHEN ("ot"."id" IS NULL) THEN NULL::"text"
            ELSE COALESCE("ot"."product_code", ("op"."code")::"text")
        END AS "origin_product_code",
        CASE
            WHEN ("ot"."id" IS NULL) THEN NULL::"text"
            ELSE COALESCE("ot"."product_description", ("op"."description")::"text")
        END AS "origin_product_description",
    "ot"."quantity" AS "origin_delivered_quantity",
    "ot"."price_usd" AS "origin_price_usd"
   FROM (((("public"."return_items" "ri"
     JOIN "public"."returns" "r" ON ((("r"."business_id" = "ri"."business_id") AND ("r"."id" = "ri"."return_id"))))
     JOIN "public"."products" "p" ON ((("p"."business_id" = "ri"."business_id") AND ("p"."id" = "ri"."product_id"))))
     LEFT JOIN "public"."transactions" "ot" ON ((("ot"."business_id" = "ri"."business_id") AND ("ot"."id" = "ri"."origin_transaction_id"))))
     LEFT JOIN "public"."products" "op" ON ((("op"."business_id" = "ot"."business_id") AND ("op"."id" = "ot"."product_id"))));


ALTER VIEW "returns"."return_lines" OWNER TO "postgres";


CREATE OR REPLACE VIEW "api"."return_lines" WITH ("security_invoker"='true') AS
 SELECT "id",
    "business_id",
    "return_id",
    "return_type",
    "return_date",
    "return_created_at",
    "product_id",
    "product_code",
    "product_description",
    "is_current_product_reference",
    "quantity",
    "price_usd",
    "price_ves",
    "origin_transaction_id",
    "origin_delivery_kind",
    "origin_sale_id",
    "origin_return_id",
    "origin_date",
    "origin_created_at",
    "origin_line_number",
    "origin_product_code",
    "origin_product_description",
    "origin_delivered_quantity",
    "origin_price_usd"
   FROM "returns"."return_lines";


ALTER VIEW "api"."return_lines" OWNER TO "postgres";


CREATE OR REPLACE VIEW "returns"."returnable_deliveries" WITH ("security_invoker"='true') AS
 SELECT "t"."id",
    "t"."business_id",
    "returns"."delivery_kind"("t"."sale_id", "t"."return_id") AS "delivery_kind",
    "t"."sale_id",
    "t"."return_id",
    "t"."line_number",
    "t"."product_id",
    COALESCE("t"."product_code", ("p"."code")::"text") AS "product_code",
    COALESCE("t"."product_description", ("p"."description")::"text") AS "product_description",
    (("t"."product_code" IS NULL) OR ("t"."product_description" IS NULL)) AS "is_current_product_reference",
    "t"."quantity" AS "delivered_quantity",
        CASE
            WHEN "cashea_voided"."is_voided_return" THEN "t"."quantity"
            ELSE COALESCE("ret"."returned_quantity", 0)
        END AS "returned_quantity",
        CASE
            WHEN "cashea_voided"."is_voided_return" THEN 0
            ELSE GREATEST(("t"."quantity" - COALESCE("ret"."returned_quantity", 0)), 0)
        END AS "available_quantity",
    "t"."price_usd",
    "t"."price_ves",
    "t"."total_usd",
    "t"."total_ves",
    "t"."exchange_rate",
    "t"."user_id",
    "t"."date",
    "t"."time",
    "t"."created_at"
   FROM ((("public"."transactions" "t"
     JOIN "public"."products" "p" ON ((("p"."business_id" = "t"."business_id") AND ("p"."id" = "t"."product_id"))))
     LEFT JOIN LATERAL ( SELECT ("sum"("ri"."quantity"))::integer AS "returned_quantity"
           FROM "public"."return_items" "ri"
          WHERE (("ri"."business_id" = "t"."business_id") AND ("ri"."origin_transaction_id" = "t"."id"))) "ret" ON (true))
     LEFT JOIN LATERAL ( SELECT (EXISTS ( SELECT 1
                   FROM "cashea"."commercial_orders" "co"
                  WHERE (("t"."sale_id" IS NOT NULL) AND ("co"."business_id" = "t"."business_id") AND ("co"."sale_id" = "t"."sale_id") AND ("co"."status" = 'voided'::"public"."cashea_order_status") AND ("co"."void_reason" = 'customer_return'::"public"."cashea_void_reason")))) AS "is_voided_return") "cashea_voided" ON (true));


ALTER VIEW "returns"."returnable_deliveries" OWNER TO "postgres";


CREATE OR REPLACE VIEW "api"."returnable_deliveries" WITH ("security_invoker"='true') AS
 SELECT "id",
    "business_id",
    "delivery_kind",
    "sale_id",
    "return_id",
    "line_number",
    "product_id",
    "product_code",
    "product_description",
    "is_current_product_reference",
    "delivered_quantity",
    "returned_quantity",
    "available_quantity",
    "price_usd",
    "price_ves",
    "total_usd",
    "total_ves",
    "exchange_rate",
    "user_id",
    "date",
    "time",
    "created_at"
   FROM "returns"."returnable_deliveries";


ALTER VIEW "api"."returnable_deliveries" OWNER TO "postgres";


CREATE OR REPLACE VIEW "sales"."sale_lines" WITH ("security_invoker"='true') AS
 SELECT "t"."id",
    "t"."business_id",
        CASE
            WHEN ("t"."sale_id" IS NOT NULL) THEN ('sale:'::"text" || ("t"."sale_id")::"text")
            ELSE ('legacy:'::"text" || ("t"."id")::"text")
        END AS "sale_record_id",
    "t"."sale_id",
        CASE
            WHEN ("t"."sale_id" IS NOT NULL) THEN 'sale'::"text"
            ELSE 'legacy'::"text"
        END AS "source_kind",
    "t"."product_id",
    COALESCE("t"."product_code", ("p"."code")::"text") AS "product_code",
    COALESCE("t"."product_description", ("p"."description")::"text") AS "product_description",
    (("t"."product_code" IS NULL) OR ("t"."product_description" IS NULL)) AS "is_current_product_reference",
    "t"."quantity",
    "t"."price_usd",
    "t"."price_ves",
    "t"."total_usd",
    "t"."total_ves",
    "t"."exchange_rate",
    "t"."user_id",
    "t"."date",
    "t"."time",
    "t"."created_at",
    "t"."line_number"
   FROM ("public"."transactions" "t"
     JOIN "public"."products" "p" ON ((("p"."business_id" = "t"."business_id") AND ("p"."id" = "t"."product_id"))))
  WHERE ("t"."return_id" IS NULL);


ALTER VIEW "sales"."sale_lines" OWNER TO "postgres";


CREATE OR REPLACE VIEW "api"."sale_lines" WITH ("security_invoker"='true') AS
 SELECT "id",
    "business_id",
    "sale_record_id",
    "sale_id",
    "source_kind",
    "product_id",
    "product_code",
    "product_description",
    "is_current_product_reference",
    "quantity",
    "price_usd",
    "price_ves",
    "total_usd",
    "total_ves",
    "exchange_rate",
    "user_id",
    "date",
    "time",
    "created_at",
    "line_number"
   FROM "sales"."sale_lines";


ALTER VIEW "api"."sale_lines" OWNER TO "postgres";


CREATE OR REPLACE VIEW "sales"."sales" WITH ("security_invoker"='true') AS
 SELECT ('sale:'::"text" || ("s"."id")::"text") AS "id",
    "s"."business_id",
    "s"."id" AS "sale_id",
    'sale'::"text" AS "source_kind",
    "s"."user_id",
    ("u"."fullname")::"text" AS "seller_fullname",
    "s"."date",
    "s"."time",
    "s"."created_at",
    COALESCE("s"."exchange_rate", "agg"."exchange_rate") AS "exchange_rate",
    "agg"."line_count",
    "agg"."quantity",
    ("agg"."products_total_usd" + "s"."surcharge_usd") AS "total_usd",
    ("agg"."products_total_ves" + "s"."surcharge_ves") AS "total_ves",
    "agg"."lines",
    "co"."id" AS "cashea_order_id",
    "co"."order_number" AS "cashea_order_number",
    "co"."status" AS "cashea_order_status",
    "co"."void_reason" AS "cashea_order_void_reason",
    "rr"."id" AS "replacement_return_id",
    "rr"."date" AS "replacement_return_date",
    "orr"."id" AS "origin_return_id",
    "orr"."date" AS "origin_return_date",
    "agg"."products_total_usd",
    "agg"."products_total_ves",
    "s"."surcharge_usd",
    "s"."surcharge_ves",
    "co"."total_usd" AS "cashea_order_total_usd",
    "co"."discrepancy_usd" AS "cashea_order_discrepancy_usd",
    COALESCE("co"."has_pending_discrepancy", false) AS "has_cashea_discrepancy"
   FROM ((((("public"."sales" "s"
     JOIN LATERAL ( SELECT ("min"("l"."exchange_rate"))::numeric(12,4) AS "exchange_rate",
            ("count"(*))::integer AS "line_count",
            ("sum"("l"."quantity"))::integer AS "quantity",
            "sum"("l"."total_usd") AS "products_total_usd",
            "sum"("l"."total_ves") AS "products_total_ves",
            "jsonb_agg"("jsonb_build_object"('id', "l"."id", 'product_id', "l"."product_id", 'product_code', "l"."product_code", 'product_description', "l"."product_description", 'is_current_product_reference', "l"."is_current_product_reference", 'quantity', "l"."quantity", 'price_usd', "l"."price_usd", 'price_ves', "l"."price_ves", 'total_usd', "l"."total_usd", 'total_ves', "l"."total_ves") ORDER BY COALESCE("l"."line_number", 2147483647), "l"."created_at", "l"."id") AS "lines"
           FROM "sales"."sale_lines" "l"
          WHERE (("l"."business_id" = "s"."business_id") AND ("l"."sale_id" = "s"."id"))
         HAVING ("count"(*) > 0)) "agg" ON (true))
     LEFT JOIN "public"."users" "u" ON (("u"."id" = "s"."user_id")))
     LEFT JOIN LATERAL ( SELECT "o"."id",
            "o"."order_number",
            "o"."status",
            "o"."void_reason",
            "o"."total_usd",
            "o"."discrepancy_usd",
            "o"."has_pending_discrepancy"
           FROM "cashea"."commercial_orders" "o"
          WHERE (("o"."business_id" = "s"."business_id") AND ("o"."sale_id" = "s"."id"))
          ORDER BY
                CASE
                    WHEN ("o"."status" <> 'voided'::"public"."cashea_order_status") THEN 0
                    ELSE 1
                END, "o"."created_at" DESC, "o"."id" DESC
         LIMIT 1) "co" ON (true))
     LEFT JOIN LATERAL ( SELECT "r"."id",
            "r"."date"
           FROM "public"."returns" "r"
          WHERE (("r"."business_id" = "s"."business_id") AND ("r"."replacement_sale_id" = "s"."id"))
          ORDER BY "r"."created_at" DESC, "r"."id" DESC
         LIMIT 1) "rr" ON (true))
     LEFT JOIN LATERAL ( SELECT "r"."id",
            "r"."date"
           FROM "public"."returns" "r"
          WHERE (("r"."business_id" = "s"."business_id") AND (("r"."origin_sale_id" = "s"."id") OR (EXISTS ( SELECT 1
                   FROM ("public"."return_items" "ri"
                     JOIN "public"."transactions" "t" ON ((("t"."business_id" = "ri"."business_id") AND ("t"."id" = "ri"."origin_transaction_id"))))
                  WHERE (("ri"."business_id" = "r"."business_id") AND ("ri"."return_id" = "r"."id") AND ("t"."sale_id" = "s"."id"))))))
          ORDER BY "r"."created_at" DESC, "r"."id" DESC
         LIMIT 1) "orr" ON (true))
UNION ALL
 SELECT "l"."sale_record_id" AS "id",
    "l"."business_id",
    NULL::"uuid" AS "sale_id",
    "l"."source_kind",
    "l"."user_id",
    ("u"."fullname")::"text" AS "seller_fullname",
    "l"."date",
    "l"."time",
    "l"."created_at",
    "l"."exchange_rate",
    1 AS "line_count",
    "l"."quantity",
    ("l"."total_usd")::numeric AS "total_usd",
    ("l"."total_ves")::numeric AS "total_ves",
    "jsonb_build_array"("jsonb_build_object"('id', "l"."id", 'product_id', "l"."product_id", 'product_code', "l"."product_code", 'product_description', "l"."product_description", 'is_current_product_reference', "l"."is_current_product_reference", 'quantity', "l"."quantity", 'price_usd', "l"."price_usd", 'price_ves', "l"."price_ves", 'total_usd', "l"."total_usd", 'total_ves', "l"."total_ves")) AS "lines",
    NULL::"uuid" AS "cashea_order_id",
    NULL::"text" AS "cashea_order_number",
    NULL::"public"."cashea_order_status" AS "cashea_order_status",
    NULL::"public"."cashea_void_reason" AS "cashea_order_void_reason",
    NULL::"uuid" AS "replacement_return_id",
    NULL::"date" AS "replacement_return_date",
    "orr"."id" AS "origin_return_id",
    "orr"."date" AS "origin_return_date",
    ("l"."total_usd")::numeric AS "products_total_usd",
    ("l"."total_ves")::numeric AS "products_total_ves",
    (0)::numeric(12,2) AS "surcharge_usd",
    (0)::numeric(12,2) AS "surcharge_ves",
    NULL::numeric(12,2) AS "cashea_order_total_usd",
    NULL::numeric(12,2) AS "cashea_order_discrepancy_usd",
    false AS "has_cashea_discrepancy"
   FROM (("sales"."sale_lines" "l"
     LEFT JOIN "public"."users" "u" ON (("u"."id" = "l"."user_id")))
     LEFT JOIN LATERAL ( SELECT "r"."id",
            "r"."date"
           FROM ("public"."return_items" "ri"
             JOIN "public"."returns" "r" ON ((("r"."business_id" = "ri"."business_id") AND ("r"."id" = "ri"."return_id"))))
          WHERE (("ri"."business_id" = "l"."business_id") AND ("ri"."origin_transaction_id" = "l"."id"))
          ORDER BY "r"."created_at" DESC, "r"."id" DESC
         LIMIT 1) "orr" ON (true))
  WHERE ("l"."sale_id" IS NULL);


ALTER VIEW "sales"."sales" OWNER TO "postgres";


CREATE OR REPLACE VIEW "api"."sales" WITH ("security_invoker"='true') AS
 SELECT "id",
    "business_id",
    "sale_id",
    "source_kind",
    "user_id",
    "seller_fullname",
    "date",
    "time",
    "created_at",
    "exchange_rate",
    "line_count",
    "quantity",
    "total_usd",
    "total_ves",
    "lines",
    "cashea_order_id",
    "cashea_order_number",
    "cashea_order_status",
    "cashea_order_void_reason",
    "replacement_return_id",
    "replacement_return_date",
    "origin_return_id",
    "origin_return_date",
    "products_total_usd",
    "products_total_ves",
    "surcharge_usd",
    "surcharge_ves",
    "cashea_order_total_usd",
    "cashea_order_discrepancy_usd",
    "has_cashea_discrepancy"
   FROM "sales"."sales";


ALTER VIEW "api"."sales" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "cashea"."deposit_requests" (
    "business_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "request_id" "uuid" NOT NULL,
    "operation_kind" "text" NOT NULL,
    "request_payload" "jsonb" NOT NULL,
    "result_payload" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "deposit_requests_operation_kind_check" CHECK (("operation_kind" = ANY (ARRAY['register_deposit'::"text", 'register_deposits'::"text", 'revert_deposit'::"text"])))
);


ALTER TABLE "cashea"."deposit_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "cashea"."order_adjust_requests" (
    "business_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "request_id" "uuid" NOT NULL,
    "order_id" "uuid" NOT NULL,
    "adjustment_id" "uuid",
    "request_payload" "jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "cashea"."order_adjust_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "cashea"."order_attach_requests" (
    "business_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "request_id" "uuid" NOT NULL,
    "sale_id" "uuid" NOT NULL,
    "order_id" "uuid",
    "request_payload" "jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "cashea"."order_attach_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "cashea"."order_void_requests" (
    "business_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "request_id" "uuid" NOT NULL,
    "order_id" "uuid" NOT NULL,
    "request_payload" "jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "cashea"."order_void_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "inventory"."entry_lines" (
    "business_id" "uuid" NOT NULL,
    "entry_id" "uuid" NOT NULL,
    "line_number" integer NOT NULL,
    "movement_id" "uuid" NOT NULL,
    "code" "text" NOT NULL,
    "description" "text" NOT NULL
);


ALTER TABLE "inventory"."entry_lines" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "inventory"."stock_adjustment_requests" (
    "business_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "request_id" "uuid" NOT NULL,
    "movement_id" "uuid" NOT NULL
);


ALTER TABLE "inventory"."stock_adjustment_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."cashea_historical_groups" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "business_id" "uuid" NOT NULL,
    "sale_date" "date" NOT NULL,
    "order_numbers" "text"[] NOT NULL,
    "ticket_ids" "uuid"[] NOT NULL,
    "source_sha256" "text" NOT NULL,
    "evidence" "text" NOT NULL,
    "imported_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "cashea_historical_groups_evidence_check" CHECK (("btrim"("evidence") <> ''::"text")),
    CONSTRAINT "cashea_historical_groups_order_numbers_check" CHECK (("cardinality"("order_numbers") > 0)),
    CONSTRAINT "cashea_historical_groups_source_sha256_check" CHECK (("source_sha256" ~ '^[0-9a-f]{64}$'::"text")),
    CONSTRAINT "cashea_historical_groups_ticket_ids_check" CHECK (("cardinality"("ticket_ids") > 0))
);


ALTER TABLE "private"."cashea_historical_groups" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."app_settings" (
    "exchange_rate_mode" "public"."exchange_modes" DEFAULT 'manual'::"public"."exchange_modes",
    "updated_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "business_id" "uuid" NOT NULL,
    "cashea_service_fee_pct" numeric(5,2) DEFAULT 4.00 NOT NULL,
    "cashea_advance_fee_pct" numeric(5,2) DEFAULT 4.00 NOT NULL,
    "cashea_iva_pct" numeric(5,2) DEFAULT 16 NOT NULL,
    "cashea_islr_pct" numeric(5,2) DEFAULT 2 NOT NULL,
    CONSTRAINT "app_settings_cashea_advance_fee_pct_check" CHECK ((("cashea_advance_fee_pct" >= (0)::numeric) AND ("cashea_advance_fee_pct" <= (100)::numeric))),
    CONSTRAINT "app_settings_cashea_islr_pct_check" CHECK ((("cashea_islr_pct" >= (0)::numeric) AND ("cashea_islr_pct" <= (100)::numeric))),
    CONSTRAINT "app_settings_cashea_iva_pct_check" CHECK ((("cashea_iva_pct" >= (0)::numeric) AND ("cashea_iva_pct" <= (100)::numeric))),
    CONSTRAINT "app_settings_cashea_service_fee_pct_check" CHECK ((("cashea_service_fee_pct" >= (0)::numeric) AND ("cashea_service_fee_pct" <= (100)::numeric)))
);


ALTER TABLE "public"."app_settings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cash_close_previous_versions" (
    "id" bigint NOT NULL,
    "business_id" "uuid" NOT NULL,
    "date" "date" NOT NULL,
    "closed_by" "uuid" NOT NULL,
    "closed_at" timestamp with time zone
);


ALTER TABLE "public"."cash_close_previous_versions" OWNER TO "postgres";


ALTER TABLE "public"."cash_close_previous_versions" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."cash_close_previous_versions_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."cashea_order_deposit_reversals" (
    "business_id" "uuid" NOT NULL,
    "order_id" "uuid" NOT NULL,
    "deposit_id" "uuid" NOT NULL,
    "collected_at" timestamp with time zone NOT NULL
);


ALTER TABLE "public"."cashea_order_deposit_reversals" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."new_user_fallback_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."new_user_fallback_seq" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_business_access" (
    "user_id" "uuid" NOT NULL,
    "business_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."user_business_access" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "returns"."return_requests" (
    "business_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "request_id" "uuid" NOT NULL,
    "operation_kind" "text" NOT NULL,
    "request_payload" "jsonb" NOT NULL,
    "return_id" "uuid",
    "receipt_lines" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "exchange_receipt_lines" "jsonb",
    CONSTRAINT "return_requests_operation_kind_check" CHECK (("operation_kind" = ANY (ARRAY['standalone_refund'::"text", 'ordinary_exchange'::"text"])))
);


ALTER TABLE "returns"."return_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "sales"."sale_requests" (
    "business_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "request_id" "uuid" NOT NULL,
    "sale_id" "uuid",
    "request_payload" "jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "sales"."sale_requests" OWNER TO "postgres";


ALTER TABLE ONLY "cashea"."deposit_requests"
    ADD CONSTRAINT "deposit_requests_pkey" PRIMARY KEY ("business_id", "user_id", "request_id");



ALTER TABLE ONLY "cashea"."order_adjust_requests"
    ADD CONSTRAINT "order_adjust_requests_pkey" PRIMARY KEY ("business_id", "user_id", "request_id");



ALTER TABLE ONLY "cashea"."order_attach_requests"
    ADD CONSTRAINT "order_attach_requests_pkey" PRIMARY KEY ("business_id", "user_id", "request_id");



ALTER TABLE ONLY "cashea"."order_void_requests"
    ADD CONSTRAINT "order_void_requests_pkey" PRIMARY KEY ("business_id", "user_id", "request_id");



ALTER TABLE ONLY "inventory"."entries"
    ADD CONSTRAINT "entries_business_id_id_key" UNIQUE ("business_id", "id");



ALTER TABLE ONLY "inventory"."entries"
    ADD CONSTRAINT "entries_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "inventory"."entry_lines"
    ADD CONSTRAINT "entry_lines_movement_id_key" UNIQUE ("movement_id");



ALTER TABLE ONLY "inventory"."entry_lines"
    ADD CONSTRAINT "entry_lines_pkey" PRIMARY KEY ("business_id", "entry_id", "line_number");



ALTER TABLE ONLY "inventory"."entries"
    ADD CONSTRAINT "entry_request" UNIQUE ("business_id", "user_id", "request_id");



ALTER TABLE ONLY "inventory"."stock_adjustment_requests"
    ADD CONSTRAINT "stock_adjustment_requests_movement_id_key" UNIQUE ("movement_id");



ALTER TABLE ONLY "inventory"."stock_adjustment_requests"
    ADD CONSTRAINT "stock_adjustment_requests_pkey" PRIMARY KEY ("business_id", "user_id", "request_id");



ALTER TABLE ONLY "private"."cashea_historical_groups"
    ADD CONSTRAINT "cashea_historical_groups_business_id_sale_date_source_sha25_key" UNIQUE ("business_id", "sale_date", "source_sha256");



ALTER TABLE ONLY "private"."cashea_historical_groups"
    ADD CONSTRAINT "cashea_historical_groups_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."app_settings"
    ADD CONSTRAINT "app_settings_pkey" PRIMARY KEY ("business_id");



ALTER TABLE ONLY "public"."businesses"
    ADD CONSTRAINT "businesses_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."businesses"
    ADD CONSTRAINT "businesses_slug_key" UNIQUE ("slug");



ALTER TABLE ONLY "public"."cash_close_previous_versions"
    ADD CONSTRAINT "cash_close_previous_versions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cash_closes"
    ADD CONSTRAINT "cash_closes_business_date_key" UNIQUE ("business_id", "date");



ALTER TABLE ONLY "public"."cash_closes"
    ADD CONSTRAINT "cash_closes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cashea_deposits"
    ADD CONSTRAINT "cashea_deposits_business_id_id_key" UNIQUE ("business_id", "id");



ALTER TABLE ONLY "public"."cashea_deposits"
    ADD CONSTRAINT "cashea_deposits_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cashea_order_adjustments"
    ADD CONSTRAINT "cashea_order_adjustments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cashea_order_deposit_reversals"
    ADD CONSTRAINT "cashea_order_deposit_reversals_pkey" PRIMARY KEY ("business_id", "order_id", "deposit_id");



ALTER TABLE ONLY "public"."cashea_orders"
    ADD CONSTRAINT "cashea_orders_business_id_id_key" UNIQUE ("business_id", "id");



ALTER TABLE ONLY "public"."cashea_orders"
    ADD CONSTRAINT "cashea_orders_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."exchange_rates"
    ADD CONSTRAINT "exchange_rates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_business_id_id_key" UNIQUE ("business_id", "id");



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_business_code_key" UNIQUE ("business_id", "code");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_business_id_id_key" UNIQUE ("business_id", "id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."return_items"
    ADD CONSTRAINT "return_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."returns"
    ADD CONSTRAINT "returns_business_id_id_key" UNIQUE ("business_id", "id");



ALTER TABLE ONLY "public"."returns"
    ADD CONSTRAINT "returns_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_business_id_id_key" UNIQUE ("business_id", "id");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_business_id_id_key" UNIQUE ("business_id", "id");



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_business_id_id_product_id_key" UNIQUE ("business_id", "id", "product_id");



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_business_access"
    ADD CONSTRAINT "user_business_access_pkey" PRIMARY KEY ("user_id", "business_id");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_email_key" UNIQUE ("email");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "returns"."return_requests"
    ADD CONSTRAINT "return_requests_pkey" PRIMARY KEY ("business_id", "user_id", "request_id");



ALTER TABLE ONLY "sales"."sale_requests"
    ADD CONSTRAINT "sale_requests_pkey" PRIMARY KEY ("business_id", "user_id", "request_id");



CREATE INDEX "cash_close_previous_versions_close_idx" ON "public"."cash_close_previous_versions" USING "btree" ("business_id", "date", "id");



CREATE INDEX "cashea_deposits_business_date_created_idx" ON "public"."cashea_deposits" USING "btree" ("business_id", "deposit_date" DESC, "created_at" DESC);



CREATE INDEX "cashea_order_adjustments_business_order_idx" ON "public"."cashea_order_adjustments" USING "btree" ("business_id", "order_id");



CREATE INDEX "cashea_order_deposit_reversals_deposit_idx" ON "public"."cashea_order_deposit_reversals" USING "btree" ("business_id", "deposit_id");



CREATE INDEX "cashea_orders_business_created_at_idx" ON "public"."cashea_orders" USING "btree" ("business_id", "created_at" DESC, "id" DESC);



CREATE INDEX "cashea_orders_business_deposit_idx" ON "public"."cashea_orders" USING "btree" ("business_id", "deposit_id") WHERE ("deposit_id" IS NOT NULL);



CREATE UNIQUE INDEX "cashea_orders_business_order_number_active_key" ON "public"."cashea_orders" USING "btree" ("business_id", "order_number") WHERE ("status" <> 'voided'::"public"."cashea_order_status");



CREATE INDEX "cashea_orders_business_pending_sale_date_idx" ON "public"."cashea_orders" USING "btree" ("business_id", "sale_date") WHERE ("status" = 'pending'::"public"."cashea_order_status");



CREATE UNIQUE INDEX "cashea_orders_business_sale_active_key" ON "public"."cashea_orders" USING "btree" ("business_id", "sale_id") WHERE ("status" <> 'voided'::"public"."cashea_order_status");



CREATE INDEX "cashea_orders_business_sale_date_idx" ON "public"."cashea_orders" USING "btree" ("business_id", "sale_date");



CREATE INDEX "cashea_orders_business_sale_idx" ON "public"."cashea_orders" USING "btree" ("business_id", "sale_id") WHERE ("sale_id" IS NOT NULL);



CREATE INDEX "cashea_orders_business_status_sale_date_idx" ON "public"."cashea_orders" USING "btree" ("business_id", "status", "sale_date");



CREATE INDEX "cashea_orders_business_voided_return_date_idx" ON "public"."cashea_orders" USING "btree" ("business_id", ((("voided_at" AT TIME ZONE 'America/Caracas'::"text"))::"date")) WHERE (("status" = 'voided'::"public"."cashea_order_status") AND ("void_reason" = 'customer_return'::"public"."cashea_void_reason"));



CREATE INDEX "exchange_rates_business_updated_idx" ON "public"."exchange_rates" USING "btree" ("business_id", "updated_at" DESC, "id" DESC);



CREATE INDEX "idx_exchange_rates_source_date" ON "public"."exchange_rates" USING "btree" ("source", "updated_at" DESC);



CREATE INDEX "idx_inventory_movements_return" ON "public"."inventory_movements" USING "btree" ("return_id") WHERE ("return_id" IS NOT NULL);



CREATE INDEX "idx_movements_date" ON "public"."inventory_movements" USING "btree" ("date" DESC);



CREATE INDEX "idx_movements_product" ON "public"."inventory_movements" USING "btree" ("product_id");



CREATE INDEX "idx_movements_type" ON "public"."inventory_movements" USING "btree" ("type");



CREATE INDEX "idx_products_active" ON "public"."products" USING "btree" ("active");



CREATE INDEX "idx_return_items_return" ON "public"."return_items" USING "btree" ("return_id");



CREATE INDEX "idx_returns_date" ON "public"."returns" USING "btree" ("date" DESC);



CREATE INDEX "idx_returns_user" ON "public"."returns" USING "btree" ("user_id");



CREATE INDEX "idx_transactions_date" ON "public"."transactions" USING "btree" ("date" DESC);



CREATE INDEX "idx_transactions_employee" ON "public"."transactions" USING "btree" ("user_id");



CREATE INDEX "idx_transactions_product" ON "public"."transactions" USING "btree" ("product_id");



CREATE INDEX "idx_transactions_return" ON "public"."transactions" USING "btree" ("return_id") WHERE ("return_id" IS NOT NULL);



CREATE INDEX "inventory_movements_business_created_idx" ON "public"."inventory_movements" USING "btree" ("business_id", "created_at" DESC);



CREATE INDEX "inventory_movements_business_date_created_idx" ON "public"."inventory_movements" USING "btree" ("business_id", "date" DESC, "created_at" DESC);



CREATE INDEX "inventory_movements_business_product_created_id_idx" ON "public"."inventory_movements" USING "btree" ("business_id", "product_id", "created_at" DESC, "id" DESC);



CREATE INDEX "inventory_movements_business_product_exit_date_idx" ON "public"."inventory_movements" USING "btree" ("business_id", "product_id", "date" DESC) WHERE ("type" = 'exit'::"public"."movement_types");



CREATE INDEX "inventory_movements_business_product_pos_date_idx" ON "public"."inventory_movements" USING "btree" ("business_id", "product_id", "date") WHERE (("type" = ANY (ARRAY['entry'::"public"."movement_types", 'return'::"public"."movement_types", 'edit'::"public"."movement_types"])) AND ((COALESCE("stock_before", 0) + "quantity") > 0));



CREATE INDEX "inventory_movements_business_sale_idx" ON "public"."inventory_movements" USING "btree" ("business_id", "sale_id") WHERE ("sale_id" IS NOT NULL);



CREATE INDEX "products_business_active_idx" ON "public"."products" USING "btree" ("business_id", "active");



CREATE INDEX "products_business_created_idx" ON "public"."products" USING "btree" ("business_id", "created_at" DESC);



CREATE INDEX "products_business_low_stock_idx" ON "public"."products" USING "btree" ("business_id", "stock", "code", "id") WHERE ("active" AND ("stock" <= 3));



CREATE INDEX "return_items_business_origin_transaction_idx" ON "public"."return_items" USING "btree" ("business_id", "origin_transaction_id") WHERE ("origin_transaction_id" IS NOT NULL);



CREATE INDEX "return_items_business_return_idx" ON "public"."return_items" USING "btree" ("business_id", "return_id");



CREATE INDEX "returns_business_date_created_idx" ON "public"."returns" USING "btree" ("business_id", "date" DESC, "created_at" DESC);



CREATE INDEX "returns_business_origin_cashea_order_idx" ON "public"."returns" USING "btree" ("business_id", "origin_cashea_order_id") WHERE ("origin_cashea_order_id" IS NOT NULL);



CREATE INDEX "returns_business_origin_sale_idx" ON "public"."returns" USING "btree" ("business_id", "origin_sale_id") WHERE ("origin_sale_id" IS NOT NULL);



CREATE INDEX "returns_business_replacement_sale_idx" ON "public"."returns" USING "btree" ("business_id", "replacement_sale_id") WHERE ("replacement_sale_id" IS NOT NULL);



CREATE INDEX "sales_business_date_created_idx" ON "public"."sales" USING "btree" ("business_id", "date" DESC, "created_at" DESC);



CREATE INDEX "transactions_business_date_created_idx" ON "public"."transactions" USING "btree" ("business_id", "date" DESC, "created_at" DESC);



CREATE INDEX "transactions_business_product_idx" ON "public"."transactions" USING "btree" ("business_id", "product_id");



CREATE INDEX "transactions_business_return_idx" ON "public"."transactions" USING "btree" ("business_id", "return_id") WHERE ("return_id" IS NOT NULL);



CREATE INDEX "transactions_business_sale_idx" ON "public"."transactions" USING "btree" ("business_id", "sale_id") WHERE ("sale_id" IS NOT NULL);



CREATE INDEX "user_business_access_business_user_idx" ON "public"."user_business_access" USING "btree" ("business_id", "user_id");



CREATE OR REPLACE TRIGGER "archive_cash_close_version" AFTER UPDATE OF "closed_at" ON "public"."cash_closes" FOR EACH ROW EXECUTE FUNCTION "private"."archive_cash_close_version"();



CREATE OR REPLACE TRIGGER "capture_return_product" BEFORE INSERT ON "public"."return_items" FOR EACH ROW EXECUTE FUNCTION "inventory"."capture_product_identity"();



CREATE OR REPLACE TRIGGER "capture_sale_product" BEFORE INSERT ON "public"."transactions" FOR EACH ROW EXECUTE FUNCTION "inventory"."capture_product_identity"();



CREATE OR REPLACE TRIGGER "check_historical_cashea_group" BEFORE INSERT OR UPDATE ON "public"."cashea_orders" FOR EACH ROW EXECUTE FUNCTION "private"."check_historical_cashea_group"();



CREATE OR REPLACE TRIGGER "default_transaction_total_ves" BEFORE INSERT ON "public"."transactions" FOR EACH ROW EXECUTE FUNCTION "sales"."default_transaction_total_ves"();



CREATE OR REPLACE TRIGGER "enforce_return_item_origin" AFTER INSERT OR UPDATE OF "business_id", "return_id", "product_id", "quantity", "price_usd", "origin_transaction_id" ON "public"."return_items" FOR EACH ROW WHEN (("new"."origin_transaction_id" IS NOT NULL)) EXECUTE FUNCTION "returns"."enforce_return_item_origin"();



CREATE OR REPLACE TRIGGER "on_entry_movement_sync_stock" BEFORE INSERT ON "public"."inventory_movements" FOR EACH ROW EXECUTE FUNCTION "inventory"."sync_stock_on_entry_movement"();



CREATE OR REPLACE TRIGGER "on_product_stock_entry" AFTER INSERT OR UPDATE OF "stock" ON "public"."products" FOR EACH ROW EXECUTE FUNCTION "inventory"."log_product_entry"();



CREATE OR REPLACE TRIGGER "on_return_item_created" AFTER INSERT ON "public"."return_items" FOR EACH ROW EXECUTE FUNCTION "private"."process_return_item"();



CREATE OR REPLACE TRIGGER "on_transaction_created" AFTER INSERT ON "public"."transactions" FOR EACH ROW EXECUTE FUNCTION "private"."process_sale_transaction"();



CREATE OR REPLACE TRIGGER "remember_cashea_order_deposit" AFTER UPDATE ON "public"."cashea_orders" FOR EACH ROW WHEN ((("old"."status" = 'collected'::"public"."cashea_order_status") AND ("new"."status" = 'pending'::"public"."cashea_order_status"))) EXECUTE FUNCTION "private"."remember_cashea_order_deposit"();



ALTER TABLE ONLY "cashea"."deposit_requests"
    ADD CONSTRAINT "deposit_requests_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "cashea"."deposit_requests"
    ADD CONSTRAINT "deposit_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "cashea"."order_adjust_requests"
    ADD CONSTRAINT "order_adjust_requests_adjustment_fkey" FOREIGN KEY ("adjustment_id") REFERENCES "public"."cashea_order_adjustments"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "cashea"."order_adjust_requests"
    ADD CONSTRAINT "order_adjust_requests_business_order_fkey" FOREIGN KEY ("business_id", "order_id") REFERENCES "public"."cashea_orders"("business_id", "id") ON DELETE CASCADE;



ALTER TABLE ONLY "cashea"."order_adjust_requests"
    ADD CONSTRAINT "order_adjust_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "cashea"."order_attach_requests"
    ADD CONSTRAINT "order_attach_requests_business_order_fkey" FOREIGN KEY ("business_id", "order_id") REFERENCES "public"."cashea_orders"("business_id", "id") ON DELETE CASCADE;



ALTER TABLE ONLY "cashea"."order_attach_requests"
    ADD CONSTRAINT "order_attach_requests_business_sale_fkey" FOREIGN KEY ("business_id", "sale_id") REFERENCES "public"."sales"("business_id", "id") ON DELETE CASCADE;



ALTER TABLE ONLY "cashea"."order_attach_requests"
    ADD CONSTRAINT "order_attach_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "cashea"."order_void_requests"
    ADD CONSTRAINT "order_void_requests_business_order_fkey" FOREIGN KEY ("business_id", "order_id") REFERENCES "public"."cashea_orders"("business_id", "id") ON DELETE CASCADE;



ALTER TABLE ONLY "cashea"."order_void_requests"
    ADD CONSTRAINT "order_void_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "inventory"."entries"
    ADD CONSTRAINT "entries_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id");



ALTER TABLE ONLY "inventory"."entries"
    ADD CONSTRAINT "entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "inventory"."entry_lines"
    ADD CONSTRAINT "entry_lines_business_id_entry_id_fkey" FOREIGN KEY ("business_id", "entry_id") REFERENCES "inventory"."entries"("business_id", "id");



ALTER TABLE ONLY "inventory"."entry_lines"
    ADD CONSTRAINT "entry_lines_business_id_movement_id_fkey" FOREIGN KEY ("business_id", "movement_id") REFERENCES "public"."inventory_movements"("business_id", "id");



ALTER TABLE ONLY "inventory"."stock_adjustment_requests"
    ADD CONSTRAINT "stock_adjustment_requests_business_id_movement_id_fkey" FOREIGN KEY ("business_id", "movement_id") REFERENCES "public"."inventory_movements"("business_id", "id");



ALTER TABLE ONLY "inventory"."stock_adjustment_requests"
    ADD CONSTRAINT "stock_adjustment_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "private"."cashea_historical_groups"
    ADD CONSTRAINT "cashea_historical_groups_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id");



ALTER TABLE ONLY "public"."app_settings"
    ADD CONSTRAINT "app_settings_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."app_settings"
    ADD CONSTRAINT "app_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."cash_close_previous_versions"
    ADD CONSTRAINT "cash_close_previous_versions_business_id_date_fkey" FOREIGN KEY ("business_id", "date") REFERENCES "public"."cash_closes"("business_id", "date") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."cash_close_previous_versions"
    ADD CONSTRAINT "cash_close_previous_versions_closed_by_fkey" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."cash_closes"
    ADD CONSTRAINT "cash_closes_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."cash_closes"
    ADD CONSTRAINT "cash_closes_closed_by_fkey" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."cashea_deposits"
    ADD CONSTRAINT "cashea_deposits_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."cashea_deposits"
    ADD CONSTRAINT "cashea_deposits_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."cashea_deposits"
    ADD CONSTRAINT "cashea_deposits_report_business_id_fkey" FOREIGN KEY ("report_business_id") REFERENCES "public"."businesses"("id");



ALTER TABLE ONLY "public"."cashea_deposits"
    ADD CONSTRAINT "cashea_deposits_reverted_by_fkey" FOREIGN KEY ("reverted_by") REFERENCES "public"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."cashea_order_adjustments"
    ADD CONSTRAINT "cashea_order_adjustments_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."cashea_order_adjustments"
    ADD CONSTRAINT "cashea_order_adjustments_business_order_fkey" FOREIGN KEY ("business_id", "order_id") REFERENCES "public"."cashea_orders"("business_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."cashea_order_adjustments"
    ADD CONSTRAINT "cashea_order_adjustments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."cashea_order_deposit_reversals"
    ADD CONSTRAINT "cashea_order_deposit_reversals_deposit_fkey" FOREIGN KEY ("business_id", "deposit_id") REFERENCES "public"."cashea_deposits"("business_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."cashea_order_deposit_reversals"
    ADD CONSTRAINT "cashea_order_deposit_reversals_order_fkey" FOREIGN KEY ("business_id", "order_id") REFERENCES "public"."cashea_orders"("business_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."cashea_orders"
    ADD CONSTRAINT "cashea_orders_business_deposit_fkey" FOREIGN KEY ("business_id", "deposit_id") REFERENCES "public"."cashea_deposits"("business_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."cashea_orders"
    ADD CONSTRAINT "cashea_orders_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."cashea_orders"
    ADD CONSTRAINT "cashea_orders_business_sale_fkey" FOREIGN KEY ("business_id", "sale_id") REFERENCES "public"."sales"("business_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."cashea_orders"
    ADD CONSTRAINT "cashea_orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."cashea_orders"
    ADD CONSTRAINT "cashea_orders_voided_by_fkey" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."exchange_rates"
    ADD CONSTRAINT "exchange_rates_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."exchange_rates"
    ADD CONSTRAINT "exchange_rates_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_business_product_fkey" FOREIGN KEY ("business_id", "product_id") REFERENCES "public"."products"("business_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_business_return_fkey" FOREIGN KEY ("business_id", "return_id") REFERENCES "public"."returns"("business_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_business_sale_fkey" FOREIGN KEY ("business_id", "sale_id") REFERENCES "public"."sales"("business_id", "id");



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."return_items"
    ADD CONSTRAINT "return_items_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."return_items"
    ADD CONSTRAINT "return_items_business_origin_transaction_product_fkey" FOREIGN KEY ("business_id", "origin_transaction_id", "product_id") REFERENCES "public"."transactions"("business_id", "id", "product_id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."return_items"
    ADD CONSTRAINT "return_items_business_product_fkey" FOREIGN KEY ("business_id", "product_id") REFERENCES "public"."products"("business_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."return_items"
    ADD CONSTRAINT "return_items_business_return_fkey" FOREIGN KEY ("business_id", "return_id") REFERENCES "public"."returns"("business_id", "id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."returns"
    ADD CONSTRAINT "returns_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."returns"
    ADD CONSTRAINT "returns_business_origin_cashea_order_fkey" FOREIGN KEY ("business_id", "origin_cashea_order_id") REFERENCES "public"."cashea_orders"("business_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."returns"
    ADD CONSTRAINT "returns_business_origin_sale_fkey" FOREIGN KEY ("business_id", "origin_sale_id") REFERENCES "public"."sales"("business_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."returns"
    ADD CONSTRAINT "returns_business_replacement_sale_fkey" FOREIGN KEY ("business_id", "replacement_sale_id") REFERENCES "public"."sales"("business_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."returns"
    ADD CONSTRAINT "returns_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_business_product_fkey" FOREIGN KEY ("business_id", "product_id") REFERENCES "public"."products"("business_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_business_return_fkey" FOREIGN KEY ("business_id", "return_id") REFERENCES "public"."returns"("business_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_business_sale_fkey" FOREIGN KEY ("business_id", "sale_id") REFERENCES "public"."sales"("business_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."user_business_access"
    ADD CONSTRAINT "user_business_access_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."user_business_access"
    ADD CONSTRAINT "user_business_access_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_default_business_id_fkey" FOREIGN KEY ("default_business_id") REFERENCES "public"."businesses"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "returns"."return_requests"
    ADD CONSTRAINT "return_requests_business_return_fkey" FOREIGN KEY ("business_id", "return_id") REFERENCES "public"."returns"("business_id", "id") ON DELETE CASCADE;



ALTER TABLE ONLY "sales"."sale_requests"
    ADD CONSTRAINT "sale_requests_business_sale_fkey" FOREIGN KEY ("business_id", "sale_id") REFERENCES "public"."sales"("business_id", "id") ON DELETE CASCADE;



ALTER TABLE ONLY "sales"."sale_requests"
    ADD CONSTRAINT "sale_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE "cashea"."deposit_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "cashea"."order_adjust_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "cashea"."order_attach_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "cashea"."order_void_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "inventory"."entries" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "inventory"."entry_lines" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "inventory"."stock_adjustment_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "private"."cashea_historical_groups" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."app_settings" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "app_settings_select" ON "public"."app_settings" FOR SELECT TO "authenticated" USING (("business_id" = ANY (( SELECT "private"."accessible_business_ids"() AS "accessible_business_ids")::"uuid"[])));



CREATE POLICY "app_settings_update" ON "public"."app_settings" FOR UPDATE TO "authenticated" USING ("private"."can_write_business"("business_id")) WITH CHECK (("private"."can_write_business"("business_id") AND (( SELECT "auth"."uid"() AS "uid") IS NOT NULL) AND ("updated_by" = ( SELECT "auth"."uid"() AS "uid"))));



ALTER TABLE "public"."businesses" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "businesses_select" ON "public"."businesses" FOR SELECT TO "authenticated" USING (("id" = ANY (( SELECT "private"."accessible_business_ids"() AS "accessible_business_ids")::"uuid"[])));



ALTER TABLE "public"."cash_close_previous_versions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cash_close_previous_versions_select" ON "public"."cash_close_previous_versions" FOR SELECT TO "authenticated" USING (("business_id" = ANY (( SELECT "private"."accessible_business_ids"() AS "accessible_business_ids")::"uuid"[])));



ALTER TABLE "public"."cash_closes" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cash_closes_select" ON "public"."cash_closes" FOR SELECT TO "authenticated" USING (("business_id" = ANY (( SELECT "private"."accessible_business_ids"() AS "accessible_business_ids")::"uuid"[])));



ALTER TABLE "public"."cashea_deposits" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cashea_deposits_select" ON "public"."cashea_deposits" FOR SELECT TO "authenticated" USING (("business_id" = ANY (( SELECT "private"."accessible_business_ids"() AS "accessible_business_ids")::"uuid"[])));



ALTER TABLE "public"."cashea_order_adjustments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cashea_order_adjustments_select" ON "public"."cashea_order_adjustments" FOR SELECT TO "authenticated" USING (("business_id" = ANY (( SELECT "private"."accessible_business_ids"() AS "accessible_business_ids")::"uuid"[])));



ALTER TABLE "public"."cashea_order_deposit_reversals" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cashea_order_deposit_reversals_select" ON "public"."cashea_order_deposit_reversals" FOR SELECT TO "authenticated" USING (("business_id" = ANY (( SELECT "private"."accessible_business_ids"() AS "accessible_business_ids")::"uuid"[])));



ALTER TABLE "public"."cashea_orders" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cashea_orders_select" ON "public"."cashea_orders" FOR SELECT TO "authenticated" USING (("business_id" = ANY (( SELECT "private"."accessible_business_ids"() AS "accessible_business_ids")::"uuid"[])));



ALTER TABLE "public"."exchange_rates" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "exchange_rates_insert" ON "public"."exchange_rates" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "private"."has_permission"('operations.use'::"public"."app_permission") AS "has_permission") AND "private"."can_write_business"("business_id") AND (( SELECT "auth"."uid"() AS "uid") IS NOT NULL) AND ("updated_by" = ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "exchange_rates_select" ON "public"."exchange_rates" FOR SELECT TO "authenticated" USING (("business_id" = ANY (( SELECT "private"."accessible_business_ids"() AS "accessible_business_ids")::"uuid"[])));



ALTER TABLE "public"."inventory_movements" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "inventory_movements_insert_entry" ON "public"."inventory_movements" FOR INSERT TO "authenticated" WITH CHECK (("private"."can_write_business"("business_id") AND (( SELECT "auth"."uid"() AS "uid") IS NOT NULL) AND ("user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("type" = 'entry'::"public"."movement_types") AND ("return_id" IS NULL)));



CREATE POLICY "inventory_movements_select" ON "public"."inventory_movements" FOR SELECT TO "authenticated" USING (("business_id" = ANY (( SELECT "private"."accessible_business_ids"() AS "accessible_business_ids")::"uuid"[])));



ALTER TABLE "public"."products" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "products_insert" ON "public"."products" FOR INSERT TO "authenticated" WITH CHECK (("private"."can_write_business"("business_id") AND "active"));



CREATE POLICY "products_select" ON "public"."products" FOR SELECT TO "authenticated" USING (("business_id" = ANY (( SELECT "private"."accessible_business_ids"() AS "accessible_business_ids")::"uuid"[])));



ALTER TABLE "public"."return_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "return_items_select" ON "public"."return_items" FOR SELECT TO "authenticated" USING (("business_id" = ANY (( SELECT "private"."accessible_business_ids"() AS "accessible_business_ids")::"uuid"[])));



ALTER TABLE "public"."returns" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "returns_select" ON "public"."returns" FOR SELECT TO "authenticated" USING (("business_id" = ANY (( SELECT "private"."accessible_business_ids"() AS "accessible_business_ids")::"uuid"[])));



ALTER TABLE "public"."sales" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sales_select" ON "public"."sales" FOR SELECT TO "authenticated" USING (("business_id" = ANY (( SELECT "private"."accessible_business_ids"() AS "accessible_business_ids")::"uuid"[])));



ALTER TABLE "public"."transactions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "transactions_select" ON "public"."transactions" FOR SELECT TO "authenticated" USING (("business_id" = ANY (( SELECT "private"."accessible_business_ids"() AS "accessible_business_ids")::"uuid"[])));



ALTER TABLE "public"."user_business_access" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "user_business_access_select" ON "public"."user_business_access" FOR SELECT TO "authenticated" USING ((( SELECT "private"."has_permission"('users.manage'::"public"."app_permission") AS "has_permission") OR (( SELECT "private"."has_permission"('operations.use'::"public"."app_permission") AS "has_permission") AND ("user_id" = ( SELECT "auth"."uid"() AS "uid")))));



ALTER TABLE "public"."users" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "users_select" ON "public"."users" FOR SELECT TO "authenticated" USING (( SELECT "private"."has_permission"('operations.use'::"public"."app_permission") AS "has_permission"));



ALTER TABLE "returns"."return_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "sales"."sale_requests" ENABLE ROW LEVEL SECURITY;


GRANT USAGE ON SCHEMA "api" TO "authenticated";



GRANT USAGE ON SCHEMA "cashea" TO "authenticated";
GRANT USAGE ON SCHEMA "cashea" TO "service_role";



GRANT USAGE ON SCHEMA "identity" TO "authenticated";
GRANT USAGE ON SCHEMA "identity" TO "service_role";



GRANT USAGE ON SCHEMA "inventory" TO "authenticated";
GRANT USAGE ON SCHEMA "inventory" TO "service_role";



GRANT USAGE ON SCHEMA "private" TO "authenticated";
GRANT USAGE ON SCHEMA "private" TO "service_role";



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



GRANT USAGE ON SCHEMA "returns" TO "authenticated";
GRANT USAGE ON SCHEMA "returns" TO "service_role";



GRANT USAGE ON SCHEMA "sales" TO "authenticated";
GRANT USAGE ON SCHEMA "sales" TO "service_role";



REVOKE ALL ON FUNCTION "api"."adjust_cashea_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_cashea" "jsonb", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."adjust_cashea_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_cashea" "jsonb", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "api"."adjust_cashea_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_cashea" "jsonb", "p_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "api"."adjust_product_stock"("p_business_id" "uuid", "p_request_id" "uuid", "p_product_id" "uuid", "p_expected_stock" integer, "p_new_stock" integer, "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."adjust_product_stock"("p_business_id" "uuid", "p_request_id" "uuid", "p_product_id" "uuid", "p_expected_stock" integer, "p_new_stock" integer, "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "api"."adjust_product_stock"("p_business_id" "uuid", "p_request_id" "uuid", "p_product_id" "uuid", "p_expected_stock" integer, "p_new_stock" integer, "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "api"."attach_cashea_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."attach_cashea_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "api"."attach_cashea_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "api"."confirm_cashea_sale"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb", "p_surcharge_usd" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."confirm_cashea_sale"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb", "p_surcharge_usd" numeric) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."confirm_exchange"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."confirm_exchange"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "api"."confirm_exchange"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text") TO "service_role";



REVOKE ALL ON FUNCTION "api"."confirm_inventory_entry"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."confirm_inventory_entry"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."confirm_sale"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb", "p_exchange_rate" numeric, "p_surcharge_usd" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."confirm_sale"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb", "p_exchange_rate" numeric, "p_surcharge_usd" numeric) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."confirm_standalone_refund"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."confirm_standalone_refund"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "api"."confirm_standalone_refund"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text") TO "service_role";



REVOKE ALL ON FUNCTION "api"."edit_product"("p_business_id" "uuid", "p_product_id" "uuid", "p_code" character varying, "p_description" character varying, "p_price_usd" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."edit_product"("p_business_id" "uuid", "p_product_id" "uuid", "p_code" character varying, "p_description" character varying, "p_price_usd" numeric) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."get_cashea_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."get_cashea_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "api"."get_cashea_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "api"."get_cashea_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."get_cashea_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "api"."get_cashea_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "api"."get_cashea_order_detail"("p_business_id" "uuid", "p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."get_cashea_order_detail"("p_business_id" "uuid", "p_order_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "api"."get_cashea_order_detail"("p_business_id" "uuid", "p_order_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "api"."get_cashea_orders_for_cash_close"("p_business_id" "uuid", "p_date" "date", "p_closed_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."get_cashea_orders_for_cash_close"("p_business_id" "uuid", "p_date" "date", "p_closed_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "api"."get_cashea_orders_for_cash_close"("p_business_id" "uuid", "p_date" "date", "p_closed_at" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "api"."get_cashea_orders_for_reconciliation"("p_business_id" "uuid", "p_from" "date", "p_to" "date", "p_order_numbers" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."get_cashea_orders_for_reconciliation"("p_business_id" "uuid", "p_from" "date", "p_to" "date", "p_order_numbers" "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "api"."get_cashea_orders_for_reconciliation"("p_business_id" "uuid", "p_from" "date", "p_to" "date", "p_order_numbers" "text"[]) TO "service_role";



REVOKE ALL ON FUNCTION "api"."get_cashea_receivable_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."get_cashea_receivable_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "api"."get_cashea_receivable_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "api"."get_cashea_settings"("p_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."get_cashea_settings"("p_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "api"."get_cashea_settings"("p_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "api"."get_current_exchange_rate"("p_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."get_current_exchange_rate"("p_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "api"."get_current_exchange_rate"("p_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "api"."get_inventory_entry"("p_business_id" "uuid", "p_movement_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."get_inventory_entry"("p_business_id" "uuid", "p_movement_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."get_product_history"("p_business_id" "uuid", "p_product_id" "uuid", "p_start_date" "date", "p_end_date" "date", "p_show_all" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."get_product_history"("p_business_id" "uuid", "p_product_id" "uuid", "p_start_date" "date", "p_end_date" "date", "p_show_all" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text", "p_limit" integer) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."get_product_stock_status"("p_business_id" "uuid", "p_product_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."get_product_stock_status"("p_business_id" "uuid", "p_product_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."get_sales_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."get_sales_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "api"."get_sales_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "api"."list_managed_users"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."list_managed_users"() TO "authenticated";



GRANT ALL ON TABLE "public"."users" TO "service_role";



GRANT SELECT("id") ON TABLE "public"."users" TO "authenticated";



GRANT SELECT("fullname") ON TABLE "public"."users" TO "authenticated";



REVOKE ALL ON FUNCTION "api"."my_access"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."my_access"() TO "authenticated";



REVOKE ALL ON FUNCTION "api"."record_exchange_rate"("p_business_id" "uuid", "p_rate" numeric, "p_source" "public"."exchange_modes") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."record_exchange_rate"("p_business_id" "uuid", "p_rate" numeric, "p_source" "public"."exchange_modes") TO "authenticated";
GRANT ALL ON FUNCTION "api"."record_exchange_rate"("p_business_id" "uuid", "p_rate" numeric, "p_source" "public"."exchange_modes") TO "service_role";



REVOKE ALL ON FUNCTION "api"."register_cashea_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_expected_original_net_usd" numeric, "p_applied_rate" numeric, "p_reference" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."register_cashea_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_expected_original_net_usd" numeric, "p_applied_rate" numeric, "p_reference" "text") TO "authenticated";
GRANT ALL ON FUNCTION "api"."register_cashea_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_expected_original_net_usd" numeric, "p_applied_rate" numeric, "p_reference" "text") TO "service_role";



REVOKE ALL ON FUNCTION "api"."register_cashea_deposits"("p_report_business_id" "uuid", "p_request_id" "uuid", "p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_adjustments" "jsonb", "p_adjustment_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."register_cashea_deposits"("p_report_business_id" "uuid", "p_request_id" "uuid", "p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_adjustments" "jsonb", "p_adjustment_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "api"."register_cashea_deposits"("p_report_business_id" "uuid", "p_request_id" "uuid", "p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_adjustments" "jsonb", "p_adjustment_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "api"."revert_cashea_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."revert_cashea_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "api"."revert_cashea_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "api"."set_product_active"("p_business_id" "uuid", "p_product_id" "uuid", "p_active" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."set_product_active"("p_business_id" "uuid", "p_product_id" "uuid", "p_active" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."update_cashea_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."update_cashea_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "api"."update_cashea_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "api"."update_user"("p_user_id" "uuid", "p_fullname" "text", "p_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."update_user"("p_user_id" "uuid", "p_fullname" "text", "p_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."void_cashea_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."void_cashea_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "api"."void_cashea_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."adjust_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_cashea" "jsonb", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."adjust_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_cashea" "jsonb", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "cashea"."adjust_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_cashea" "jsonb", "p_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."adjust_order_receipt"("p_business_id" "uuid", "p_order_id" "uuid", "p_adjustment_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."adjust_order_receipt"("p_business_id" "uuid", "p_order_id" "uuid", "p_adjustment_id" "uuid") TO "service_role";



GRANT SELECT ON TABLE "public"."cashea_order_adjustments" TO "authenticated";
GRANT ALL ON TABLE "public"."cashea_order_adjustments" TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."adjustment_audit_json"("a" "public"."cashea_order_adjustments", "p_operator_fullname" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."adjustment_audit_json"("a" "public"."cashea_order_adjustments", "p_operator_fullname" "text") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."apply_deposit_reversal"("p_business_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."apply_deposit_reversal"("p_business_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."apply_single_deposit"("p_business_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_expected_original_net_usd" numeric, "p_report_business_id" "uuid", "p_entry_adjustments" "jsonb", "p_adjustment_note" "text", "p_require_positive_original_net" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."apply_single_deposit"("p_business_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_expected_original_net_usd" numeric, "p_report_business_id" "uuid", "p_entry_adjustments" "jsonb", "p_adjustment_note" "text", "p_require_positive_original_net" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."attach_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."attach_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "cashea"."attach_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."attach_order_receipt"("p_business_id" "uuid", "p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."attach_order_receipt"("p_business_id" "uuid", "p_order_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."create_order_for_sale"("p_business_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "cashea"."decode_deposit_receipts"("p_payload" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."decode_deposit_receipts"("p_payload" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."deduction_breakdown"("p_total_usd" numeric, "p_financed_usd" numeric, "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_iva_pct" numeric, "p_islr_pct" numeric, "p_initial_coupon_usd" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."deduction_breakdown"("p_total_usd" numeric, "p_financed_usd" numeric, "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_iva_pct" numeric, "p_islr_pct" numeric, "p_initial_coupon_usd" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."deposit_receipt_to_jsonb"("p_deposit_id" "uuid", "p_business_id" "uuid", "p_deposit_date" "date", "p_received_ves" numeric, "p_applied_rate" numeric, "p_original_net_usd" numeric, "p_expected_net_usd" numeric, "p_implied_rate" numeric, "p_difference_usd" numeric, "p_reference" "text", "p_report_business_id" "uuid", "p_report_adjustments" "jsonb", "p_adjustment_note" "text", "p_created_by" "uuid", "p_created_at" timestamp with time zone, "p_order_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."deposit_receipt_to_jsonb"("p_deposit_id" "uuid", "p_business_id" "uuid", "p_deposit_date" "date", "p_received_ves" numeric, "p_applied_rate" numeric, "p_original_net_usd" numeric, "p_expected_net_usd" numeric, "p_implied_rate" numeric, "p_difference_usd" numeric, "p_reference" "text", "p_report_business_id" "uuid", "p_report_adjustments" "jsonb", "p_adjustment_note" "text", "p_created_by" "uuid", "p_created_at" timestamp with time zone, "p_order_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."execute_deposits_batch"("p_canonical_entries" "jsonb", "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_report_business_id" "uuid", "p_adjustment_note" "text", "p_require_positive_original_net" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."execute_deposits_batch"("p_canonical_entries" "jsonb", "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_report_business_id" "uuid", "p_adjustment_note" "text", "p_require_positive_original_net" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."expected_net"("p_total_usd" numeric, "p_financed_usd" numeric, "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_iva_pct" numeric, "p_islr_pct" numeric, "p_initial_coupon_usd" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."expected_net"("p_total_usd" numeric, "p_financed_usd" numeric, "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_iva_pct" numeric, "p_islr_pct" numeric, "p_initial_coupon_usd" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."get_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."get_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "cashea"."get_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."get_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."get_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "cashea"."get_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."get_order_detail"("p_business_id" "uuid", "p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."get_order_detail"("p_business_id" "uuid", "p_order_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "cashea"."get_order_detail"("p_business_id" "uuid", "p_order_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."get_orders_for_cash_close"("p_business_id" "uuid", "p_date" "date", "p_closed_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."get_orders_for_cash_close"("p_business_id" "uuid", "p_date" "date", "p_closed_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "cashea"."get_orders_for_cash_close"("p_business_id" "uuid", "p_date" "date", "p_closed_at" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."get_orders_for_reconciliation"("p_business_id" "uuid", "p_from" "date", "p_to" "date", "p_order_numbers" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."get_orders_for_reconciliation"("p_business_id" "uuid", "p_from" "date", "p_to" "date", "p_order_numbers" "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "cashea"."get_orders_for_reconciliation"("p_business_id" "uuid", "p_from" "date", "p_to" "date", "p_order_numbers" "text"[]) TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."get_receivable_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."get_receivable_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "cashea"."get_receivable_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."get_settings"("p_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."get_settings"("p_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "cashea"."get_settings"("p_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."order_ves_breakdown"("p_total_usd" numeric, "p_paid_today_usd" numeric, "p_receivable_usd" numeric, "p_exchange_rate" numeric, "p_sale_total_usd" numeric) FROM PUBLIC;



REVOKE ALL ON FUNCTION "cashea"."pending_rate_groups"("p_business_id" "uuid", "p_from" "date", "p_to" "date", "p_order_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."pending_rate_groups"("p_business_id" "uuid", "p_from" "date", "p_to" "date", "p_order_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."prepare_deposits_batch"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_report_business_id" "uuid", "p_adjustments" "jsonb", "p_adjustment_note" "text", "p_require_original_net" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."prepare_deposits_batch"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_report_business_id" "uuid", "p_adjustments" "jsonb", "p_adjustment_note" "text", "p_require_original_net" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."register_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_expected_original_net_usd" numeric, "p_applied_rate" numeric, "p_reference" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."register_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_expected_original_net_usd" numeric, "p_applied_rate" numeric, "p_reference" "text") TO "authenticated";
GRANT ALL ON FUNCTION "cashea"."register_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_expected_original_net_usd" numeric, "p_applied_rate" numeric, "p_reference" "text") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."register_deposits"("p_report_business_id" "uuid", "p_request_id" "uuid", "p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_adjustments" "jsonb", "p_adjustment_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."register_deposits"("p_report_business_id" "uuid", "p_request_id" "uuid", "p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_adjustments" "jsonb", "p_adjustment_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "cashea"."register_deposits"("p_report_business_id" "uuid", "p_request_id" "uuid", "p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_adjustments" "jsonb", "p_adjustment_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."revert_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."revert_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "cashea"."revert_deposit"("p_business_id" "uuid", "p_request_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."update_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."update_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "cashea"."update_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."validate_and_normalize_adjustments"("p_adjustments" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."validate_and_normalize_adjustments"("p_adjustments" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."validate_deposit_order_ids"("p_order_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."validate_deposit_order_ids"("p_order_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."validate_deposit_scalar_inputs"("p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."validate_deposit_scalar_inputs"("p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."void_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."void_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "cashea"."void_order"("p_business_id" "uuid", "p_request_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "cashea"."void_order_receipt"("p_business_id" "uuid", "p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "cashea"."void_order_receipt"("p_business_id" "uuid", "p_order_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "identity"."list_managed_users"() FROM PUBLIC;
GRANT ALL ON FUNCTION "identity"."list_managed_users"() TO "authenticated";
GRANT ALL ON FUNCTION "identity"."list_managed_users"() TO "service_role";



REVOKE ALL ON FUNCTION "identity"."my_access"() FROM PUBLIC;
GRANT ALL ON FUNCTION "identity"."my_access"() TO "authenticated";
GRANT ALL ON FUNCTION "identity"."my_access"() TO "service_role";



REVOKE ALL ON FUNCTION "identity"."replace_user_business_access"("p_user_id" "uuid", "p_target_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "identity"."set_user_business_access"("p_user_id" "uuid", "p_business_ids" "uuid"[], "p_default_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "identity"."set_user_business_access"("p_user_id" "uuid", "p_business_ids" "uuid"[], "p_default_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "identity"."set_user_business_access"("p_user_id" "uuid", "p_business_ids" "uuid"[], "p_default_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "identity"."update_user"("p_user_id" "uuid", "p_fullname" "text", "p_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "identity"."update_user"("p_user_id" "uuid", "p_fullname" "text", "p_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "identity"."update_user"("p_user_id" "uuid", "p_fullname" "text", "p_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "identity"."validate_business_access_payload"("p_target_role" "public"."roles", "p_business_ids" "uuid"[], "p_default_business_id" "uuid", "p_is_active" boolean) FROM PUBLIC;



GRANT ALL ON TABLE "public"."inventory_movements" TO "service_role";
GRANT SELECT,INSERT ON TABLE "public"."inventory_movements" TO "authenticated";



REVOKE ALL ON FUNCTION "inventory"."adjust_product_stock"("p_business_id" "uuid", "p_request_id" "uuid", "p_product_id" "uuid", "p_expected_stock" integer, "p_new_stock" integer, "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "inventory"."adjust_product_stock"("p_business_id" "uuid", "p_request_id" "uuid", "p_product_id" "uuid", "p_expected_stock" integer, "p_new_stock" integer, "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "inventory"."adjust_product_stock"("p_business_id" "uuid", "p_request_id" "uuid", "p_product_id" "uuid", "p_expected_stock" integer, "p_new_stock" integer, "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "inventory"."apply_commercial_exit"("p_business_id" "uuid", "p_product_id" "uuid", "p_quantity" integer, "p_price_usd" numeric, "p_user_id" "uuid", "p_sale_id" "uuid", "p_return_id" "uuid", "p_date" "date", "p_time" time without time zone, "p_created_at" timestamp with time zone) FROM PUBLIC;



REVOKE ALL ON FUNCTION "inventory"."apply_entry_line"("p_entry" "inventory"."entries", "p_number" integer, "p_line" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "inventory"."capture_product_identity"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "inventory"."confirm_entry"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "inventory"."confirm_entry"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "inventory"."edit_product"("p_business_id" "uuid", "p_product_id" "uuid", "p_code" character varying, "p_description" character varying, "p_price_usd" numeric, "p_stock" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "inventory"."edit_product"("p_business_id" "uuid", "p_product_id" "uuid", "p_code" character varying, "p_description" character varying, "p_price_usd" numeric, "p_stock" integer) TO "authenticated";
GRANT ALL ON FUNCTION "inventory"."edit_product"("p_business_id" "uuid", "p_product_id" "uuid", "p_code" character varying, "p_description" character varying, "p_price_usd" numeric, "p_stock" integer) TO "service_role";



REVOKE ALL ON FUNCTION "inventory"."entry_receipt_lines"("p_business_id" "uuid", "p_entry_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "inventory"."get_entry"("p_business_id" "uuid", "p_movement_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "inventory"."get_entry"("p_business_id" "uuid", "p_movement_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "inventory"."get_product_history"("p_business_id" "uuid", "p_product_id" "uuid", "p_start_date" "date", "p_end_date" "date", "p_show_all" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "inventory"."get_product_history"("p_business_id" "uuid", "p_product_id" "uuid", "p_start_date" "date", "p_end_date" "date", "p_show_all" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "inventory"."get_product_history"("p_business_id" "uuid", "p_product_id" "uuid", "p_start_date" "date", "p_end_date" "date", "p_show_all" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "inventory"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text", "p_limit" integer, "p_anchor_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "inventory"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text", "p_limit" integer, "p_anchor_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "inventory"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text", "p_limit" integer, "p_anchor_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "inventory"."get_product_stock_status"("p_business_id" "uuid", "p_product_id" "uuid", "p_anchor_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "inventory"."get_product_stock_status"("p_business_id" "uuid", "p_product_id" "uuid", "p_anchor_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "inventory"."get_product_stock_status"("p_business_id" "uuid", "p_product_id" "uuid", "p_anchor_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "inventory"."is_low_stock"("p_active" boolean, "p_stock" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "inventory"."is_low_stock"("p_active" boolean, "p_stock" integer) TO "authenticated";
GRANT ALL ON FUNCTION "inventory"."is_low_stock"("p_active" boolean, "p_stock" integer) TO "service_role";



REVOKE ALL ON FUNCTION "inventory"."log_product_entry"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "inventory"."set_product_active"("p_business_id" "uuid", "p_product_id" "uuid", "p_active" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "inventory"."set_product_active"("p_business_id" "uuid", "p_product_id" "uuid", "p_active" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "inventory"."set_product_active"("p_business_id" "uuid", "p_product_id" "uuid", "p_active" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "inventory"."stock_movement_time"("p_business_id" "uuid", "p_product_id" "uuid", "p_requested_at" timestamp with time zone) FROM PUBLIC;



REVOKE ALL ON FUNCTION "inventory"."sync_stock_on_entry_movement"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."accessible_business_ids"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."accessible_business_ids"() TO "authenticated";
GRANT ALL ON FUNCTION "private"."accessible_business_ids"() TO "service_role";



REVOKE ALL ON FUNCTION "private"."adjust_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_order_number" "text", "p_invoice_number" "text", "p_total_usd" numeric, "p_paid_today_usd" numeric, "p_financed_usd" numeric, "p_note" "text", "p_coupon_usd" numeric, "p_initial_coupon_usd" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."adjust_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_order_number" "text", "p_invoice_number" "text", "p_total_usd" numeric, "p_paid_today_usd" numeric, "p_financed_usd" numeric, "p_note" "text", "p_coupon_usd" numeric, "p_initial_coupon_usd" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "private"."adjust_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_order_number" "text", "p_invoice_number" "text", "p_total_usd" numeric, "p_paid_today_usd" numeric, "p_financed_usd" numeric, "p_note" "text", "p_coupon_usd" numeric, "p_initial_coupon_usd" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "private"."allocate_ves_amounts"("p_amounts_usd" numeric[], "p_exchange_rate" numeric) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."archive_cash_close_version"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."attach_cashea_order"("p_business_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."attach_cashea_order"("p_business_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "private"."attach_cashea_order"("p_business_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "private"."business_today"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."can_write_business"("p_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."can_write_business"("p_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "private"."can_write_business"("p_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "private"."cashea_advance_discount"("financed_usd" numeric, "advance_fee_pct" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."cashea_advance_discount"("financed_usd" numeric, "advance_fee_pct" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "private"."cashea_deduction_breakdown"("p_total_usd" numeric, "p_financed_usd" numeric, "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_iva_pct" numeric, "p_islr_pct" numeric, "p_initial_coupon_usd" numeric) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."cashea_expected_net"("p_total_usd" numeric, "p_financed_usd" numeric, "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_iva_pct" numeric, "p_islr_pct" numeric, "p_initial_coupon_usd" numeric) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."cashea_pending_rate_groups"("p_business_id" "uuid", "p_from" "date", "p_to" "date", "p_order_ids" "uuid"[]) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_historical_cashea_group"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."create_cashea_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."create_cashea_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "private"."create_cashea_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "private"."create_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."create_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "private"."create_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric) TO "service_role";



GRANT ALL ON TABLE "public"."exchange_rates" TO "service_role";
GRANT SELECT,INSERT ON TABLE "public"."exchange_rates" TO "authenticated";



REVOKE ALL ON FUNCTION "private"."current_exchange_rate"("p_business_id" "uuid") FROM PUBLIC;



GRANT ALL ON TABLE "public"."cash_closes" TO "service_role";
GRANT SELECT ON TABLE "public"."cash_closes" TO "authenticated";



REVOKE ALL ON FUNCTION "private"."generate_daily_cash_close"("p_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."generate_daily_cash_close"("p_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "private"."generate_daily_cash_close"("p_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "private"."get_cash_close_summary"("p_business_id" "uuid", "p_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."get_cash_close_summary"("p_business_id" "uuid", "p_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "private"."get_cash_close_summary"("p_business_id" "uuid", "p_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "private"."get_cashea_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."get_cashea_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "private"."get_cashea_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "private"."get_cashea_rates"("p_business_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."get_cashea_receivable_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."get_cashea_receivable_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "private"."get_cashea_receivable_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "private"."get_current_exchange_rate"("p_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."get_current_exchange_rate"("p_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "private"."get_current_exchange_rate"("p_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "private"."get_dashboard_daily_metrics"("p_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."get_dashboard_daily_metrics"("p_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "private"."get_dashboard_daily_metrics"("p_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "private"."get_dashboard_sales_period"("p_business_id" "uuid", "p_period" "text", "p_anchor_date" "date", "p_start_date" "date", "p_end_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."get_dashboard_sales_period"("p_business_id" "uuid", "p_period" "text", "p_anchor_date" "date", "p_start_date" "date", "p_end_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "private"."get_dashboard_sales_period"("p_business_id" "uuid", "p_period" "text", "p_anchor_date" "date", "p_start_date" "date", "p_end_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "private"."get_dashboard_top_products"("p_business_id" "uuid", "p_period" "text", "p_rank_by" "text", "p_anchor_date" "date", "p_start_date" "date", "p_end_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."get_dashboard_top_products"("p_business_id" "uuid", "p_period" "text", "p_rank_by" "text", "p_anchor_date" "date", "p_start_date" "date", "p_end_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "private"."get_dashboard_top_products"("p_business_id" "uuid", "p_period" "text", "p_rank_by" "text", "p_anchor_date" "date", "p_start_date" "date", "p_end_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "private"."get_product_stagnation"("p_business_id" "uuid", "p_product_id" "uuid", "p_anchor_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."get_product_stagnation"("p_business_id" "uuid", "p_product_id" "uuid", "p_anchor_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "private"."get_product_stagnation"("p_business_id" "uuid", "p_product_id" "uuid", "p_anchor_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "private"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text", "p_limit" integer, "p_anchor_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text", "p_limit" integer, "p_anchor_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "private"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text", "p_limit" integer, "p_anchor_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "private"."get_sales_period_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."get_sales_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."get_sales_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "private"."get_sales_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "private"."get_unclosed_cash_close_days"("p_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."get_unclosed_cash_close_days"("p_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "private"."get_unclosed_cash_close_days"("p_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "private"."handle_new_user"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."has_business_access"("p_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."has_business_access"("p_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "private"."has_business_access"("p_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "private"."has_permission"("p_permission" "public"."app_permission") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."has_permission"("p_permission" "public"."app_permission") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."insert_cashea_order"("p_business_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."permissions_for"("p_role" "public"."roles") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."process_cashea_return"("p_business_id" "uuid", "p_order_id" "uuid", "p_mode" "text", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_note" "text", "p_new_items" "jsonb", "p_new_cashea" "jsonb", "p_use_order_total_credit" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."process_cashea_return"("p_business_id" "uuid", "p_order_id" "uuid", "p_mode" "text", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_note" "text", "p_new_items" "jsonb", "p_new_cashea" "jsonb", "p_use_order_total_credit" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "private"."process_cashea_return"("p_business_id" "uuid", "p_order_id" "uuid", "p_mode" "text", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_note" "text", "p_new_items" "jsonb", "p_new_cashea" "jsonb", "p_use_order_total_credit" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "private"."process_return"("p_business_id" "uuid", "p_type" "text", "p_returned_items" "jsonb", "p_new_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text", "p_origin_sale_id" "uuid", "p_pending_cashea_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."process_return"("p_business_id" "uuid", "p_type" "text", "p_returned_items" "jsonb", "p_new_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text", "p_origin_sale_id" "uuid", "p_pending_cashea_order_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "private"."process_return"("p_business_id" "uuid", "p_type" "text", "p_returned_items" "jsonb", "p_new_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text", "p_origin_sale_id" "uuid", "p_pending_cashea_order_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "private"."process_return_item"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."process_sale_transaction"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."record_exchange_rate"("p_business_id" "uuid", "p_rate" numeric, "p_source" "public"."exchange_modes") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."record_exchange_rate"("p_business_id" "uuid", "p_rate" numeric, "p_source" "public"."exchange_modes") TO "authenticated";
GRANT ALL ON FUNCTION "private"."record_exchange_rate"("p_business_id" "uuid", "p_rate" numeric, "p_source" "public"."exchange_modes") TO "service_role";



REVOKE ALL ON FUNCTION "private"."register_adjusted_cashea_deposits"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_report_business_id" "uuid", "p_adjustments" "jsonb", "p_note" "text", "p_applied_rate" numeric, "p_reference" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."register_adjusted_cashea_deposits"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_report_business_id" "uuid", "p_adjustments" "jsonb", "p_note" "text", "p_applied_rate" numeric, "p_reference" "text") TO "authenticated";
GRANT ALL ON FUNCTION "private"."register_adjusted_cashea_deposits"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_report_business_id" "uuid", "p_adjustments" "jsonb", "p_note" "text", "p_applied_rate" numeric, "p_reference" "text") TO "service_role";



REVOKE ALL ON FUNCTION "private"."register_cashea_deposit"("p_business_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."register_cashea_deposit"("p_business_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text") TO "authenticated";
GRANT ALL ON FUNCTION "private"."register_cashea_deposit"("p_business_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text") TO "service_role";



REVOKE ALL ON FUNCTION "private"."register_cashea_deposits_across_businesses"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_report_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."register_cashea_deposits_across_businesses"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_report_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "private"."register_cashea_deposits_across_businesses"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_report_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "private"."remember_cashea_order_deposit"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."require_business_permission"("p_business_id" "uuid", "p_permission" "public"."app_permission", "p_error_message" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."require_business_read_access"("p_business_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."require_business_write_access"("p_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."require_business_write_access"("p_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "private"."require_business_write_access"("p_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "private"."revert_cashea_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."revert_cashea_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "private"."revert_cashea_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "private"."round_money"("p_amount" numeric) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."update_cashea_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."update_cashea_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "private"."update_cashea_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "private"."usd_to_ves"("p_amount_usd" numeric, "p_exchange_rate" numeric) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."validate_cashea_order_input"("p_cashea" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."validate_cashea_order_values"("p_order_number" "text", "p_invoice_number" "text", "p_total_usd" numeric, "p_paid_today_usd" numeric, "p_financed_usd" numeric, "p_coupon_usd" numeric, "p_initial_coupon_usd" numeric) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."validate_cashea_receivable_cap"("p_financed_usd" numeric, "p_initial_coupon_usd" numeric, "p_sale_total_usd" numeric) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."validate_exchange_rate"("p_rate" numeric) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."validate_money_amount"("p_amount" numeric, "p_label" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."ves_to_usd"("p_amount_ves" numeric, "p_exchange_rate" numeric) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."void_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."void_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "private"."void_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."adjust_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_order_number" "text", "p_invoice_number" "text", "p_total_usd" numeric, "p_paid_today_usd" numeric, "p_financed_usd" numeric, "p_note" "text", "p_coupon_usd" numeric, "p_initial_coupon_usd" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."adjust_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_order_number" "text", "p_invoice_number" "text", "p_total_usd" numeric, "p_paid_today_usd" numeric, "p_financed_usd" numeric, "p_note" "text", "p_coupon_usd" numeric, "p_initial_coupon_usd" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."adjust_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_order_number" "text", "p_invoice_number" "text", "p_total_usd" numeric, "p_paid_today_usd" numeric, "p_financed_usd" numeric, "p_note" "text", "p_coupon_usd" numeric, "p_initial_coupon_usd" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "public"."adjust_product_stock"("p_business_id" "uuid", "p_product_id" "uuid", "p_expected_stock" integer, "p_new_stock" integer, "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."adjust_product_stock"("p_business_id" "uuid", "p_product_id" "uuid", "p_expected_stock" integer, "p_new_stock" integer, "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."adjust_product_stock"("p_business_id" "uuid", "p_product_id" "uuid", "p_expected_stock" integer, "p_new_stock" integer, "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_set_user_business_access"("p_user_id" "uuid", "p_business_ids" "uuid"[], "p_default_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_set_user_business_access"("p_user_id" "uuid", "p_business_ids" "uuid"[], "p_default_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_set_user_business_access"("p_user_id" "uuid", "p_business_ids" "uuid"[], "p_default_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_update_user"("p_user_id" "uuid", "p_fullname" "text", "p_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_update_user"("p_user_id" "uuid", "p_fullname" "text", "p_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_update_user"("p_user_id" "uuid", "p_fullname" "text", "p_role" "public"."roles", "p_is_active" boolean, "p_business_ids" "uuid"[], "p_default_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."attach_cashea_order"("p_business_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."attach_cashea_order"("p_business_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."attach_cashea_order"("p_business_id" "uuid", "p_sale_id" "uuid", "p_cashea" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_cashea_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_cashea_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_cashea_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_sale"("p_business_id" "uuid", "p_items" "jsonb", "p_exchange_rate" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "public"."edit_product"("p_business_id" "uuid", "p_product_id" "uuid", "p_code" character varying, "p_description" character varying, "p_price_usd" numeric, "p_stock" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."edit_product"("p_business_id" "uuid", "p_product_id" "uuid", "p_code" character varying, "p_description" character varying, "p_price_usd" numeric, "p_stock" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."edit_product"("p_business_id" "uuid", "p_product_id" "uuid", "p_code" character varying, "p_description" character varying, "p_price_usd" numeric, "p_stock" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."generate_daily_cash_close"("p_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."generate_daily_cash_close"("p_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_daily_cash_close"("p_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_cash_close_summary"("p_business_id" "uuid", "p_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_cash_close_summary"("p_business_id" "uuid", "p_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_cash_close_summary"("p_business_id" "uuid", "p_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_cashea_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_cashea_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_cashea_collection_status"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_cashea_receivable_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_cashea_receivable_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_cashea_receivable_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_dashboard_daily_metrics"("p_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_dashboard_daily_metrics"("p_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_dashboard_daily_metrics"("p_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_dashboard_sales_period"("p_business_id" "uuid", "p_period" "text", "p_start_date" "date", "p_end_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_dashboard_sales_period"("p_business_id" "uuid", "p_period" "text", "p_start_date" "date", "p_end_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_dashboard_sales_period"("p_business_id" "uuid", "p_period" "text", "p_start_date" "date", "p_end_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_dashboard_top_products"("p_business_id" "uuid", "p_period" "text", "p_rank_by" "text", "p_start_date" "date", "p_end_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_dashboard_top_products"("p_business_id" "uuid", "p_period" "text", "p_rank_by" "text", "p_start_date" "date", "p_end_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_dashboard_top_products"("p_business_id" "uuid", "p_period" "text", "p_rank_by" "text", "p_start_date" "date", "p_end_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_product_history"("p_business_id" "uuid", "p_product_id" "uuid", "p_start_date" "date", "p_end_date" "date", "p_show_all" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_product_history"("p_business_id" "uuid", "p_product_id" "uuid", "p_start_date" "date", "p_end_date" "date", "p_show_all" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_product_history"("p_business_id" "uuid", "p_product_id" "uuid", "p_start_date" "date", "p_end_date" "date", "p_show_all" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_product_stagnation"("p_business_id" "uuid", "p_product_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_product_stagnation"("p_business_id" "uuid", "p_product_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_product_stagnation"("p_business_id" "uuid", "p_product_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text", "p_limit" integer, "p_created_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text", "p_limit" integer, "p_created_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_product_stock_alerts"("p_business_id" "uuid", "p_alert_type" "text", "p_limit" integer, "p_created_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_sales_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_sales_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_sales_summary"("p_business_id" "uuid", "p_from" "date", "p_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_unclosed_cash_close_days"("p_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_unclosed_cash_close_days"("p_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_unclosed_cash_close_days"("p_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_managed_users"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_managed_users"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."my_access"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."my_access"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."process_cashea_return"("p_business_id" "uuid", "p_order_id" "uuid", "p_mode" "text", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_note" "text", "p_new_items" "jsonb", "p_new_cashea" "jsonb", "p_use_order_total_credit" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."process_cashea_return"("p_business_id" "uuid", "p_order_id" "uuid", "p_mode" "text", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_note" "text", "p_new_items" "jsonb", "p_new_cashea" "jsonb", "p_use_order_total_credit" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."process_cashea_return"("p_business_id" "uuid", "p_order_id" "uuid", "p_mode" "text", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_note" "text", "p_new_items" "jsonb", "p_new_cashea" "jsonb", "p_use_order_total_credit" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."process_return"("p_business_id" "uuid", "p_type" "text", "p_returned_items" "jsonb", "p_new_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text", "p_origin_sale_id" "uuid", "p_pending_cashea_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."process_return"("p_business_id" "uuid", "p_type" "text", "p_returned_items" "jsonb", "p_new_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text", "p_origin_sale_id" "uuid", "p_pending_cashea_order_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."process_return"("p_business_id" "uuid", "p_type" "text", "p_returned_items" "jsonb", "p_new_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text", "p_origin_sale_id" "uuid", "p_pending_cashea_order_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."register_adjusted_cashea_deposits"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_report_business_id" "uuid", "p_adjustments" "jsonb", "p_note" "text", "p_applied_rate" numeric, "p_reference" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."register_adjusted_cashea_deposits"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_report_business_id" "uuid", "p_adjustments" "jsonb", "p_note" "text", "p_applied_rate" numeric, "p_reference" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."register_adjusted_cashea_deposits"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_report_business_id" "uuid", "p_adjustments" "jsonb", "p_note" "text", "p_applied_rate" numeric, "p_reference" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."register_cashea_deposit"("p_business_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."register_cashea_deposit"("p_business_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."register_cashea_deposit"("p_business_id" "uuid", "p_order_ids" "uuid"[], "p_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."register_cashea_deposits_across_businesses"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_report_business_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."register_cashea_deposits_across_businesses"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_report_business_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."register_cashea_deposits_across_businesses"("p_entries" "jsonb", "p_total_received_ves" numeric, "p_deposit_date" "date", "p_applied_rate" numeric, "p_reference" "text", "p_report_business_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."revert_cashea_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."revert_cashea_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."revert_cashea_deposit"("p_business_id" "uuid", "p_deposit_id" "uuid", "p_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_product_active"("p_business_id" "uuid", "p_product_id" "uuid", "p_active" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_product_active"("p_business_id" "uuid", "p_product_id" "uuid", "p_active" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_product_active"("p_business_id" "uuid", "p_product_id" "uuid", "p_active" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."update_cashea_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_cashea_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_cashea_settings"("p_business_id" "uuid", "p_service_fee_pct" numeric, "p_advance_fee_pct" numeric, "p_apply_to_pending" boolean, "p_iva_pct" numeric, "p_islr_pct" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "public"."void_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."void_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."void_cashea_order"("p_business_id" "uuid", "p_order_id" "uuid", "p_reason" "public"."cashea_void_reason", "p_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "returns"."assert_origin_sale_compatible"("p_business_id" "uuid", "p_sale_id" "uuid", "p_allow_collected_cashea" boolean) FROM PUBLIC;



REVOKE ALL ON FUNCTION "returns"."confirm_exchange"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "returns"."confirm_exchange"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "returns"."confirm_exchange"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text") TO "service_role";



REVOKE ALL ON FUNCTION "returns"."confirm_standalone_refund"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "returns"."confirm_standalone_refund"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "returns"."confirm_standalone_refund"("p_business_id" "uuid", "p_request_id" "uuid", "p_returned_items" "jsonb", "p_exchange_rate" numeric, "p_notes" "text") TO "service_role";



REVOKE ALL ON FUNCTION "returns"."delivery_kind"("p_sale_id" "uuid", "p_return_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "returns"."delivery_kind"("p_sale_id" "uuid", "p_return_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "returns"."delivery_kind"("p_sale_id" "uuid", "p_return_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "returns"."enforce_return_item_origin"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "returns"."insert_returned_items"("p_business_id" "uuid", "p_return_id" "uuid", "p_normalized_items" "jsonb", "p_line_totals_usd" numeric[], "p_allocated_line_ves" numeric[], "p_exchange_rate" numeric, "p_line_label" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "returns"."lock_and_validate_origins"("p_business_id" "uuid", "p_normalized_items" "jsonb", "p_origin_transaction_ids" "uuid"[], "p_line_label" "text", "p_allow_collected_cashea" boolean) FROM PUBLIC;



REVOKE ALL ON FUNCTION "returns"."validate_return_lines"("p_items" "jsonb", "p_empty_message" "text", "p_line_label" "text", "p_total_label" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "returns"."validate_returned_lines"("p_business_id" "uuid", "p_items" "jsonb", "p_empty_message" "text", "p_line_label" "text", "p_total_label" "text", "p_allow_collected_cashea" boolean) FROM PUBLIC;



REVOKE ALL ON FUNCTION "sales"."cashea_sale_receipt"("p_business_id" "uuid", "p_sale_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "sales"."confirm_cashea_sale"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb", "p_surcharge_usd" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "sales"."confirm_cashea_sale"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb", "p_exchange_rate" numeric, "p_cashea" "jsonb", "p_surcharge_usd" numeric) TO "authenticated";



REVOKE ALL ON FUNCTION "sales"."confirm_sale"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb", "p_exchange_rate" numeric, "p_surcharge_usd" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "sales"."confirm_sale"("p_business_id" "uuid", "p_request_id" "uuid", "p_lines" "jsonb", "p_exchange_rate" numeric, "p_surcharge_usd" numeric) TO "authenticated";



REVOKE ALL ON FUNCTION "sales"."default_transaction_total_ves"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "sales"."sale_receipt"("p_business_id" "uuid", "p_sale_id" "uuid") FROM PUBLIC;



GRANT ALL ON TABLE "public"."businesses" TO "service_role";
GRANT SELECT ON TABLE "public"."businesses" TO "authenticated";



GRANT SELECT ON TABLE "api"."accessible_businesses" TO "authenticated";



GRANT ALL ON TABLE "public"."returns" TO "service_role";
GRANT SELECT ON TABLE "public"."returns" TO "authenticated";



GRANT SELECT ON TABLE "public"."sales" TO "authenticated";
GRANT ALL ON TABLE "public"."sales" TO "service_role";



GRANT ALL ON TABLE "public"."transactions" TO "service_role";
GRANT SELECT ON TABLE "public"."transactions" TO "authenticated";



GRANT SELECT ON TABLE "sales"."billed_operations" TO "authenticated";
GRANT SELECT ON TABLE "sales"."billed_operations" TO "service_role";



GRANT SELECT ON TABLE "api"."billed_operations" TO "authenticated";



GRANT SELECT ON TABLE "public"."cashea_deposits" TO "authenticated";
GRANT ALL ON TABLE "public"."cashea_deposits" TO "service_role";



GRANT SELECT ON TABLE "public"."cashea_orders" TO "authenticated";
GRANT ALL ON TABLE "public"."cashea_orders" TO "service_role";



GRANT SELECT ON TABLE "cashea"."orders" TO "authenticated";
GRANT SELECT ON TABLE "cashea"."orders" TO "service_role";



GRANT SELECT ON TABLE "cashea"."commercial_orders" TO "authenticated";
GRANT SELECT ON TABLE "cashea"."commercial_orders" TO "service_role";



GRANT SELECT ON TABLE "api"."cashea_commercial_orders" TO "authenticated";
GRANT SELECT ON TABLE "api"."cashea_commercial_orders" TO "service_role";



GRANT SELECT ON TABLE "api"."cashea_orders" TO "authenticated";
GRANT SELECT ON TABLE "api"."cashea_orders" TO "service_role";



GRANT ALL ON TABLE "public"."products" TO "service_role";
GRANT SELECT,INSERT ON TABLE "public"."products" TO "authenticated";



GRANT SELECT ON TABLE "api"."entry_products" TO "authenticated";



GRANT SELECT ON TABLE "api"."exchange_rates" TO "authenticated";



GRANT ALL ON TABLE "public"."return_items" TO "service_role";
GRANT SELECT ON TABLE "public"."return_items" TO "authenticated";



GRANT SELECT ON TABLE "returns"."return_lines" TO "authenticated";
GRANT SELECT ON TABLE "returns"."return_lines" TO "service_role";



GRANT SELECT ON TABLE "api"."return_lines" TO "authenticated";
GRANT SELECT ON TABLE "api"."return_lines" TO "service_role";



GRANT SELECT ON TABLE "returns"."returnable_deliveries" TO "authenticated";
GRANT SELECT ON TABLE "returns"."returnable_deliveries" TO "service_role";



GRANT SELECT ON TABLE "api"."returnable_deliveries" TO "authenticated";
GRANT SELECT ON TABLE "api"."returnable_deliveries" TO "service_role";



GRANT SELECT ON TABLE "sales"."sale_lines" TO "authenticated";
GRANT SELECT ON TABLE "sales"."sale_lines" TO "service_role";



GRANT SELECT ON TABLE "api"."sale_lines" TO "authenticated";



GRANT SELECT ON TABLE "sales"."sales" TO "authenticated";
GRANT SELECT ON TABLE "sales"."sales" TO "service_role";



GRANT SELECT ON TABLE "api"."sales" TO "authenticated";



GRANT ALL ON TABLE "cashea"."deposit_requests" TO "service_role";



GRANT ALL ON TABLE "cashea"."order_adjust_requests" TO "service_role";



GRANT ALL ON TABLE "cashea"."order_attach_requests" TO "service_role";



GRANT ALL ON TABLE "cashea"."order_void_requests" TO "service_role";



GRANT ALL ON TABLE "public"."app_settings" TO "service_role";
GRANT SELECT ON TABLE "public"."app_settings" TO "authenticated";



GRANT UPDATE("exchange_rate_mode") ON TABLE "public"."app_settings" TO "authenticated";



GRANT UPDATE("updated_by") ON TABLE "public"."app_settings" TO "authenticated";



GRANT UPDATE("updated_at") ON TABLE "public"."app_settings" TO "authenticated";



GRANT SELECT ON TABLE "public"."cash_close_previous_versions" TO "authenticated";



GRANT SELECT ON TABLE "public"."cashea_order_deposit_reversals" TO "authenticated";
GRANT ALL ON TABLE "public"."cashea_order_deposit_reversals" TO "service_role";



GRANT ALL ON SEQUENCE "public"."new_user_fallback_seq" TO "service_role";



GRANT ALL ON TABLE "public"."user_business_access" TO "service_role";
GRANT SELECT ON TABLE "public"."user_business_access" TO "authenticated";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";







