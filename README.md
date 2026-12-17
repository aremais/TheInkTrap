# The Ink Trap

Book store management app, live at [https://theinktrap.net](https://theinktrap.net). The public shop and the staff desk share one catalog, one stock count, and one set of prices.

## Stack

- Node.js 24
- Express
- SQLite, through Node's built-in `node:sqlite`

Apache on the VPS terminates TLS for `theinktrap.net` and proxies the site to the app. The app listens on `127.0.0.1:3000`. SQLite is the file `/var/www/theinktrap/data/bookstore.sqlite`. The process is the `theinktrap` service, run as `ubuntu` from `/var/www/theinktrap`, with `NODE_ENV=production`.

The home page is the public shop. Staff sign-in is at `/staff`. A session is required for the catalog API and every staff screen. `GET /health` stays open so the deploy check can reach it, and returns `{"ok":true,"database":"connected","app":"the-ink-trap"}` when migrations have run.

Startup creates two staff accounts when those usernames are missing. Passwords are stored as scrypt hashes.

| Username | Password | Role |
| --- | --- | --- |
| manager | inktrap-manager | Manager |
| cashier | inktrap-cashier | Cashier |

The tables are staff, books, sales, sale items, receipts, suppliers, purchase orders, and holds. Prices are integer cents. The diagram and the rules are in `docs/schema.md`. The first start loads 50 sample titles.

Signed-in staff keep the supplier directory on `/staff`. A record is a publisher, a manufacturer, or a supplier, with a contact name, email, phone, and address. Search matches part of a name, a contact, an email, a phone, or an address. A supplier that already has a purchase order cannot be deleted.

A purchase order on `/staff` names one of those suppliers and adds catalog titles. The same title stays one line, and the quantity goes up. Titles with one copy or none on hand are listed as low stock and can be added from that list. Status is Draft, Sent, Partially Received, Received, or Cancelled. Lines change only while the order is a draft. Print opens `/staff/purchase-orders/<id>`. Email stores the order text for the supplier's address. That message is kept on the order and is not sent to a mail server.

Receiving on `/staff` selects one of those orders and takes the quantity that arrived on each line. Confirm receipt adds those quantities to stock, flags a shortage when a line is still short of the order, flags an overage when a line is past the order, and sets the status to Partially Received or Received. A cancelled order cannot be received.

Signed-in staff search the catalog from the Search frame. A match can be part of a title, an author, or an SKU, and each hit shows how many copies are on hand. Add, or a SKU typed on the sale, puts that copy on the staff member's open sale. The cart shows each line, 6 percent tax, and the total. Change price on a line needs a manager username and password; a manager already signed in can change it without re-entering credentials. The shelf price in the catalog is not rewritten.

Cash records the amount tendered and the change due. Card uses the shop card below. Confirming the payment saves the sale, its lines, the stock drop, and a customer receipt together. A declined card leaves the sale open and leaves stock unchanged. A sale is refused when the copy is already out of stock.

The receipt prints the store name and address, each line, the tax, the total, and the payment. A shipped order also prints the postage and the ship-to address. Print opens `/staff/receipts/<id>`, and that same page is the reprint. A shop order emails that receipt to the buyer. Staff can email a saved receipt to an address too. The message is from `receipts@theinktrap.net`. The server delivers it to the recipient's mail exchanger. `bounce@example.com` is refused, and the receipt stays on file.

A cashier on `/staff` sees the register only: Search, Sale, Payment, Pickup, Receipts, and Stock. A manager sees that desk plus Catalog, Import, Suppliers, Purchase orders, Receiving, and End of day. End of day shows completed sales for a chosen local date: how many, the revenue, and the cash versus card split. Download CSV saves that summary and each sale. A cashier cannot open those manager tools, and the export answers "Only a manager can close the day."

A shopper adds copies from a book page to a cart, then checks out. Checkout takes the buyer’s name, email, phone, billing address, and shipping address, plus Media Mail ($4.99) or Ground ($8.50). The shipping address can be copied from the billing address. The card form takes the name on the card, the number, the expiration, and the security code. Tax is 6 percent of the books. The charge stores the last four digits. The card number and the security code are not stored. The receipt for that order is emailed to the buyer from the server.

A shopper can also hold one copy from the public book page with a name, an email, and a pickup choice of Today or a later calendar date within 30 days. Submitting it takes that copy off the shelf. Staff see the hold on the Pickup frame, mark it ready, then open it on the register. Order Confirmed and Ready for Pickup are stored on the hold. They are not delivered to the customer's mailbox. `bounce@example.com` is refused and the failure is stored on the hold. The hold still stands.

A manager downloads a CSV template, or the logbook sample at `data/logbook-sample.csv`, and uploads it from the Import frame. Valid rows are saved. A row that fails validation is skipped, listed on the page, and included in a downloadable error report. A cashier cannot import. The sample has 20 new titles plus two rows the report rejects: one with no title, and one whose SKU is already on the shelf.

## Cards

The shop and the staff register check the card in the app. No card network is called. The accepted card is `4242 4242 4242 4242`. Any future expiration and any 3-digit code will do. The card `4000 0000 0000 0002` is declined, the sale stays open, and stock is unchanged.

## Server

A push to `main` runs the tests. If they pass, GitHub Actions runs `scripts/vps-deploy.sh` on the VPS. That script installs Node 24 when the server does not already have it, installs production dependencies, restarts `theinktrap`, and checks `/health` before reloading Apache.

The service sets `NODE_ENV=production`, `HOST=127.0.0.1`, `PORT=3000`, and `DB_PATH=/var/www/theinktrap/data/bookstore.sqlite`. Apache's document root for the site is `/var/www/theinktrap/public`.
