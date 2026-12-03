-- Publishers, manufacturers, and other suppliers.
-- A purchase order names one supplier. That row is what blocks deletion.
-- Line items and the purchase-order screens come later.

CREATE TABLE suppliers (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('publisher', 'manufacturer', 'supplier')),
  name TEXT NOT NULL CHECK (
    length(trim(name)) > 0 AND name = trim(name) AND length(name) <= 120
  ),
  contact_name TEXT NOT NULL DEFAULT '' CHECK (length(contact_name) <= 120),
  email TEXT NOT NULL DEFAULT '' CHECK (length(email) <= 120),
  phone TEXT NOT NULL DEFAULT '' CHECK (length(phone) <= 40),
  address TEXT NOT NULL DEFAULT '' CHECK (length(address) <= 240),
  notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 500),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX suppliers_name ON suppliers (name);
CREATE INDEX suppliers_kind ON suppliers (kind);

CREATE TABLE purchase_orders (
  id INTEGER PRIMARY KEY,
  supplier_id INTEGER NOT NULL REFERENCES suppliers (id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'Draft' CHECK (
    status IN ('Draft', 'Sent', 'Partially Received', 'Received', 'Cancelled')
  ),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX purchase_orders_supplier_id ON purchase_orders (supplier_id);
