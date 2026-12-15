-- A shop order is the buyer and the addresses for one completed online sale.
-- The card number and the security code are not stored. Shipping is Media
-- Mail or Ground. The sale subtotal includes that shipping amount so the
-- existing total check still holds. The receipt prints the split.

CREATE TABLE shop_orders (
  id INTEGER PRIMARY KEY,
  sale_id INTEGER NOT NULL UNIQUE REFERENCES sales (id) ON DELETE RESTRICT,
  buyer_name TEXT NOT NULL CHECK (
    length(trim(buyer_name)) > 0 AND buyer_name = trim(buyer_name)
  ),
  email TEXT NOT NULL CHECK (length(trim(email)) > 0 AND email = trim(email)),
  phone TEXT NOT NULL DEFAULT '' CHECK (phone = trim(phone)),
  bill_line1 TEXT NOT NULL CHECK (length(trim(bill_line1)) > 0 AND bill_line1 = trim(bill_line1)),
  bill_line2 TEXT NOT NULL DEFAULT '' CHECK (bill_line2 = trim(bill_line2)),
  bill_city TEXT NOT NULL CHECK (length(trim(bill_city)) > 0 AND bill_city = trim(bill_city)),
  bill_region TEXT NOT NULL CHECK (length(trim(bill_region)) > 0 AND bill_region = trim(bill_region)),
  bill_postal TEXT NOT NULL CHECK (length(trim(bill_postal)) > 0 AND bill_postal = trim(bill_postal)),
  bill_country TEXT NOT NULL CHECK (length(trim(bill_country)) > 0 AND bill_country = trim(bill_country)),
  ship_line1 TEXT NOT NULL CHECK (length(trim(ship_line1)) > 0 AND ship_line1 = trim(ship_line1)),
  ship_line2 TEXT NOT NULL DEFAULT '' CHECK (ship_line2 = trim(ship_line2)),
  ship_city TEXT NOT NULL CHECK (length(trim(ship_city)) > 0 AND ship_city = trim(ship_city)),
  ship_region TEXT NOT NULL CHECK (length(trim(ship_region)) > 0 AND ship_region = trim(ship_region)),
  ship_postal TEXT NOT NULL CHECK (length(trim(ship_postal)) > 0 AND ship_postal = trim(ship_postal)),
  ship_country TEXT NOT NULL CHECK (length(trim(ship_country)) > 0 AND ship_country = trim(ship_country)),
  shipping_method TEXT NOT NULL CHECK (shipping_method IN ('media', 'ground')),
  shipping_cents INTEGER NOT NULL CHECK (shipping_cents >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

ALTER TABLE receipts ADD COLUMN shipping_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE receipts ADD COLUMN shipping_method TEXT NOT NULL DEFAULT '';
ALTER TABLE receipts ADD COLUMN ship_to TEXT NOT NULL DEFAULT '';
ALTER TABLE receipts ADD COLUMN bill_to TEXT NOT NULL DEFAULT '';
