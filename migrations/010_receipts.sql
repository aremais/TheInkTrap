-- A customer receipt is the saved copy of one completed sale.
-- Lines keep the title and price from the sale, so a later catalog edit
-- does not change a reprint. Emails record what the mail provider accepted.

CREATE TABLE receipts (
  id INTEGER PRIMARY KEY,
  sale_id INTEGER NOT NULL UNIQUE REFERENCES sales (id) ON DELETE RESTRICT,
  store_name TEXT NOT NULL CHECK (length(trim(store_name)) > 0),
  store_lines TEXT NOT NULL CHECK (length(trim(store_lines)) > 0),
  staff_name TEXT NOT NULL CHECK (length(trim(staff_name)) > 0),
  subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),
  tax_cents INTEGER NOT NULL CHECK (tax_cents >= 0),
  total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'card')),
  tendered_cents INTEGER CHECK (tendered_cents IS NULL OR tendered_cents >= 0),
  change_due_cents INTEGER CHECK (change_due_cents IS NULL OR change_due_cents >= 0),
  card_last4 TEXT,
  completed_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (total_cents = subtotal_cents + tax_cents),
  CHECK (
    payment_method != 'card'
    OR (tendered_cents IS NULL AND change_due_cents IS NULL AND card_last4 IS NOT NULL)
  ),
  CHECK (
    payment_method != 'cash'
    OR (
      tendered_cents IS NOT NULL
      AND change_due_cents IS NOT NULL
      AND card_last4 IS NULL
      AND tendered_cents >= total_cents
      AND change_due_cents = tendered_cents - total_cents
    )
  )
);

CREATE INDEX receipts_completed_at ON receipts (completed_at);

CREATE TABLE receipt_lines (
  id INTEGER PRIMARY KEY,
  receipt_id INTEGER NOT NULL REFERENCES receipts (id) ON DELETE RESTRICT,
  sku TEXT NOT NULL CHECK (length(trim(sku)) > 0),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  line_total_cents INTEGER NOT NULL CHECK (line_total_cents = unit_price_cents * quantity)
);

CREATE INDEX receipt_lines_receipt_id ON receipt_lines (receipt_id);

CREATE TABLE receipt_emails (
  id INTEGER PRIMARY KEY,
  receipt_id INTEGER NOT NULL REFERENCES receipts (id) ON DELETE RESTRICT,
  to_email TEXT NOT NULL CHECK (length(trim(to_email)) > 0),
  subject TEXT NOT NULL CHECK (length(subject) > 0),
  body TEXT NOT NULL CHECK (length(body) > 0),
  provider TEXT NOT NULL CHECK (length(provider) > 0),
  provider_id TEXT NOT NULL CHECK (length(provider_id) > 0),
  sent_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX receipt_emails_receipt_id ON receipt_emails (receipt_id);
