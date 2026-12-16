# The Ink Trap

Book Store Management staff app. Sprint 1 starts here: a running app, a database, and a staging deploy.

## Stack

- Node.js 24
- Express
- SQLite, through Node's built-in `node:sqlite`

The staging server is Apache. It proxies the site to this app. SQLite is a file on that server (`data/bookstore.sqlite`), so a deploy does not need a separate database to be created first.

## Local

Requires Node.js 24.

```bash
npm install
npm test
npm start
```

Site link: http://theinktrap.net/

The home page is the public shop. It reads the same books, stock, and prices as the staff catalog. Staff sign-in is at `/staff`. A session is required for the catalog API and every later staff screen. `GET /health` stays open so the deploy check can reach it, and returns `{"ok":true,"database":"connected","app":"the-ink-trap"}` when migrations have run.

Startup creates two staff accounts when those usernames are missing. Passwords are stored as scrypt hashes.

| Username | Password | Role |
| --- | --- | --- |
| manager | inktrap-manager | Manager |
| cashier | inktrap-cashier | Cashier |

`PORT`, `HOST`, and `DB_PATH` override the defaults (`3000`, `127.0.0.1`, and `data/bookstore.sqlite`).

The tables are staff, books, sales, sale items, receipts, suppliers, purchase orders, and holds. Prices are integer cents. The diagram and the rules are in `docs/schema.md`. Migrations load 50 sample titles.

Signed-in staff keep the supplier directory on `/staff`. A record is a publisher, a manufacturer, or a supplier, with a contact name, email, phone, and address. Search matches part of a name, a contact, an email, a phone, or an address. A supplier that already has a purchase order cannot be deleted.

A purchase order on `/staff` names one of those suppliers and adds catalog titles. The same title stays one line, and the quantity goes up. Titles with one copy or none on hand are listed as low stock and can be added from that list. Status is Draft, Sent, Partially Received, Received, or Cancelled. Lines change only while the order is a draft. Print opens `/staff/purchase-orders/<id>`. Email stores the order text for the supplier's address. No outside mail service is called.

Receiving on `/staff` selects one of those orders and takes the quantity that arrived on each line. Confirm receipt adds those quantities to stock, flags a shortage when a line is still short of the order, flags an overage when a line is past the order, and sets the status to Partially Received or Received. A cancelled order cannot be received.

Signed-in staff search the catalog from the Search frame. A match can be part of a title, an author, or a SKU, and each hit shows how many copies are on hand. Add, or a SKU typed on the sale, puts that copy on the staff member's open sale. The cart shows each line, 6 percent tax, and the total.

Cash records the amount tendered and the change due. Card uses the sandbox below. Confirming the payment saves the sale, its lines, the stock drop, and a customer receipt together. A declined card leaves the sale open and leaves stock unchanged. A sale is refused when the copy is already out of stock.

The receipt prints the store name and address, each line, the tax, the total, and the payment. A shipped order also prints the postage and the ship-to address. Print opens `/staff/receipts/<id>`, and that same page is the reprint. A shop order emails that receipt to the buyer. Staff can email a saved receipt to an address too. The message is from `receipts@theinktrap.net`. `bounce@example.com` is refused, and the receipt stays on file.

```bash
npm run mail:test
```

A manager opens End of day on `/staff`, chooses a date, and sees the completed sales for that local date: how many, the revenue, and the cash versus card split. Download CSV saves that summary and each sale. A cashier does not see the totals, and the export answers "Only a manager can close the day."

A shopper adds copies from a book page to a cart, then checks out. Checkout takes the buyer’s name, email, phone, billing address, and shipping address, plus Media Mail ($4.99) or Ground ($8.50). The card form takes the name on the card, the number, the expiration, and the security code. Tax is 6 percent of the books. The charge stores the last four digits. The card number and the security code are not stored.

A shopper can also hold one copy from the public book page with a name, an email, and a pickup choice of Today, Tomorrow, or This week. Submitting it takes that copy off the shelf. Staff see the hold on the Pickup frame, mark it ready, then open it on the register. Order Confirmed and Ready for Pickup go out through the same local mail sandbox. `bounce@example.com` is refused and the failure is stored on the hold. The hold still stands. No outside mail service is called.

A manager downloads a CSV template, or the logbook sample at `data/logbook-sample.csv`, and uploads it from the Import frame. Valid rows are saved. A row that fails validation is skipped, listed on the page, and included in a downloadable error report. A cashier cannot import. The sample has 20 new titles plus two rows the report rejects: one with no title, and one whose SKU is already on the shelf.

## Payment sandbox

Card checkout uses a local sandbox. No Stripe account and no network call. The sandbox account is `acct_inktrap_sandbox` and the key is `sk_test_inktrap_sandbox`.

```bash
npm run charge:test
```

That charges the Visa test card `4242 4242 4242 4242` for $0.50 and prints a succeeded payment id. The card `4000 0000 0000 0002` is declined. A live key is refused.

## Staging

A push to `main` runs the tests. If they pass, GitHub Actions runs `scripts/vps-deploy.sh` on the VPS. That script installs Node 24 when the server does not already have it, installs dependencies, restarts the app, and checks `/health` before reloading Apache.
