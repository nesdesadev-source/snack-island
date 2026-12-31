-- Follow-up: mark_qr_order_paid returns a column named id, so WHERE id = p_id is ambiguous.
-- Date: 2026-12-31
-- This replaces the mark-paid function only. It does not rewrite existing orders.

CREATE OR REPLACE FUNCTION mark_qr_order_paid(p_id UUID, p_payment_method TEXT)
RETURNS TABLE (
  id UUID,
  total_amount NUMERIC,
  payment_method TEXT,
  status TEXT,
  discount_id UUID,
  order_fulfillment TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  created_by UUID,
  updated_by UUID,
  source TEXT,
  qr_place_id UUID,
  qr_place_name TEXT,
  pay_code TEXT,
  payment_status TEXT,
  payment_proof_path TEXT,
  order_number INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_order orders%ROWTYPE;
BEGIN
  PERFORM require_staff_user();
  IF NOT EXISTS (SELECT 1 FROM store_sessions s WHERE s.closed_at IS NULL) THEN
    RAISE EXCEPTION 'Cart is closed';
  END IF;
  IF p_payment_method NOT IN ('cash', 'gcash') THEN
    RAISE EXCEPTION 'Payment method must be cash or gcash';
  END IF;

  UPDATE orders AS o
  SET payment_status = 'paid',
      payment_method = p_payment_method,
      order_number = COALESCE(o.order_number, next_order_number()),
      status = 'pending',
      updated_at = NOW()
  WHERE o.id = p_id
    AND o.source = 'qr'
    AND o.payment_status IN ('unpaid', 'pending_review')
    AND o.status <> 'cancelled'
  RETURNING * INTO v_order;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ticket is no longer unpaid';
  END IF;

  RETURN QUERY
  SELECT
    v_order.id,
    v_order.total_amount,
    v_order.payment_method,
    v_order.status,
    v_order.discount_id,
    v_order.order_fulfillment,
    v_order.created_at,
    v_order.updated_at,
    v_order.created_by,
    v_order.updated_by,
    v_order.source,
    v_order.qr_place_id,
    v_order.qr_place_name,
    v_order.pay_code,
    v_order.payment_status,
    v_order.payment_proof_path,
    v_order.order_number;
END;
$$;

GRANT EXECUTE ON FUNCTION mark_qr_order_paid(UUID, TEXT) TO authenticated;
