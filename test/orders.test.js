import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";
import { migrate, openDatabase } from "../src/db.js";

async function listeningServer() {
  const db = openDatabase(":memory:");
  migrate(db);
  const app = createApp(db);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  return { db, server, url: `http://127.0.0.1:${port}` };
}

function stock(db, sku) {
  return db.prepare("SELECT stock_count FROM books WHERE sku = ?").get(sku).stock_count;
}

function cookieHeader(response) {
  return response.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
}

function buyer(extra = {}) {
  const year = new Date().getFullYear() + 2;
  return {
    name: "Ada Reader",
    email: "reader@example.com",
    phone: "216-555-0148",
    bill_line1: "14 Binder Lane",
    bill_line2: "Apt 2",
    bill_city: "Canal City",
    bill_region: "OH",
    bill_postal: "44114",
    bill_country: "United States",
    ship_same: "1",
    shipping_method: "media",
    card_name: "Ada Reader",
    card_number: "4242 4242 4242 4242",
    exp_month: "12",
    exp_year: String(year),
    cvc: "123",
    ...extra,
  };
}

async function addCopy(url, sku, cookie = "", quantity = "1") {
  const headers = { "content-type": "application/x-www-form-urlencoded" };
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${url}/cart`, {
    method: "POST",
    redirect: "manual",
    headers,
    body: new URLSearchParams({ sku, quantity }),
  });
  return { response, cookie: cookieHeader(response) || cookie };
}

function postCheckout(url, cookie, fields) {
  return fetch(`${url}/checkout`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      cookie,
    },
    body: new URLSearchParams(fields),
  });
}

test("a copy on the shelf can be added to the cart, and checkout asks for the buyer, shipping, and the card", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const detail = await (await fetch(`${url}/books/IT-1001`)).text();
    assert.match(detail, /Add to cart/);
    assert.match(detail, /Hold this copy/);
    assert.match(detail, /action="\/cart"/);
    assert.equal(detail.includes('name="card_number"'), false);

    const gone = await (await fetch(`${url}/books/IT-1050`)).text();
    assert.equal(gone.includes("Add to cart"), false);
    assert.equal(gone.includes("Reserve this copy"), false);

    const added = await addCopy(url, "IT-1001");
    assert.equal(added.response.status, 303);
    const checkout = await fetch(`${url}/checkout`, { headers: { cookie: added.cookie } });
    const page = await checkout.text();
    assert.match(page, /name="card_number"/);
    assert.match(page, /name="exp_month"/);
    assert.match(page, /name="exp_year"/);
    assert.match(page, /name="cvc"/);
    assert.match(page, /name="card_name"/);
    assert.match(page, /name="bill_line1"/);
    assert.match(page, /name="ship_line1"/);
    assert.match(page, /Same as above address/);
    assert.match(page, /name="ship_same"/);
    assert.match(page, /name="shipping_method"/);
    assert.match(page, /Media Mail/);
    assert.match(page, /\$4\.99/);
    assert.match(page, /\$10\.00/);
    assert.match(page, /\$0\.60/);
    assert.match(page, /\$15\.59/);
  } finally {
    server.close();
    db.close();
  }
});

test("buying a copy charges the sandbox card, stores the address, and leaves the shelf", async () => {
  const { db, server, url } = await listeningServer();
  try {
    assert.equal(stock(db, "IT-1001"), 2);
    const added = await addCopy(url, "IT-1001");
    const sold = await postCheckout(url, added.cookie, buyer());
    assert.equal(sold.status, 201);
    const page = await sold.text();
    assert.match(page, /Sold to Ada Reader/);
    assert.match(page, /Pride and Prejudice/);
    assert.match(page, /Charged \$15\.59 to the card ending 4242/);
    assert.match(page, /14 Binder Lane/);
    assert.match(page, /Apt 2/);
    assert.match(page, /Canal City, OH 44114/);
    assert.match(page, /Media Mail/);
    assert.match(page, /A receipt was sent to reader@example.com/);
    assert.equal(page.includes("4242 4242 4242 4242"), false);
    assert.equal(page.includes("4242424242424242"), false);
    assert.equal(stock(db, "IT-1001"), 1);

    const sale = db
      .prepare(
        `
        SELECT sales.status, sales.payment_method, sales.subtotal_cents, sales.tax_cents,
               sales.total_cents, sales.payment_id, sales.card_last4, staff.username
        FROM sales
        JOIN staff ON staff.id = sales.staff_id
      `,
      )
      .get();
    assert.equal(sale.status, "completed");
    assert.equal(sale.payment_method, "card");
    assert.equal(sale.subtotal_cents, 1499);
    assert.equal(sale.tax_cents, 60);
    assert.equal(sale.total_cents, 1559);
    assert.equal(sale.card_last4, "4242");
    assert.equal(sale.username, "shop");
    assert.match(sale.payment_id, /^pi_sandbox_[0-9a-f]{16}$/);

    const order = db.prepare("SELECT * FROM shop_orders").get();
    assert.equal(order.buyer_name, "Ada Reader");
    assert.equal(order.email, "reader@example.com");
    assert.equal(order.phone, "216-555-0148");
    assert.equal(order.bill_line1, "14 Binder Lane");
    assert.equal(order.ship_city, "Canal City");
    assert.equal(order.ship_region, "OH");
    assert.equal(order.ship_postal, "44114");
    assert.equal(order.shipping_method, "media");
    assert.equal(order.shipping_cents, 499);
    assert.equal(JSON.stringify(order).includes("4242424242424242"), false);
    const columns = db.prepare("PRAGMA table_info(shop_orders)").all().map((column) => column.name);
    assert.equal(columns.includes("card_number"), false);
    assert.equal(columns.includes("cvc"), false);

    const mail = db.prepare("SELECT to_email, provider_id, body FROM receipt_emails").get();
    assert.equal(mail.to_email, "reader@example.com");
    assert.match(mail.provider_id, /^msg_sandbox_/);
    assert.match(mail.body, /Subtotal: \$10\.00/);
    assert.match(mail.body, /Shipping \(Media Mail\): \$4\.99/);
    assert.match(mail.body, /Tax: \$0\.60/);
    assert.match(mail.body, /Total: \$15\.59/);
    assert.match(mail.body, /Ship to:/);
    assert.match(mail.body, /14 Binder Lane/);
    assert.match(mail.body, /Card ending 4242/);
    assert.equal(mail.body.includes("4242 4242 4242 4242"), false);
    assert.equal(mail.body.includes("4242424242424242"), false);

    const cleared = await fetch(`${url}/cart`, { headers: { cookie: cookieHeader(sold) } });
    const cart = await cleared.text();
    assert.match(cart, /The cart is empty/);
    assert.equal(cart.includes("Pride and Prejudice"), false);

    const signedIn = await fetch(`${url}/sign-in`, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username: "shop", password: "shop" }),
    });
    assert.equal(signedIn.status, 401);
  } finally {
    server.close();
    db.close();
  }
});

test("a different shipping address and ground postage are kept on the order", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const added = await addCopy(url, "IT-1001");
    const { ship_same, ...fields } = buyer({
      shipping_method: "ground",
      ship_line1: "9 Canal Street",
      ship_line2: "",
      ship_city: "Oberlin",
      ship_region: "OH",
      ship_postal: "44074",
      ship_country: "United States",
    });
    const sold = await postCheckout(url, added.cookie, fields);
    assert.equal(sold.status, 201);
    const page = await sold.text();
    assert.match(page, /Charged \$19\.10/);
    assert.match(page, /9 Canal Street/);
    assert.match(page, /Oberlin, OH 44074/);
    assert.match(page, /Billed to/);
    assert.match(page, /14 Binder Lane/);
    const order = db.prepare("SELECT ship_city, bill_city, shipping_method, shipping_cents FROM shop_orders").get();
    assert.equal(order.ship_city, "Oberlin");
    assert.equal(order.bill_city, "Canal City");
    assert.equal(order.shipping_method, "ground");
    assert.equal(order.shipping_cents, 850);
    assert.match(db.prepare("SELECT body FROM receipt_emails").get().body, /Billed to:/);
  } finally {
    server.close();
    db.close();
  }
});

test("a declined card, a bad security code, or a missing address does not take the copy", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const first = await addCopy(url, "IT-1001");
    const declined = await postCheckout(url, first.cookie, buyer({ card_number: "4000 0000 0000 0002" }));
    assert.equal(declined.status, 402);
    const declinedPage = await declined.text();
    assert.match(declinedPage, /Your card was declined/);
    assert.match(declinedPage, /value="Ada Reader"/);
    assert.equal(declinedPage.includes("4000000000000002"), false);
    assert.equal(declinedPage.includes("4000 0000 0000 0002"), false);
    assert.equal(stock(db, "IT-1001"), 2);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sales").get().count, 0);

    const expired = previousMonth();
    const stale = await postCheckout(
      url,
      first.cookie,
      buyer({ exp_month: expired.month, exp_year: expired.year }),
    );
    assert.equal(stale.status, 400);
    assert.match(await stale.text(), /expiration date that has not passed/);
    assert.equal(stock(db, "IT-1001"), 2);

    const code = await postCheckout(url, first.cookie, buyer({ cvc: "12" }));
    assert.equal(code.status, 400);
    assert.match(await code.text(), /3-digit security code/);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sales").get().count, 0);

    const address = await postCheckout(url, first.cookie, buyer({ bill_line1: "" }));
    assert.equal(address.status, 400);
    assert.match(await address.text(), /street address/);
    assert.equal(stock(db, "IT-1001"), 2);

    const bounced = await postCheckout(url, first.cookie, buyer({ email: "bounce@example.com", name: "Casey Reader" }));
    assert.equal(bounced.status, 201);
    assert.match(await bounced.text(), /This sale still stands/);
    assert.equal(stock(db, "IT-1001"), 1);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM receipt_emails").get().count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sales WHERE status = 'completed'").get().count, 1);
  } finally {
    server.close();
    db.close();
  }
});

test("two copies are charged once and leave the shelf together", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const added = await addCopy(url, "IT-1001", "", "2");
    const sold = await postCheckout(url, added.cookie, buyer());
    assert.equal(sold.status, 201);
    assert.match(await sold.text(), /Charged \$26\.19/);
    assert.equal(stock(db, "IT-1001"), 0);
    const line = db.prepare("SELECT quantity, line_total_cents FROM sale_items").get();
    assert.equal(line.quantity, 2);
    assert.equal(line.line_total_cents, 2000);
  } finally {
    server.close();
    db.close();
  }
});

function previousMonth() {
  const now = new Date();
  if (now.getMonth() === 0) return { month: "12", year: String(now.getFullYear() - 1) };
  return { month: String(now.getMonth()).padStart(2, "0"), year: String(now.getFullYear()) };
}
