-- A completed card sale keeps the sandbox payment id and the last four
-- digits. The card number is not stored.

ALTER TABLE sales ADD COLUMN payment_id TEXT;
ALTER TABLE sales ADD COLUMN card_last4 TEXT;
