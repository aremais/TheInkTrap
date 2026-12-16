-- Hold pickup is Today or a calendar date (YYYY-MM-DD), not Tomorrow / This week.
-- Rebuild holds and hold_emails together so foreign keys stay valid.

DROP TABLE IF EXISTS hold_emails_new;
DROP TABLE IF EXISTS holds_new;

CREATE TABLE holds_new (
  id INTEGER PRIMARY KEY,
  book_id INTEGER NOT NULL REFERENCES books (id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL CHECK (
    length(trim(customer_name)) > 0 AND customer_name = trim(customer_name)
  ),
  email TEXT NOT NULL CHECK (length(trim(email)) > 0 AND email = trim(email)),
  pickup TEXT NOT NULL CHECK (
    pickup = 'Today'
    OR (
      length(pickup) = 10
      AND pickup GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
    )
  ),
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

INSERT INTO holds_new (
  id, book_id, customer_name, email, pickup, status, sale_id, created_at, ready_at, picked_up_at
)
SELECT
  id,
  book_id,
  customer_name,
  email,
  CASE pickup
    WHEN 'Tomorrow' THEN date('now', '+1 day')
    WHEN 'This week' THEN date('now', '+7 days')
    ELSE pickup
  END,
  status,
  sale_id,
  created_at,
  ready_at,
  picked_up_at
FROM holds;

CREATE TABLE hold_emails_new (
  id INTEGER PRIMARY KEY,
  hold_id INTEGER NOT NULL REFERENCES holds_new (id) ON DELETE RESTRICT,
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

INSERT INTO hold_emails_new (
  id, hold_id, kind, to_email, subject, body, status, provider, provider_id, error, created_at
)
SELECT
  id, hold_id, kind, to_email, subject, body, status, provider, provider_id, error, created_at
FROM hold_emails;

DROP TABLE hold_emails;
DROP TABLE holds;

ALTER TABLE holds_new RENAME TO holds;
ALTER TABLE hold_emails_new RENAME TO hold_emails;

CREATE INDEX holds_book_id ON holds (book_id);
CREATE INDEX holds_status ON holds (status);
CREATE INDEX hold_emails_hold_id ON hold_emails (hold_id);
