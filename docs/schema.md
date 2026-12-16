# Book Store Management schema

Prices and totals are integer cents. A book priced at $12.50 is stored as `1250`.

```mermaid
erDiagram
  staff ||--o{ sales : records
  sales ||--o{ sale_items : contains
  books ||--o{ sale_items : "is sold on"
  suppliers ||--o{ purchase_orders : receives
  purchase_orders ||--o{ purchase_order_items : lists
  books ||--o{ purchase_order_items : "is ordered on"
  purchase_orders ||--o{ purchase_order_emails : sends
  sales ||--o| shop_orders : ships
  sales ||--o| receipts : "is printed as"
  receipts ||--o{ receipt_lines : lists
  receipts ||--o{ receipt_emails : sends
  books ||--o{ holds : reserves
  holds ||--o{ hold_emails : sends
  holds |o--o| sales : "opens at pickup"

  shop_orders {
    int id PK
    int sale_id FK
    text buyer_name
    text email
    text ship_line1
    text shipping_method
    int shipping_cents
  }

  staff {
    int id PK
    text name
    text username UK
    text role
    text password_hash
    text created_at
  }

  books {
    int id PK
    text sku UK
    text title
    text author
    text edition
    text condition_grade
    text condition_notes
    int price_cents
    int stock_count
  }

  sales {
    int id PK
    int staff_id FK
    text status
    text payment_method
    int subtotal_cents
    int tax_cents
    int total_cents
    int tendered_cents
    int change_due_cents
    text payment_id
    text card_last4
    text completed_at
  }

  sale_items {
    int id PK
    int sale_id FK
    int book_id FK
    int quantity
    int unit_price_cents
    int line_total_cents
  }

  suppliers {
    int id PK
    text kind
    text name
    text contact_name
    text email
    text phone
    text address
    text notes
  }

  purchase_orders {
    int id PK
    int supplier_id FK
    text status
  }

  purchase_order_items {
    int id PK
    int purchase_order_id FK
    int book_id FK
    int quantity
    int received_quantity
  }

  purchase_order_emails {
    int id PK
    int purchase_order_id FK
    text to_email
    text subject
    text body
  }

  receipts {
    int id PK
    int sale_id FK
    text store_name
    text payment_method
    int total_cents
  }

  receipt_lines {
    int id PK
    int receipt_id FK
    text sku
    text title
    int quantity
    int line_total_cents
  }

  receipt_emails {
    int id PK
    int receipt_id FK
    text to_email
    text provider_id
  }

  holds {
    int id PK
    int book_id FK
    text customer_name
    text email
    text pickup
    text status
    int sale_id FK
  }

  hold_emails {
    int id PK
    int hold_id FK
    text kind
    text status
    text error
  }
```

A staff member is a `manager` or a `cashier`. `password_hash` stays empty until sign-in.

A book’s condition grade is `Fine`, `Very Good`, `Good`, `Fair`, or `Poor`. SKU is unique regardless of letter case. Price and stock cannot be negative.

A sale belongs to one staff member. Tax is 6 percent of the subtotal, rounded to the nearest cent. Its total is the subtotal plus tax. A completed sale names `cash` or `card`. A completed cash sale stores the amount tendered and the change due, and the tendered amount covers the total. A card sale does not store a cash tender or change. It stores the sandbox payment id and the last four digits, and it does not store the card number. Staff usernames are unique regardless of letter case. End of day counts completed sales on the local calendar date of `completed_at`. It reports the number of sales, the revenue, and the cash versus card split. A manager can see that day and download it as CSV. A cashier cannot.

A sale item belongs to one sale and one book. The same book appears once on a sale. The line total is the unit price times the quantity. A book or a staff member with a sale on record cannot be deleted, and a sale that still has items cannot be deleted.

A supplier is a `publisher`, a `manufacturer`, or a `supplier`. The name is required. Contact name, email, phone, address, and notes are the contact details. A purchase order names one supplier. A supplier that already has a purchase order cannot be deleted. The status on a purchase order is `Draft`, `Sent`, `Partially Received`, `Received`, or `Cancelled`. A line belongs to one order and one book. The same book appears once on an order, and the quantity is from 1 to 999. Lines change only while the order is a draft. An email stores the order text for the supplier's address. A receipt records how many copies of each line arrived and adds that count to stock in one save. Received can pass the ordered quantity. A line still short of the order is a shortage. A line past the order is an overage. The order becomes Partially Received while any line is short, and Received when every line has arrived in full. A cancelled order cannot be received.

A shopper can hold one copy from the public book page. The hold stores the name, the email, and a pickup choice of Today or a later calendar date within 30 days. Submitting it takes that copy off the shelf. A book with a hold on record cannot be deleted. Status moves from Confirmed to Ready, then to Picked Up. Picked Up names the open sale at the register, and paying that sale takes the copy. Order Confirmed and Ready for Pickup are sent through the local mail sandbox. A refused address is stored on the hold, and the hold still stands. No outside mail service is called.

A shopper can also put copies in a cart and check out. The order stores the buyer name, email, phone, billing address, and shipping address. Shipping is `media` (Media Mail, 499 cents) or `ground` (Ground, 850 cents). Tax is 6 percent of the book subtotal. The sale subtotal includes the shipping amount, and the receipt prints merchandise, shipping, tax, and the total on their own lines. The card form takes the name, number, expiration, and security code. The sale stores the sandbox payment id and the last four digits. It does not store the card number or the security code.

A completed sale keeps one customer receipt. The receipt stores the store name and address, the cashier, each line's title and price, the tax, the total, and the payment. Cash keeps the tendered amount and the change. Card keeps the last four digits and does not keep a cash tender. Printing that saved receipt again is a reprint. Email sends that receipt to the address entered for the sale, or to an address entered later on the desk. A refused address leaves the receipt on file.
