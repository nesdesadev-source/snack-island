-- Migration: QR counter ordering
-- Date: 2026-12-31
-- Adds place QRs, unpaid customer tickets, and lifetime waiting numbers.
-- Apply in Supabase when access is available. Drop get_orders/create_order/get_order first so the wider return types can be created.

CREATE TABLE IF NOT EXISTS qr_places (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shop_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  gcash_qr_path TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO shop_settings (id) VALUES ('default')
ON CONFLICT (id) DO NOTHING;

CREATE SEQUENCE IF NOT EXISTS order_number_seq;

ALTER TABLE orders ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'pos';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS qr_place_id UUID REFERENCES qr_places(id);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS qr_place_name TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pay_code TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'paid';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_proof_path TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS order_number INTEGER;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_token TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS original_amount NUMERIC;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS note TEXT;

ALTER TABLE qr_places ENABLE ROW LEVEL SECURITY;
ALTER TABLE shop_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS qr_places_staff_read ON qr_places;
CREATE POLICY qr_places_staff_read ON qr_places
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS qr_places_admin_write ON qr_places;
CREATE POLICY qr_places_admin_write ON qr_places
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p."roleId" = 0))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p."roleId" = 0));

DROP POLICY IF EXISTS shop_settings_staff_read ON shop_settings;
CREATE POLICY shop_settings_staff_read ON shop_settings
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS shop_settings_admin_write ON shop_settings;
CREATE POLICY shop_settings_admin_write ON shop_settings
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p."roleId" = 0))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p."roleId" = 0));

INSERT INTO storage.buckets (id, name, public)
VALUES ('shop-gcash-qr', 'shop-gcash-qr', true),
       ('qr-payment-proofs', 'qr-payment-proofs', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "shop gcash qr public read" ON storage.objects;
CREATE POLICY "shop gcash qr public read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'shop-gcash-qr');

DROP POLICY IF EXISTS "shop gcash qr admin insert" ON storage.objects;
CREATE POLICY "shop gcash qr admin insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'shop-gcash-qr'
    AND EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p."roleId" = 0)
  );

DROP POLICY IF EXISTS "shop gcash qr admin update" ON storage.objects;
CREATE POLICY "shop gcash qr admin update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'shop-gcash-qr'
    AND EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p."roleId" = 0)
  )
  WITH CHECK (
    bucket_id = 'shop-gcash-qr'
    AND EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p."roleId" = 0)
  );

DROP POLICY IF EXISTS "qr payment proofs upload" ON storage.objects;
CREATE POLICY "qr payment proofs upload"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'qr-payment-proofs');

DROP POLICY IF EXISTS "qr payment proofs update" ON storage.objects;
CREATE POLICY "qr payment proofs update"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'qr-payment-proofs')
  WITH CHECK (bucket_id = 'qr-payment-proofs');

DROP POLICY IF EXISTS "qr payment proofs staff read" ON storage.objects;
CREATE POLICY "qr payment proofs staff read"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'qr-payment-proofs');

UPDATE orders
SET source = COALESCE(source, 'pos'),
    payment_status = COALESCE(payment_status, 'paid')
WHERE source IS NULL OR payment_status IS NULL;

WITH numbered AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY created_at NULLS LAST, id) AS n
  FROM orders
  WHERE order_number IS NULL
)
UPDATE orders o
SET order_number = numbered.n
FROM numbered
WHERE o.id = numbered.id
  AND o.payment_status = 'paid';

