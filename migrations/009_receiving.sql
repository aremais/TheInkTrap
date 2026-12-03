-- How many copies of a line have been received. The ordered quantity stays put.
-- A receipt can arrive short or over, so received can pass the ordered quantity.

ALTER TABLE purchase_order_items
  ADD COLUMN received_quantity INTEGER NOT NULL DEFAULT 0
  CHECK (received_quantity >= 0 AND received_quantity <= 9999);
