-- Issue #154: Corregir errores de registro Cashea (contratos api, idempotencia, auditoría completa y preservación comercial)

CREATE TABLE IF NOT EXISTS cashea.order_adjust_requests (
  business_id uuid NOT NULL,
  user_id uuid NOT NULL,
  request_id uuid NOT NULL,
  order_id uuid NOT NULL,
  adjustment_id uuid,
  request_payload jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT order_adjust_requests_pkey PRIMARY KEY (business_id, user_id, request_id),
  CONSTRAINT order_adjust_requests_business_order_fkey
    FOREIGN KEY (business_id, order_id) REFERENCES public.cashea_orders(business_id, id) ON DELETE CASCADE,
  CONSTRAINT order_adjust_requests_adjustment_fkey
    FOREIGN KEY (adjustment_id) REFERENCES public.cashea_order_adjustments(id) ON DELETE CASCADE,
  CONSTRAINT order_adjust_requests_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE
);

ALTER TABLE cashea.order_adjust_requests OWNER TO postgres;
ALTER TABLE cashea.order_adjust_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE cashea.order_adjust_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE cashea.order_adjust_requests TO service_role;

CREATE TABLE IF NOT EXISTS cashea.order_void_requests (
  business_id uuid NOT NULL,
  user_id uuid NOT NULL,
  request_id uuid NOT NULL,
  order_id uuid NOT NULL,
  request_payload jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT order_void_requests_pkey PRIMARY KEY (business_id, user_id, request_id),
  CONSTRAINT order_void_requests_business_order_fkey
    FOREIGN KEY (business_id, order_id) REFERENCES public.cashea_orders(business_id, id) ON DELETE CASCADE,
  CONSTRAINT order_void_requests_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE
);

ALTER TABLE cashea.order_void_requests OWNER TO postgres;
ALTER TABLE cashea.order_void_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE cashea.order_void_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE cashea.order_void_requests TO service_role;

CREATE OR REPLACE FUNCTION cashea.adjustment_audit_json(
  a public.cashea_order_adjustments,
  p_operator_fullname text
) RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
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

ALTER FUNCTION cashea.adjustment_audit_json(public.cashea_order_adjustments, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.adjustment_audit_json(public.cashea_order_adjustments, text) FROM PUBLIC, anon, authenticated;
GRANT ALL ON FUNCTION cashea.adjustment_audit_json(public.cashea_order_adjustments, text) TO service_role;

CREATE OR REPLACE VIEW cashea.orders WITH (security_invoker = 'true') AS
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
  (o.financed_usd + o.initial_coupon_usd)::numeric(12,2) AS receivable_usd,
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
  d.report_business_id,
  rb.name::text AS report_business_name,
  CASE
    WHEN o.sale_id IS NULL OR sale_agg.products_total_usd IS NULL THEN NULL::numeric(12,2)
    ELSE (sale_agg.products_total_usd + COALESCE(s.surcharge_usd, 0))::numeric(12,2)
  END AS sale_total_usd,
  CASE
    WHEN o.sale_id IS NULL OR sale_agg.products_total_usd IS NULL THEN NULL::numeric(12,2)
    ELSE (o.total_usd - (sale_agg.products_total_usd + COALESCE(s.surcharge_usd, 0)))::numeric(12,2)
  END AS discrepancy_usd,
  (
    o.sale_id IS NOT NULL
    AND o.status <> 'voided'::public.cashea_order_status
    AND sale_agg.products_total_usd IS NOT NULL
    AND o.total_usd <> (sale_agg.products_total_usd + COALESCE(s.surcharge_usd, 0))
  ) AS has_pending_discrepancy,
  CASE
    WHEN o.sale_id IS NULL OR sale_agg.products_total_ves IS NULL THEN NULL::numeric(14,2)
    ELSE (sale_agg.products_total_ves + COALESCE(s.surcharge_ves, 0))::numeric(14,2)
  END AS sale_total_ves,
  EXISTS (
    SELECT 1
    FROM public.cashea_order_adjustments a
    WHERE a.business_id = o.business_id
      AND a.order_id = o.id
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
      )
    )
  ) AS preserves_sale_billed_total
