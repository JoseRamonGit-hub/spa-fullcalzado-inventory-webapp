-- Issue #155: Conciliar y revertir un Depósito Cashea (contratos cashea + api con idempotencia)

CREATE TABLE IF NOT EXISTS cashea.deposit_requests (
  business_id uuid NOT NULL,
  user_id uuid NOT NULL,
  request_id uuid NOT NULL,
  operation_kind text NOT NULL,
  request_payload jsonb NOT NULL,
  result_payload jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT deposit_requests_pkey PRIMARY KEY (business_id, user_id, request_id),
  CONSTRAINT deposit_requests_operation_kind_check
    CHECK (operation_kind = ANY (ARRAY['register_deposit'::text, 'register_deposits'::text, 'revert_deposit'::text])),
  CONSTRAINT deposit_requests_business_id_fkey
    FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE CASCADE,
  CONSTRAINT deposit_requests_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE
);

ALTER TABLE cashea.deposit_requests OWNER TO postgres;
ALTER TABLE cashea.deposit_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE cashea.deposit_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE cashea.deposit_requests TO service_role;

CREATE OR REPLACE FUNCTION cashea.validate_deposit_order_ids(p_order_ids uuid[])
RETURNS uuid[]
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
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

ALTER FUNCTION cashea.validate_deposit_order_ids(uuid[]) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.validate_deposit_order_ids(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION cashea.validate_deposit_order_ids(uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION cashea.validate_deposit_scalar_inputs(
  p_received_ves numeric,
  p_deposit_date date,
  p_applied_rate numeric DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path TO ''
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

ALTER FUNCTION cashea.validate_deposit_scalar_inputs(numeric, date, numeric) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.validate_deposit_scalar_inputs(numeric, date, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION cashea.validate_deposit_scalar_inputs(numeric, date, numeric) TO service_role;

CREATE OR REPLACE FUNCTION cashea.validate_and_normalize_adjustments(p_adjustments jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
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

ALTER FUNCTION cashea.validate_and_normalize_adjustments(jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.validate_and_normalize_adjustments(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION cashea.validate_and_normalize_adjustments(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION cashea.deposit_receipt_to_jsonb(
  p_deposit_id uuid,
  p_business_id uuid,
  p_deposit_date date,
  p_received_ves numeric,
  p_applied_rate numeric,
  p_original_net_usd numeric,
  p_expected_net_usd numeric,
  p_implied_rate numeric,
  p_difference_usd numeric,
  p_reference text,
  p_report_business_id uuid,
  p_report_adjustments jsonb,
  p_adjustment_note text,
  p_created_by uuid,
  p_created_at timestamp with time zone,
  p_order_ids uuid[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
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

ALTER FUNCTION cashea.deposit_receipt_to_jsonb(uuid, uuid, date, numeric, numeric, numeric, numeric, numeric, numeric, text, uuid, jsonb, text, uuid, timestamp with time zone, uuid[]) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.deposit_receipt_to_jsonb(uuid, uuid, date, numeric, numeric, numeric, numeric, numeric, numeric, text, uuid, jsonb, text, uuid, timestamp with time zone, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION cashea.deposit_receipt_to_jsonb(uuid, uuid, date, numeric, numeric, numeric, numeric, numeric, numeric, text, uuid, jsonb, text, uuid, timestamp with time zone, uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION cashea.decode_deposit_receipts(p_payload jsonb)
RETURNS TABLE(
  deposit_id uuid,
  business_id uuid,
  deposit_date date,
  received_ves numeric,
  applied_rate numeric,
  original_net_usd numeric,
  expected_net_usd numeric,
  implied_rate numeric,
  difference_usd numeric,
  reference text,
  report_business_id uuid,
  report_adjustments jsonb,
  adjustment_note text,
  created_by uuid,
  created_at timestamp with time zone,
  order_ids uuid[]
)
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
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

ALTER FUNCTION cashea.decode_deposit_receipts(jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.decode_deposit_receipts(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION cashea.decode_deposit_receipts(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION cashea.get_orders_for_reconciliation(
  p_business_id uuid,
  p_from date,
  p_to date,
  p_order_numbers text[] DEFAULT ARRAY[]::text[]
)
RETURNS TABLE(
  id uuid,
  business_id uuid,
  sale_id uuid,
  sale_date date,
  exchange_rate numeric,
  order_number text,
  invoice_number text,
  total_usd numeric,
  paid_today_usd numeric,
  financed_usd numeric,
  coupon_usd numeric,
  initial_coupon_usd numeric,
  receivable_usd numeric,
  service_fee_pct numeric,
  advance_fee_pct numeric,
  iva_pct numeric,
  islr_pct numeric,
  advance_discount_usd numeric,
  expected_net_usd numeric,
  status public.cashea_order_status,
  deposit_id uuid,
  collected_at timestamp with time zone,
  voided_at timestamp with time zone,
  voided_by uuid,
  void_reason public.cashea_void_reason,
  void_note text,
  created_by uuid,
  created_at timestamp with time zone,
  attached_at timestamp with time zone,
  void_exchange_rate numeric,
  sale_total_usd numeric,
  discrepancy_usd numeric,
  has_pending_discrepancy boolean,
  has_adjustments boolean,
  deposit jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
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

ALTER FUNCTION cashea.get_orders_for_reconciliation(uuid, date, date, text[]) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.get_orders_for_reconciliation(uuid, date, date, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION cashea.get_orders_for_reconciliation(uuid, date, date, text[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION api.get_cashea_orders_for_reconciliation(
  p_business_id uuid,
  p_from date,
  p_to date,
  p_order_numbers text[] DEFAULT ARRAY[]::text[]
)
RETURNS TABLE(
  id uuid,
  business_id uuid,
  sale_id uuid,
  sale_date date,
  exchange_rate numeric,
  order_number text,
  invoice_number text,
  total_usd numeric,
  paid_today_usd numeric,
  financed_usd numeric,
  coupon_usd numeric,
  initial_coupon_usd numeric,
  receivable_usd numeric,
  service_fee_pct numeric,
  advance_fee_pct numeric,
  iva_pct numeric,
  islr_pct numeric,
  advance_discount_usd numeric,
  expected_net_usd numeric,
  status public.cashea_order_status,
  deposit_id uuid,
  collected_at timestamp with time zone,
  voided_at timestamp with time zone,
  voided_by uuid,
  void_reason public.cashea_void_reason,
  void_note text,
  created_by uuid,
  created_at timestamp with time zone,
  attached_at timestamp with time zone,
  void_exchange_rate numeric,
  sale_total_usd numeric,
  discrepancy_usd numeric,
  has_pending_discrepancy boolean,
  has_adjustments boolean,
  deposit jsonb
)
LANGUAGE sql
STABLE
SET search_path TO ''
AS $$
  SELECT * FROM cashea.get_orders_for_reconciliation($1, $2, $3, $4)
$$;

ALTER FUNCTION api.get_cashea_orders_for_reconciliation(uuid, date, date, text[]) OWNER TO postgres;
REVOKE ALL ON FUNCTION api.get_cashea_orders_for_reconciliation(uuid, date, date, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION api.get_cashea_orders_for_reconciliation(uuid, date, date, text[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION cashea.get_deposit(
  p_business_id uuid,
  p_deposit_id uuid
)
RETURNS TABLE(
  id uuid,
  business_id uuid,
  deposit_date date,
  received_ves numeric,
  applied_rate numeric,
  original_net_usd numeric,
  expected_net_usd numeric,
  implied_rate numeric,
  difference_usd numeric,
  reference text,
  report_business_id uuid,
  report_business_name text,
  report_adjustments jsonb,
  adjustment_note text,
  created_by uuid,
  created_by_fullname text,
  created_at timestamp with time zone,
  reverted_at timestamp with time zone,
  reverted_by uuid,
  reverted_by_fullname text,
  revert_note text,
  orders jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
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

ALTER FUNCTION cashea.get_deposit(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.get_deposit(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION cashea.get_deposit(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION api.get_cashea_deposit(
  p_business_id uuid,
  p_deposit_id uuid
)
RETURNS TABLE(
  id uuid,
  business_id uuid,
  deposit_date date,
  received_ves numeric,
  applied_rate numeric,
  original_net_usd numeric,
  expected_net_usd numeric,
  implied_rate numeric,
  difference_usd numeric,
  reference text,
  report_business_id uuid,
  report_business_name text,
  report_adjustments jsonb,
  adjustment_note text,
  created_by uuid,
  created_by_fullname text,
  created_at timestamp with time zone,
  reverted_at timestamp with time zone,
  reverted_by uuid,
  reverted_by_fullname text,
  revert_note text,
  orders jsonb
)
LANGUAGE sql
STABLE
SET search_path TO ''
AS $$
  SELECT * FROM cashea.get_deposit($1, $2)
$$;

ALTER FUNCTION api.get_cashea_deposit(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION api.get_cashea_deposit(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION api.get_cashea_deposit(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION cashea.apply_single_deposit(
  p_business_id uuid,
  p_order_ids uuid[],
  p_received_ves numeric,
  p_deposit_date date,
  p_applied_rate numeric DEFAULT NULL,
  p_reference text DEFAULT NULL,
  p_expected_original_net_usd numeric DEFAULT NULL,
  p_report_business_id uuid DEFAULT NULL,
  p_entry_adjustments jsonb DEFAULT NULL,
  p_adjustment_note text DEFAULT NULL,
  p_require_positive_original_net boolean DEFAULT false
)
RETURNS TABLE(
  deposit_id uuid,
  business_id uuid,
  deposit_date date,
  received_ves numeric,
  applied_rate numeric,
  original_net_usd numeric,
  expected_net_usd numeric,
  implied_rate numeric,
  difference_usd numeric,
  reference text,
  report_business_id uuid,
  report_adjustments jsonb,
  adjustment_note text,
  created_by uuid,
  created_at timestamp with time zone,
  order_ids uuid[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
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

ALTER FUNCTION cashea.apply_single_deposit(uuid, uuid[], numeric, date, numeric, text, numeric, uuid, jsonb, text, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.apply_single_deposit(uuid, uuid[], numeric, date, numeric, text, numeric, uuid, jsonb, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION cashea.apply_single_deposit(uuid, uuid[], numeric, date, numeric, text, numeric, uuid, jsonb, text, boolean) TO service_role;

CREATE OR REPLACE FUNCTION cashea.register_deposit(
  p_business_id uuid,
  p_request_id uuid,
  p_order_ids uuid[],
  p_received_ves numeric,
  p_deposit_date date,
  p_expected_original_net_usd numeric,
  p_applied_rate numeric DEFAULT NULL,
  p_reference text DEFAULT NULL
)
RETURNS TABLE(
  deposit_id uuid,
  business_id uuid,
  deposit_date date,
  received_ves numeric,
  applied_rate numeric,
  original_net_usd numeric,
  expected_net_usd numeric,
  implied_rate numeric,
  difference_usd numeric,
  reference text,
  report_business_id uuid,
  report_adjustments jsonb,
  adjustment_note text,
  created_by uuid,
  created_at timestamp with time zone,
  order_ids uuid[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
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

ALTER FUNCTION cashea.register_deposit(uuid, uuid, uuid[], numeric, date, numeric, numeric, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.register_deposit(uuid, uuid, uuid[], numeric, date, numeric, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION cashea.register_deposit(uuid, uuid, uuid[], numeric, date, numeric, numeric, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION api.register_cashea_deposit(
  p_business_id uuid,
  p_request_id uuid,
  p_order_ids uuid[],
  p_received_ves numeric,
  p_deposit_date date,
  p_expected_original_net_usd numeric,
  p_applied_rate numeric DEFAULT NULL,
  p_reference text DEFAULT NULL
)
RETURNS TABLE(
  deposit_id uuid,
  business_id uuid,
  deposit_date date,
  received_ves numeric,
  applied_rate numeric,
  original_net_usd numeric,
  expected_net_usd numeric,
  implied_rate numeric,
  difference_usd numeric,
  reference text,
  report_business_id uuid,
  report_adjustments jsonb,
  adjustment_note text,
  created_by uuid,
  created_at timestamp with time zone,
  order_ids uuid[]
)
LANGUAGE sql
SET search_path TO ''
AS $$
  SELECT * FROM cashea.register_deposit($1, $2, $3, $4, $5, $6, $7, $8)
$$;

ALTER FUNCTION api.register_cashea_deposit(uuid, uuid, uuid[], numeric, date, numeric, numeric, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION api.register_cashea_deposit(uuid, uuid, uuid[], numeric, date, numeric, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION api.register_cashea_deposit(uuid, uuid, uuid[], numeric, date, numeric, numeric, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION cashea.prepare_deposits_batch(
  p_entries jsonb,
  p_total_received_ves numeric,
  p_deposit_date date,
  p_applied_rate numeric DEFAULT NULL,
  p_report_business_id uuid DEFAULT NULL,
  p_adjustments jsonb DEFAULT NULL,
  p_adjustment_note text DEFAULT NULL,
  p_require_original_net boolean DEFAULT true
)
RETURNS TABLE(
  canonical_entries jsonb,
  normalized_adjustments jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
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

ALTER FUNCTION cashea.prepare_deposits_batch(jsonb, numeric, date, numeric, uuid, jsonb, text, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.prepare_deposits_batch(jsonb, numeric, date, numeric, uuid, jsonb, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION cashea.prepare_deposits_batch(jsonb, numeric, date, numeric, uuid, jsonb, text, boolean) TO service_role;

CREATE OR REPLACE FUNCTION cashea.execute_deposits_batch(
  p_canonical_entries jsonb,
  p_deposit_date date,
  p_applied_rate numeric DEFAULT NULL,
  p_reference text DEFAULT NULL,
  p_report_business_id uuid DEFAULT NULL,
  p_adjustment_note text DEFAULT NULL,
  p_require_positive_original_net boolean DEFAULT false
)
RETURNS TABLE(
  deposit_id uuid,
  business_id uuid,
  deposit_date date,
  received_ves numeric,
  applied_rate numeric,
  original_net_usd numeric,
  expected_net_usd numeric,
  implied_rate numeric,
  difference_usd numeric,
  reference text,
  report_business_id uuid,
  report_adjustments jsonb,
  adjustment_note text,
  created_by uuid,
  created_at timestamp with time zone,
  order_ids uuid[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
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

ALTER FUNCTION cashea.execute_deposits_batch(jsonb, date, numeric, text, uuid, text, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.execute_deposits_batch(jsonb, date, numeric, text, uuid, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION cashea.execute_deposits_batch(jsonb, date, numeric, text, uuid, text, boolean) TO service_role;

CREATE OR REPLACE FUNCTION cashea.register_deposits(
  p_report_business_id uuid,
  p_request_id uuid,
  p_entries jsonb,
  p_total_received_ves numeric,
  p_deposit_date date,
  p_applied_rate numeric DEFAULT NULL,
  p_reference text DEFAULT NULL,
  p_adjustments jsonb DEFAULT NULL,
  p_adjustment_note text DEFAULT NULL
)
RETURNS TABLE(
  deposit_id uuid,
  business_id uuid,
  deposit_date date,
  received_ves numeric,
  applied_rate numeric,
  original_net_usd numeric,
  expected_net_usd numeric,
  implied_rate numeric,
  difference_usd numeric,
  reference text,
  report_business_id uuid,
  report_adjustments jsonb,
  adjustment_note text,
  created_by uuid,
  created_at timestamp with time zone,
  order_ids uuid[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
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

ALTER FUNCTION cashea.register_deposits(uuid, uuid, jsonb, numeric, date, numeric, text, jsonb, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.register_deposits(uuid, uuid, jsonb, numeric, date, numeric, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION cashea.register_deposits(uuid, uuid, jsonb, numeric, date, numeric, text, jsonb, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION api.register_cashea_deposits(
  p_report_business_id uuid,
  p_request_id uuid,
  p_entries jsonb,
  p_total_received_ves numeric,
  p_deposit_date date,
  p_applied_rate numeric DEFAULT NULL,
  p_reference text DEFAULT NULL,
  p_adjustments jsonb DEFAULT NULL,
  p_adjustment_note text DEFAULT NULL
)
RETURNS TABLE(
  deposit_id uuid,
  business_id uuid,
  deposit_date date,
  received_ves numeric,
  applied_rate numeric,
  original_net_usd numeric,
  expected_net_usd numeric,
  implied_rate numeric,
  difference_usd numeric,
  reference text,
  report_business_id uuid,
  report_adjustments jsonb,
  adjustment_note text,
  created_by uuid,
  created_at timestamp with time zone,
  order_ids uuid[]
)
LANGUAGE sql
SET search_path TO ''
AS $$
  SELECT * FROM cashea.register_deposits($1, $2, $3, $4, $5, $6, $7, $8, $9)
$$;

ALTER FUNCTION api.register_cashea_deposits(uuid, uuid, jsonb, numeric, date, numeric, text, jsonb, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION api.register_cashea_deposits(uuid, uuid, jsonb, numeric, date, numeric, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION api.register_cashea_deposits(uuid, uuid, jsonb, numeric, date, numeric, text, jsonb, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION cashea.apply_deposit_reversal(
  p_business_id uuid,
  p_deposit_id uuid,
  p_note text
)
RETURNS TABLE(
  deposit_id uuid,
  business_id uuid,
  deposit_date date,
  received_ves numeric,
  applied_rate numeric,
  original_net_usd numeric,
  expected_net_usd numeric,
  implied_rate numeric,
  difference_usd numeric,
  reference text,
  report_business_id uuid,
  report_adjustments jsonb,
  adjustment_note text,
  created_by uuid,
  created_at timestamp with time zone,
  reverted_at timestamp with time zone,
  reverted_by uuid,
  revert_note text,
  reopened_order_ids uuid[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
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

ALTER FUNCTION cashea.apply_deposit_reversal(uuid, uuid, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.apply_deposit_reversal(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION cashea.apply_deposit_reversal(uuid, uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION cashea.revert_deposit(
  p_business_id uuid,
  p_request_id uuid,
  p_deposit_id uuid,
  p_note text
)
RETURNS TABLE(
  deposit_id uuid,
  business_id uuid,
  deposit_date date,
  received_ves numeric,
  applied_rate numeric,
  original_net_usd numeric,
  expected_net_usd numeric,
  implied_rate numeric,
  difference_usd numeric,
  reference text,
  report_business_id uuid,
  report_adjustments jsonb,
  adjustment_note text,
  created_by uuid,
  created_at timestamp with time zone,
  reverted_at timestamp with time zone,
  reverted_by uuid,
  revert_note text,
  reopened_order_ids uuid[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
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

ALTER FUNCTION cashea.revert_deposit(uuid, uuid, uuid, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.revert_deposit(uuid, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION cashea.revert_deposit(uuid, uuid, uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION api.revert_cashea_deposit(
  p_business_id uuid,
  p_request_id uuid,
  p_deposit_id uuid,
  p_note text
)
RETURNS TABLE(
  deposit_id uuid,
  business_id uuid,
  deposit_date date,
  received_ves numeric,
  applied_rate numeric,
  original_net_usd numeric,
  expected_net_usd numeric,
  implied_rate numeric,
  difference_usd numeric,
  reference text,
  report_business_id uuid,
  report_adjustments jsonb,
  adjustment_note text,
  created_by uuid,
  created_at timestamp with time zone,
  reverted_at timestamp with time zone,
  reverted_by uuid,
  revert_note text,
  reopened_order_ids uuid[]
)
LANGUAGE sql
SET search_path TO ''
AS $$
  SELECT * FROM cashea.revert_deposit($1, $2, $3, $4)
$$;

ALTER FUNCTION api.revert_cashea_deposit(uuid, uuid, uuid, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION api.revert_cashea_deposit(uuid, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION api.revert_cashea_deposit(uuid, uuid, uuid, text) TO authenticated, service_role;

-- Thin backwards-compatible delegation for legacy private.* deposit RPCs
CREATE OR REPLACE FUNCTION private.register_cashea_deposit(
  p_business_id uuid,
  p_order_ids uuid[],
  p_received_ves numeric,
  p_deposit_date date,
  p_applied_rate numeric DEFAULT NULL,
  p_reference text DEFAULT NULL
)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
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

CREATE OR REPLACE FUNCTION private.register_cashea_deposits_across_businesses(
  p_entries jsonb,
  p_total_received_ves numeric,
  p_deposit_date date,
  p_applied_rate numeric DEFAULT NULL,
  p_reference text DEFAULT NULL,
  p_report_business_id uuid DEFAULT NULL
)
RETURNS TABLE(business_id uuid, deposit_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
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

CREATE OR REPLACE FUNCTION private.register_adjusted_cashea_deposits(
  p_entries jsonb,
  p_total_received_ves numeric,
  p_deposit_date date,
  p_report_business_id uuid,
  p_adjustments jsonb,
  p_note text DEFAULT NULL,
  p_applied_rate numeric DEFAULT NULL,
  p_reference text DEFAULT NULL
)
RETURNS TABLE(business_id uuid, deposit_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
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

CREATE OR REPLACE FUNCTION private.revert_cashea_deposit(
  p_business_id uuid,
  p_deposit_id uuid,
  p_note text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  PERFORM * FROM cashea.apply_deposit_reversal(p_business_id, p_deposit_id, p_note);
END;
$$;
