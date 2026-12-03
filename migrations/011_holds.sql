-- A public hold reserves one copy. Pickup is Today, Tomorrow, or This week.
-- Status moves Confirmed, then Ready, then Picked Up onto an open sale.

CREATE TABLE holds (
  id INTEGER PRIMARY KEY,
  book_id INTEGER NOT NULL REFERENCES books (id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL CHECK (
    length(trim(customer_name)) > 0 AND customer_name = trim(customer_name)
  ),
  email TEXT NOT NULL CHECK (length(trim(email)) > 0 AND email = trim(email)),
  pickup TEXT NOT NULL CHECK (pickup IN ('Today', 'Tomorrow', 'This week')),
  status TEXT NOT NULL DEFAULT 'Confirmed' CHECK (status IN ('Confirmed', 'Ready', 'Picked Up')),
  sale_id INTEGER REFERENCES sales (id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  ready_at TEXT,
  picked_up_at TEXT,
  CHECK (
    (status = 'Confirmed' AND ready_at IS NULL)
    OR (status != 'Confirmed' AND ready_at IS NOT NULL)
  ),
  CHECK (
    (status = 'Picked Up' AND sale_id IS NOT NULL AND picked_up_at IS NOT NULL)
    OR (status != 'Picked Up' AND sale_id IS NULL AND picked_up_at IS NULL)
  )
);

CREATE INDEX holds_book_id ON holds (book_id);
CREATE INDEX holds_status ON holds (status);

CREATE TABLE hold_emails (
  id INTEGER PRIMARY KEY,
  hold_id INTEGER NOT NULL REFERENCES holds (id) ON DELETE RESTRICT,
  kind TEXT NOT NULL CHECK (kind IN ('Order Confirmed', 'Ready for Pickup')),
  to_email TEXT NOT NULL CHECK (length(trim(to_email)) > 0),
  subject TEXT NOT NULL CHECK (length(trim(subject)) > 0),
  body TEXT NOT NULL CHECK (length(trim(body)) > 0),
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
  provider TEXT,
  provider_id TEXT,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (status != 'sent' OR provider_id IS NOT NULL),
  CHECK (status != 'failed' OR (error IS NOT NULL AND length(trim(error)) > 0))
);

CREATE INDEX hold_emails_hold_id ON hold_emails (hold_id);
