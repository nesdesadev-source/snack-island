-- Follow-up: the QR migration added order_items.note, so RETURNING * now yields
-- 11 columns while create_order_items_batch declares 10. Every staff order insert
-- fails and rolls back. List the returned columns explicitly instead.
-- Does not change tables or existing rows.

CREATE OR REPLACE FUNCTION create_order_items_batch(
  p_order_id UUID,
  p_items JSONB
)
RETURNS TABLE (
  id UUID,
  order_id UUID,
  quantity NUMERIC(10, 2),
  subtotal NUMERIC(10, 2),
  created_at TIMESTAMP WITH TIME ZONE,
  created_by UUID,
  menu_id UUID,
  fries_option TEXT,
  is_spicy BOOLEAN,
  drink_option TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  INSERT INTO public.order_items (
    order_id,
    menu_id,
    quantity,
    subtotal,
    created_by,
    fries_option,
    is_spicy,
    drink_option
  )
  SELECT
    p_order_id,
    (item->>'menu_id')::UUID,
    (item->>'quantity')::NUMERIC(10, 2),
    (item->>'subtotal')::NUMERIC(10, 2),
    auth.uid(),
    NULLIF(item->>'fries_option', '')::TEXT,
    CASE
      WHEN item->>'is_spicy' = 'true' THEN true
      WHEN item->>'is_spicy' = 'false' THEN false
      ELSE NULL
    END,
    NULLIF(item->>'drink_option', '')::TEXT
  FROM jsonb_array_elements(p_items) AS item
  -- Qualified: the bare names clash with the RETURNS TABLE output columns.
  RETURNING
    order_items.id,
    order_items.order_id,
    order_items.quantity,
    order_items.subtotal,
    order_items.created_at,
    order_items.created_by,
    order_items.menu_id,
    order_items.fries_option,
    order_items.is_spicy,
    order_items.drink_option;
END;
$$;