FROM public.cashea_orders o
LEFT JOIN public.cashea_deposits d
  ON d.business_id = o.business_id
  AND d.id = o.deposit_id
LEFT JOIN public.businesses rb
  ON rb.id = d.report_business_id
LEFT JOIN public.sales s
  ON s.business_id = o.business_id
  AND s.id = o.sale_id
LEFT JOIN LATERAL (
  SELECT
    sum(t.total_usd) AS products_total_usd,
    sum(t.total_ves) AS products_total_ves
  FROM public.transactions t
  WHERE t.business_id = o.business_id
    AND t.sale_id = o.sale_id
    AND t.return_id IS NULL
) sale_agg ON o.sale_id IS NOT NULL;

CREATE OR REPLACE VIEW api.cashea_orders WITH (security_invoker = 'true') AS
SELECT
  id,
  business_id,
  sale_id,
  sale_date,
  exchange_rate,
  order_number,
  invoice_number,
  total_usd,
  paid_today_usd,
  financed_usd,
  coupon_usd,
  initial_coupon_usd,
  receivable_usd,
  service_fee_pct,
  advance_fee_pct,
  iva_pct,
  islr_pct,
  advance_discount_usd,
  expected_net_usd,
  status,
  deposit_id,
  collected_at,
  voided_at,
  voided_by,
  void_reason,
  void_note,
  created_by,
  created_at,
  attached_at,
  void_exchange_rate,
  report_business_id,
  report_business_name,
  sale_total_usd,
  discrepancy_usd,
  has_pending_discrepancy,
  has_adjustments
FROM cashea.orders;

CREATE OR REPLACE VIEW cashea.commercial_orders WITH (security_invoker = 'true') AS
SELECT
  o.id,
  o.business_id,
  o.sale_id,
  o.sale_date,
  o.order_number,
  o.invoice_number,
  o.status,
  o.void_reason,
  o.total_usd,
  o.paid_today_usd,
  o.financed_usd,
  o.coupon_usd,
  o.initial_coupon_usd,
  o.receivable_usd,
  o.exchange_rate,
  o.void_exchange_rate,
  o.attached_at,
  o.collected_at,
  o.voided_at,
  o.created_at,
  o.sale_total_usd,
  o.discrepancy_usd,
  o.has_pending_discrepancy,
  o.has_adjustments,
  o.preserves_sale_billed_total
FROM cashea.orders o
WHERE o.status <> 'voided'::public.cashea_order_status
   OR o.void_reason = 'customer_return'::public.cashea_void_reason;

CREATE OR REPLACE VIEW api.cashea_commercial_orders WITH (security_invoker = 'true') AS
SELECT
  id,
  business_id,
  sale_id,
  sale_date,
  order_number,
  invoice_number,
  status,
  void_reason,
  total_usd,
  paid_today_usd,
  financed_usd,
  coupon_usd,
  initial_coupon_usd,
  receivable_usd,
  exchange_rate,
  void_exchange_rate,
  attached_at,
  collected_at,
  voided_at,
  created_at,
  sale_total_usd,
  discrepancy_usd,
  has_pending_discrepancy,
  has_adjustments
FROM cashea.commercial_orders;

DROP FUNCTION api.get_cashea_order_detail(uuid, uuid);
DROP FUNCTION cashea.get_order_detail(uuid, uuid);

