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

function postOrder(url, fields) {
  return fetch(`${url}/orders`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
  });
}

test("a copy on the shelf offers a purchase and a hold", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const detail = await (await fetch(`${url}/books/IT-1001`)).text();
    assert.match(detail, /Buy this copy/);
    assert.match(detail, /Hold this copy/);
    assert.match(detail, /action="\/orders"/);
    assert.match(detail, /\$10\.60 with tax/);
    assert.match(detail, /name="card_number"/);

    const gone = await (await fetch(`${url}/books/IT-1050`)).text();
    assert.equal(gone.includes("Buy this copy"), false);
    assert.equal(gone.includes("Reserve this copy"), false);
  } finally {
    server.close();
    db.close();
  }
});

test("buying a copy charges the sandbox card and leaves the shelf", async () => {
  const { db, server, url } = await listeningServer();
  try {
    assert.equal(stock(db, "IT-1001"), 2);
    const sold = await postOrder(url, {
      sku: "IT-1001",
      name: "Ada Reader",
      email: "reader@example.com",
      card_number: "4242 4242 4242 4242",
    });
    assert.equal(sold.status, 201);
    const page = await sold.text();
    assert.match(page, /Sold to Ada Reader/);
    assert.match(page, /Pride and Prejudice is paid for/);
    assert.match(page, /Charged \$10\.60 to the card ending 4242/);
    assert.match(page, /A receipt was sent to reader@example.com/);
    assert.equal(page.includes("4242 4242 4242 4242"), false);
    assert.equal(stock(db, "IT-1001"), 1);

    const sale = db
      .prepare(
        `
        SELECT sales.status, sales.payment_method, sales.total_cents, sales.payment_id,
               sales.card_last4, staff.username
        FROM sales
        JOIN staff ON staff.id = sales.staff_id
      `,
      )
      .get();
    assert.equal(sale.status, "completed");
    assert.equal(sale.payment_method, "card");
    assert.equal(sale.total_cents, 1060);
    assert.equal(sale.card_last4, "4242");
    assert.equal(sale.username, "shop");
    assert.match(sale.payment_id, /^pi_sandbox_[0-9a-f]{16}$/);

    const mail = db.prepare("SELECT to_email, provider_id, body FROM receipt_emails").get();
    assert.equal(mail.to_email, "reader@example.com");
    assert.match(mail.provider_id, /^msg_sandbox_/);
    assert.equal(mail.body.includes("4242 4242 4242 4242"), false);
    assert.match(mail.body, /Card ending 4242/);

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

test("a declined card or a refused receipt address does not invent a second charge", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const declined = await postOrder(url, {
      sku: "IT-1001",
      name: "Ada Reader",
      email: "reader@example.com",
      card_number: "4000 0000 0000 0002",
    });
    assert.equal(declined.status, 402);
    assert.match(await declined.text(), /Your card was declined/);
    assert.equal(stock(db, "IT-1001"), 2);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sales").get().count, 0);

    const bounced = await postOrder(url, {
      sku: "IT-1001",
      name: "Casey Reader",
      email: "bounce@example.com",
      card_number: "4242424242424242",
    });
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
