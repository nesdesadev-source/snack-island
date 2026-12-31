-- Follow-up: live get_order_items(uuid) is ambiguous next to the older 4-arg overload.
-- Date: 2026-12-31
-- This only drops the unused 4-arg function. It does not change orders, order_items,
-- or the working get_order_items(uuid) function.

DROP FUNCTION IF EXISTS get_order_items(UUID, UUID, INTEGER, INTEGER);
