-- Follow-up: live get_order_items(uuid) is ambiguous next to the older 4-arg overload.
-- Date: 2026-12-31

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
