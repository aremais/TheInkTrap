-- A purchase order line is one catalog title and a quantity to order.
-- The same title appears once on an order. Emails are kept for the supplier.

CREATE TABLE purchase_order_items (
  id INTEGER PRIMARY KEY,
  purchase_order_id INTEGER NOT NULL REFERENCES purchase_orders (id) ON DELETE RESTRICT,
  book_id INTEGER NOT NULL REFERENCES books (id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0 AND quantity <= 999),
  UNIQUE (purchase_order_id, book_id)
);

CREATE INDEX purchase_order_items_order_id ON purchase_order_items (purchase_order_id);
CREATE INDEX purchase_order_items_book_id ON purchase_order_items (book_id);

CREATE TABLE purchase_order_emails (
  id INTEGER PRIMARY KEY,
  purchase_order_id INTEGER NOT NULL REFERENCES purchase_orders (id) ON DELETE RESTRICT,
  to_email TEXT NOT NULL CHECK (length(trim(to_email)) > 0),
  subject TEXT NOT NULL CHECK (length(subject) > 0),
  body TEXT NOT NULL CHECK (length(body) > 0),
  sent_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX purchase_order_emails_order_id ON purchase_order_emails (purchase_order_id);
