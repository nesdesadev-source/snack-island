-- Follow-up: GCash QR tickets also get a 4-digit pay code
-- Date: 2026-12-31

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

GRANT EXECUTE ON FUNCTION create_qr_order(TEXT, TEXT, TEXT, NUMERIC, JSONB) TO anon, authenticated;

DO $$
DECLARE
  v_order RECORD;
  v_code TEXT;
  v_attempts INTEGER;
BEGIN
  FOR v_order IN
    SELECT id
    FROM orders
    WHERE source = 'qr'
      AND payment_method = 'gcash'
      AND pay_code IS NULL
      AND payment_status IN ('unpaid', 'pending_review')
      AND status <> 'cancelled'
  LOOP
    v_attempts := 0;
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
    UPDATE orders SET pay_code = v_code WHERE id = v_order.id;
  END LOOP;
END;
$$;