CREATE FUNCTION cashea.get_order_detail(
  p_business_id uuid,
  p_order_id uuid
) RETURNS TABLE (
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
  deposit jsonb,
  adjustments jsonb,
  deposit_reversals jsonb,
  sale_total_usd numeric,
  discrepancy_usd numeric,
  has_pending_discrepancy boolean,
  has_adjustments boolean,
  void_operator jsonb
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

ALTER FUNCTION cashea.get_order_detail(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.get_order_detail(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION cashea.get_order_detail(uuid, uuid) TO authenticated;
GRANT ALL ON FUNCTION cashea.get_order_detail(uuid, uuid) TO service_role;

CREATE FUNCTION api.get_cashea_order_detail(
  p_business_id uuid,
  p_order_id uuid
) RETURNS TABLE (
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
  deposit jsonb,
  adjustments jsonb,
  deposit_reversals jsonb,
  sale_total_usd numeric,
  discrepancy_usd numeric,
  has_pending_discrepancy boolean,
  has_adjustments boolean,
  void_operator jsonb
)
LANGUAGE sql
STABLE
SET search_path TO ''
AS $$
  SELECT * FROM cashea.get_order_detail(p_business_id, p_order_id)
$$;

ALTER FUNCTION api.get_cashea_order_detail(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION api.get_cashea_order_detail(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION api.get_cashea_order_detail(uuid, uuid) TO authenticated;
GRANT ALL ON FUNCTION api.get_cashea_order_detail(uuid, uuid) TO service_role;

DROP FUNCTION api.get_cashea_orders_for_cash_close(uuid, date, timestamp with time zone);
DROP FUNCTION cashea.get_orders_for_cash_close(uuid, date, timestamp with time zone);

CREATE FUNCTION cashea.get_orders_for_cash_close(
  p_business_id uuid,
  p_date date,
  p_closed_at timestamp with time zone DEFAULT NULL
) RETURNS TABLE (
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
  paid_today_ves numeric,
  receivable_ves numeric,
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
  report_business_id uuid,
  report_business_name text,
  sale_lines jsonb,
  sale_total_usd numeric,
  sale_total_ves numeric,
  discrepancy_usd numeric,
  has_pending_discrepancy boolean,
  has_adjustments boolean,
  preserves_sale_billed_total boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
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

ALTER FUNCTION cashea.get_orders_for_cash_close(uuid, date, timestamp with time zone) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.get_orders_for_cash_close(uuid, date, timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION cashea.get_orders_for_cash_close(uuid, date, timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION cashea.get_orders_for_cash_close(uuid, date, timestamp with time zone) TO service_role;

CREATE FUNCTION api.get_cashea_orders_for_cash_close(
  p_business_id uuid,
  p_date date,
  p_closed_at timestamp with time zone DEFAULT NULL
) RETURNS TABLE (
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
  paid_today_ves numeric,
  receivable_ves numeric,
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
  report_business_id uuid,
  report_business_name text,
  sale_lines jsonb,
  sale_total_usd numeric,
  sale_total_ves numeric,
  discrepancy_usd numeric,
  has_pending_discrepancy boolean,
  has_adjustments boolean,
  preserves_sale_billed_total boolean
)
LANGUAGE sql
STABLE
SET search_path TO ''
AS $$
  SELECT * FROM cashea.get_orders_for_cash_close(p_business_id, p_date, p_closed_at)
$$;

ALTER FUNCTION api.get_cashea_orders_for_cash_close(uuid, date, timestamp with time zone) OWNER TO postgres;
REVOKE ALL ON FUNCTION api.get_cashea_orders_for_cash_close(uuid, date, timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION api.get_cashea_orders_for_cash_close(uuid, date, timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION api.get_cashea_orders_for_cash_close(uuid, date, timestamp with time zone) TO service_role;

CREATE OR REPLACE FUNCTION cashea.adjust_order_receipt(
  p_business_id uuid,
  p_order_id uuid,
  p_adjustment_id uuid
) RETURNS TABLE (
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
  created_by uuid,
  created_at timestamp with time zone,
  attached_at timestamp with time zone,
  sale_total_usd numeric,
  discrepancy_usd numeric,
  has_pending_discrepancy boolean,
  adjustment jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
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

ALTER FUNCTION cashea.adjust_order_receipt(uuid, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.adjust_order_receipt(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT ALL ON FUNCTION cashea.adjust_order_receipt(uuid, uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION cashea.adjust_order(
  p_business_id uuid,
  p_request_id uuid,
  p_order_id uuid,
  p_cashea jsonb,
  p_note text
) RETURNS TABLE (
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
  created_by uuid,
  created_at timestamp with time zone,
  attached_at timestamp with time zone,
  sale_total_usd numeric,
  discrepancy_usd numeric,
  has_pending_discrepancy boolean,
  adjustment jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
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

ALTER FUNCTION cashea.adjust_order(uuid, uuid, uuid, jsonb, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.adjust_order(uuid, uuid, uuid, jsonb, text) FROM PUBLIC;
GRANT ALL ON FUNCTION cashea.adjust_order(uuid, uuid, uuid, jsonb, text) TO authenticated;
GRANT ALL ON FUNCTION cashea.adjust_order(uuid, uuid, uuid, jsonb, text) TO service_role;

CREATE OR REPLACE FUNCTION api.adjust_cashea_order(
  p_business_id uuid,
  p_request_id uuid,
  p_order_id uuid,
  p_cashea jsonb,
  p_note text
) RETURNS TABLE (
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
  created_by uuid,
  created_at timestamp with time zone,
  attached_at timestamp with time zone,
  sale_total_usd numeric,
  discrepancy_usd numeric,
  has_pending_discrepancy boolean,
  adjustment jsonb
)
LANGUAGE sql
SET search_path TO ''
AS $$
  SELECT * FROM cashea.adjust_order(p_business_id, p_request_id, p_order_id, p_cashea, p_note)
$$;

ALTER FUNCTION api.adjust_cashea_order(uuid, uuid, uuid, jsonb, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION api.adjust_cashea_order(uuid, uuid, uuid, jsonb, text) FROM PUBLIC;
GRANT ALL ON FUNCTION api.adjust_cashea_order(uuid, uuid, uuid, jsonb, text) TO authenticated;
GRANT ALL ON FUNCTION api.adjust_cashea_order(uuid, uuid, uuid, jsonb, text) TO service_role;

CREATE OR REPLACE FUNCTION cashea.void_order_receipt(
  p_business_id uuid,
  p_order_id uuid
) RETURNS TABLE (
  id uuid,
  business_id uuid,
  sale_id uuid,
  sale_date date,
  order_number text,
  invoice_number text,
  total_usd numeric,
  paid_today_usd numeric,
  financed_usd numeric,
  coupon_usd numeric,
  initial_coupon_usd numeric,
  receivable_usd numeric,
  status public.cashea_order_status,
  voided_at timestamp with time zone,
  voided_by uuid,
  void_reason public.cashea_void_reason,
  void_note text,
  void_exchange_rate numeric,
  can_reattach boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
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

ALTER FUNCTION cashea.void_order_receipt(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.void_order_receipt(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT ALL ON FUNCTION cashea.void_order_receipt(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION cashea.void_order(
  p_business_id uuid,
  p_request_id uuid,
  p_order_id uuid,
  p_reason public.cashea_void_reason,
  p_note text
) RETURNS TABLE (
  id uuid,
  business_id uuid,
  sale_id uuid,
  sale_date date,
  order_number text,
  invoice_number text,
  total_usd numeric,
  paid_today_usd numeric,
  financed_usd numeric,
  coupon_usd numeric,
  initial_coupon_usd numeric,
  receivable_usd numeric,
  status public.cashea_order_status,
  voided_at timestamp with time zone,
  voided_by uuid,
  void_reason public.cashea_void_reason,
  void_note text,
  void_exchange_rate numeric,
  can_reattach boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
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

ALTER FUNCTION cashea.void_order(uuid, uuid, uuid, public.cashea_void_reason, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION cashea.void_order(uuid, uuid, uuid, public.cashea_void_reason, text) FROM PUBLIC;
GRANT ALL ON FUNCTION cashea.void_order(uuid, uuid, uuid, public.cashea_void_reason, text) TO authenticated;
GRANT ALL ON FUNCTION cashea.void_order(uuid, uuid, uuid, public.cashea_void_reason, text) TO service_role;

CREATE OR REPLACE FUNCTION api.void_cashea_order(
  p_business_id uuid,
  p_request_id uuid,
  p_order_id uuid,
  p_reason public.cashea_void_reason,
  p_note text
) RETURNS TABLE (
  id uuid,
  business_id uuid,
  sale_id uuid,
  sale_date date,
  order_number text,
  invoice_number text,
  total_usd numeric,
  paid_today_usd numeric,
  financed_usd numeric,
  coupon_usd numeric,
  initial_coupon_usd numeric,
  receivable_usd numeric,
  status public.cashea_order_status,
  voided_at timestamp with time zone,
  voided_by uuid,
  void_reason public.cashea_void_reason,
  void_note text,
  void_exchange_rate numeric,
  can_reattach boolean
)
LANGUAGE sql
SET search_path TO ''
AS $$
  SELECT * FROM cashea.void_order(p_business_id, p_request_id, p_order_id, p_reason, p_note)
$$;

ALTER FUNCTION api.void_cashea_order(uuid, uuid, uuid, public.cashea_void_reason, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION api.void_cashea_order(uuid, uuid, uuid, public.cashea_void_reason, text) FROM PUBLIC;
GRANT ALL ON FUNCTION api.void_cashea_order(uuid, uuid, uuid, public.cashea_void_reason, text) TO authenticated;
GRANT ALL ON FUNCTION api.void_cashea_order(uuid, uuid, uuid, public.cashea_void_reason, text) TO service_role;

CREATE OR REPLACE FUNCTION private.adjust_cashea_order(
  p_business_id uuid,
  p_order_id uuid,
  p_order_number text,
  p_invoice_number text,
  p_total_usd numeric,
  p_paid_today_usd numeric,
  p_financed_usd numeric,
  p_note text,
  p_coupon_usd numeric DEFAULT NULL,
  p_initial_coupon_usd numeric DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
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

CREATE OR REPLACE FUNCTION private.void_cashea_order(
  p_business_id uuid,
  p_order_id uuid,
  p_reason public.cashea_void_reason,
  p_note text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  PERFORM cashea.void_order(p_business_id, gen_random_uuid(), p_order_id, p_reason, p_note);
END;
$$;

CREATE OR REPLACE FUNCTION private.get_sales_period_summary(
  p_business_id uuid,
  p_from date,
  p_to date
) RETURNS TABLE (
  sales_count integer,
  billed_operations integer,
  total_transactions integer,
  total_units_sold integer,
  total_usd numeric,
  total_ves numeric,
  total_returns integer,
  total_returns_usd numeric,
  total_returns_ves numeric,
  net_usd numeric,
  net_ves numeric,
  cashea_receivable_usd numeric,
  cashea_receivable_ves numeric,
  cashea_voided_return_usd numeric,
  cashea_voided_return_ves numeric
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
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

CREATE OR REPLACE FUNCTION private.get_unclosed_cash_close_days(
  p_business_id uuid
) RETURNS TABLE (
  date date,
  billed_operations integer,
  total_transactions integer,
  total_units_sold integer,
  total_usd numeric,
  total_ves numeric,
  total_returns integer,
  total_returns_usd numeric,
  total_returns_ves numeric,
  net_usd numeric,
  net_ves numeric,
  cashea_receivable_usd numeric,
  cashea_receivable_ves numeric,
  cashea_voided_return_usd numeric,
  cashea_voided_return_ves numeric
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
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