SELECT setval(
  'order_number_seq',
  GREATEST(COALESCE((SELECT MAX(order_number) FROM orders), 0), 1),
  true
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_unpaid_pay_code
  ON orders (pay_code)
  WHERE pay_code IS NOT NULL AND payment_status IN ('unpaid', 'pending_review');

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_order_number
  ON orders (order_number)
  WHERE order_number IS NOT NULL;

CREATE OR REPLACE FUNCTION next_order_number()
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN nextval('order_number_seq');
END;
$$;

CREATE OR REPLACE FUNCTION assign_walkup_order_number()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.order_number IS NULL AND COALESCE(NEW.source, 'pos') = 'pos' THEN
    NEW.source := 'pos';
    NEW.payment_status := COALESCE(NEW.payment_status, 'paid');
    NEW.order_number := next_order_number();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assign_walkup_order_number ON orders;
CREATE TRIGGER trg_assign_walkup_order_number
BEFORE INSERT ON orders
FOR EACH ROW
EXECUTE FUNCTION assign_walkup_order_number();

CREATE OR REPLACE FUNCTION get_qr_place(p_slug TEXT)
RETURNS TABLE (
  id UUID,
  name TEXT,
  slug TEXT,
  is_active BOOLEAN,
  store_open BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  SELECT
    p.id,
    p.name,
    p.slug,
    p.is_active,
    EXISTS (SELECT 1 FROM store_sessions s WHERE s.closed_at IS NULL) AS store_open
  FROM qr_places p
  WHERE p.slug = p_slug;
END;
$$;

CREATE OR REPLACE FUNCTION get_qr_menu()
RETURNS TABLE (
  id UUID,
  name TEXT,
  price NUMERIC,
  category TEXT,
  item_code TEXT,
  is_active BOOLEAN,
  has_fries BOOLEAN,
  has_spicy BOOLEAN,
  has_drink BOOLEAN,
  rank INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  SELECT
    m.id,
    m.name,
    m.price,
    m.category,
    m.item_code,
    COALESCE(m.is_active, true),
    COALESCE(m.has_fries, false),
    COALESCE(m.has_spicy, false),
    COALESCE(m.has_drink, false),
    mr.rank
  FROM menu_items m
  LEFT JOIN menu_rank mr ON mr.menu_id = m.id
  WHERE COALESCE(m.is_active, true) = true
  ORDER BY mr.rank NULLS LAST, m.name;
END;
$$;

CREATE OR REPLACE FUNCTION get_shop_gcash_qr()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT gcash_qr_path FROM shop_settings WHERE id = 'default';
$$;

CREATE OR REPLACE FUNCTION create_qr_order(
  p_slug TEXT,
  p_payment_method TEXT,
  p_fulfillment TEXT,
  p_total_amount NUMERIC,
  p_items JSONB
)
RETURNS TABLE (
  token TEXT,
  pay_code TEXT,
  payment_status TEXT,
  place_name TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_place qr_places%ROWTYPE;
  v_token TEXT;
  v_code TEXT;
  v_order_id UUID;
  v_item JSONB;
  v_attempts INTEGER := 0;
  v_menu menu_items%ROWTYPE;
  v_qty INTEGER;
  v_line NUMERIC;
  v_total NUMERIC := 0;
  v_needs_box BOOLEAN;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM store_sessions s WHERE s.closed_at IS NULL) THEN
    RAISE EXCEPTION 'Cart is closed';
  END IF;

  SELECT * INTO v_place FROM qr_places WHERE slug = p_slug AND is_active = TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'QR is not available';
  END IF;

  IF p_payment_method NOT IN ('cash', 'gcash') THEN
    RAISE EXCEPTION 'Payment method must be cash or gcash';
  END IF;

  v_token := replace(gen_random_uuid()::text, '-', '');
  LOOP
    v_attempts := v_attempts + 1;
    IF v_attempts > 20000 THEN
      RAISE EXCEPTION 'Could not allocate pay code';
    END IF;
    v_code := lpad((floor(random() * 10000))::int::text, 4, '0');
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM orders
      WHERE orders.pay_code = v_code
        AND orders.payment_status IN ('unpaid', 'pending_review')
    );
  END LOOP;

  INSERT INTO orders (
    total_amount, original_amount, payment_method, status, order_fulfillment,
    source, qr_place_id, qr_place_name, pay_code, payment_status, customer_token
  ) VALUES (
    0, 0, p_payment_method, 'pending', COALESCE(p_fulfillment, 'dine_in'),
    'qr', v_place.id, v_place.name, v_code,
    'unpaid',
    v_token
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    SELECT * INTO v_menu FROM menu_items WHERE id = (v_item->>'menu_id')::uuid AND COALESCE(is_active, true) = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Menu item is not available';
    END IF;
    v_qty := COALESCE((v_item->>'quantity')::int, 1);
    v_line := v_menu.price * v_qty;
    v_needs_box := COALESCE(p_fulfillment, 'dine_in') = 'take_out'
      AND lower(v_menu.name) <> 'solo fries'
      AND lower(v_menu.name) <> 'solo fries with drinks'
      AND COALESCE(v_menu.category, '') <> 'Drink'
      AND (lower(v_menu.name) LIKE '%burger%' OR lower(v_menu.name) LIKE '%fries%');
    IF v_needs_box THEN
      v_line := v_line + (10 * v_qty);
    END IF;
    v_total := v_total + v_line;
    INSERT INTO order_items (order_id, menu_id, quantity, subtotal, is_spicy, fries_option, drink_option, note)
    VALUES (
      v_order_id,
      v_menu.id,
      v_qty,
      v_line,
      COALESCE((v_item->>'is_spicy')::boolean, false),
      'plain',
      'iced_tea',
      NULLIF(left(btrim(COALESCE(v_item->>'note', '')), 80), '')
    );
  END LOOP;

  UPDATE orders
  SET total_amount = v_total,
      original_amount = v_total
  WHERE id = v_order_id;

  RETURN QUERY SELECT v_token, v_code, 'unpaid'::text, v_place.name;
END;
$$;

CREATE OR REPLACE FUNCTION get_qr_ticket(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_order orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order FROM orders WHERE customer_token = p_token;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'token', v_order.customer_token,
    'place_name', v_order.qr_place_name,
    'pay_code', v_order.pay_code,
    'payment_method', v_order.payment_method,
    'payment_status', v_order.payment_status,
    'order_number', v_order.order_number,
    'fulfillment', v_order.order_fulfillment,
    'total_amount', COALESCE(v_order.original_amount, v_order.total_amount),
    'status', v_order.status
  );
END;
$$;

CREATE OR REPLACE FUNCTION withdraw_qr_order(p_token TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_order orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order FROM orders WHERE customer_token = p_token AND source = 'qr';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ticket not found';
  END IF;
  IF v_order.payment_status = 'paid' THEN
    RAISE EXCEPTION 'Ticket is no longer unpaid';
  END IF;

  UPDATE orders
  SET status = 'cancelled',
      payment_status = 'unpaid',
      pay_code = NULL,
      updated_at = NOW()
  WHERE customer_token = p_token
    AND source = 'qr'
    AND payment_status IN ('unpaid', 'pending_review')
    AND status <> 'cancelled';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ticket is no longer unpaid';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION submit_qr_gcash(p_token TEXT, p_proof_path TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE orders
  SET payment_status = 'pending_review',
      payment_proof_path = p_proof_path,
      payment_method = 'gcash',
      updated_at = NOW()
  WHERE customer_token = p_token
    AND source = 'qr'
    AND payment_status = 'unpaid'
    AND payment_proof_path IS NULL
    AND status <> 'cancelled';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ticket is no longer unpaid';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION require_staff_user()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM profiles p
    WHERE p.id = auth.uid()
      AND p."roleId" IN (0, 1)
  ) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
END;
$$;

DROP FUNCTION IF EXISTS list_awaiting_payment_orders();
CREATE OR REPLACE FUNCTION list_awaiting_payment_orders()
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
BEGIN
  PERFORM require_staff_user();
  RETURN QUERY
  SELECT
    o.id,
    o.total_amount,
    o.payment_method,
    o.status,
    o.discount_id,
    o.order_fulfillment,
    o.created_at,
    o.updated_at,
    o.created_by,
    o.updated_by,
    o.source,
    o.qr_place_id,
    o.qr_place_name,
    o.pay_code,
    o.payment_status,
    o.payment_proof_path,
    o.order_number
  FROM orders o
  WHERE o.source = 'qr'
    AND o.status <> 'cancelled'
    AND (
      o.payment_status = 'pending_review'
      OR (o.payment_status = 'unpaid' AND o.payment_method = 'cash')
    )
  ORDER BY o.created_at;
END;
$$;

DROP FUNCTION IF EXISTS mark_qr_order_paid(UUID, TEXT);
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

CREATE OR REPLACE FUNCTION apply_unpaid_qr_adjustments(
  p_id UUID,
  p_total_amount NUMERIC,
  p_discount_id UUID DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  PERFORM require_staff_user();
  UPDATE orders
  SET total_amount = p_total_amount,
      discount_id = p_discount_id,
      updated_at = NOW()
  WHERE id = p_id
    AND source = 'qr'
    AND payment_status IN ('unpaid', 'pending_review')
    AND status <> 'cancelled';
END;
$$;

CREATE OR REPLACE FUNCTION cancel_unpaid_qr_order(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  PERFORM require_staff_user();
  UPDATE orders
  SET status = 'cancelled',
      pay_code = NULL,
      updated_at = NOW()
  WHERE id = p_id
    AND source = 'qr'
    AND payment_status IN ('unpaid', 'pending_review');
END;
$$;

CREATE OR REPLACE FUNCTION cancel_unpaid_qr_orders_for_closed_day()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  PERFORM require_staff_user();
  UPDATE orders
  SET status = 'cancelled',
      pay_code = NULL,
      updated_at = NOW()
  WHERE source = 'qr'
    AND payment_status IN ('unpaid', 'pending_review')
    AND status <> 'cancelled';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

DROP FUNCTION IF EXISTS get_orders(TIMESTAMPTZ, TIMESTAMPTZ, TEXT, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS create_order(NUMERIC, TEXT, TEXT, UUID, TEXT);
DROP FUNCTION IF EXISTS get_order(UUID);

CREATE OR REPLACE FUNCTION create_order(
  p_total_amount NUMERIC,
  p_payment_method TEXT DEFAULT NULL,
  p_status TEXT DEFAULT 'pending',
  p_discount_id UUID DEFAULT NULL,
  p_order_fulfillment TEXT DEFAULT NULL
)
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
  payment_status TEXT,
  order_number INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  new_order RECORD;
BEGIN
  INSERT INTO orders (total_amount, original_amount, payment_method, status, discount_id, order_fulfillment)
  VALUES (p_total_amount, p_total_amount, p_payment_method, p_status, p_discount_id, COALESCE(p_order_fulfillment, 'dine_in'))
  RETURNING * INTO new_order;

  RETURN QUERY
  SELECT
    new_order.id,
    new_order.total_amount,
    new_order.payment_method,
    new_order.status,
    new_order.discount_id,
    new_order.order_fulfillment,
    new_order.created_at,
    new_order.updated_at,
    new_order.created_by,
    new_order.updated_by,
    new_order.source,
    new_order.payment_status,
    new_order.order_number;
END;
$$;

CREATE OR REPLACE FUNCTION get_order(p_id UUID)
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
  qr_place_name TEXT,
  pay_code TEXT,
  payment_status TEXT,
  payment_proof_path TEXT,
  order_number INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  PERFORM require_staff_user();
  RETURN QUERY
  SELECT
    o.id,
    o.total_amount,
    o.payment_method,
    o.status,
    o.discount_id,
    o.order_fulfillment,
    o.created_at,
    o.updated_at,
    o.created_by,
    o.updated_by,
    o.source,
    o.qr_place_name,
    o.pay_code,
    o.payment_status,
    o.payment_proof_path,
    o.order_number
  FROM orders o
  WHERE o.id = p_id;
END;
$$;

CREATE OR REPLACE FUNCTION get_orders(
  p_start_date TIMESTAMPTZ DEFAULT NULL,
  p_end_date TIMESTAMPTZ DEFAULT NULL,
  p_status TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 5000,
  p_offset INTEGER DEFAULT 0
)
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
BEGIN
  PERFORM require_staff_user();
  RETURN QUERY
  SELECT
    o.id,
    o.total_amount,
    o.payment_method,
    o.status,
    o.discount_id,
    o.order_fulfillment,
    o.created_at,
    o.updated_at,
    o.created_by,
    o.updated_by,
    o.source,
    o.qr_place_id,
    o.qr_place_name,
    o.pay_code,
    o.payment_status,
    o.payment_proof_path,
    o.order_number
  FROM orders o
  WHERE
    (p_start_date IS NULL OR o.created_at >= p_start_date)
    AND (p_end_date IS NULL OR o.created_at <= p_end_date)
    AND (p_status IS NULL OR o.status = p_status)
  ORDER BY o.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$$;

REVOKE ALL ON FUNCTION require_staff_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION list_awaiting_payment_orders() FROM PUBLIC;
REVOKE ALL ON FUNCTION mark_qr_order_paid(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION cancel_unpaid_qr_order(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION cancel_unpaid_qr_orders_for_closed_day() FROM PUBLIC;
REVOKE ALL ON FUNCTION apply_unpaid_qr_adjustments(UUID, NUMERIC, UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION get_qr_place(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION get_qr_menu() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION get_shop_gcash_qr() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION create_qr_order(TEXT, TEXT, TEXT, NUMERIC, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION get_qr_ticket(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION withdraw_qr_order(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION submit_qr_gcash(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION list_awaiting_payment_orders() TO authenticated;
GRANT EXECUTE ON FUNCTION mark_qr_order_paid(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION cancel_unpaid_qr_order(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION cancel_unpaid_qr_orders_for_closed_day() TO authenticated;
GRANT EXECUTE ON FUNCTION apply_unpaid_qr_adjustments(UUID, NUMERIC, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION get_orders(TIMESTAMPTZ, TIMESTAMPTZ, TEXT, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION get_order(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION create_order(NUMERIC, TEXT, TEXT, UUID, TEXT) TO authenticated;

DROP FUNCTION IF EXISTS get_order_items(UUID, UUID, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS get_order_items(UUID);
CREATE FUNCTION get_order_items(p_order_id UUID)
RETURNS TABLE (
  id UUID,
  order_id UUID,
  menu_id UUID,
  quantity NUMERIC(10, 2),
  subtotal NUMERIC(10, 2),
  created_at TIMESTAMP WITH TIME ZONE,
  created_by UUID,
  fries_option TEXT,
  is_spicy BOOLEAN,
  drink_option TEXT,
  note TEXT
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT
    oi.id,
    oi.order_id,
    oi.menu_id,
    oi.quantity,
    oi.subtotal,
    oi.created_at,
    oi.created_by,
    oi.fries_option,
    oi.is_spicy,
    oi.drink_option,
    oi.note
  FROM order_items oi
  WHERE oi.order_id = p_order_id
  ORDER BY oi.created_at;
END;
$$;

GRANT EXECUTE ON FUNCTION get_order_items(UUID) TO authenticated;
