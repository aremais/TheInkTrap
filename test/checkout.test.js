import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { DEMO_STAFF, ensureDemoStaff } from "../src/auth.js";
import { createApp } from "../src/app.js";
import { migrate, openDatabase } from "../src/db.js";
import { DECLINED_CARD_NUMBER, TEST_CARD_NUMBER } from "../src/payments.js";

async function listeningServer() {
  const db = openDatabase(":memory:");
  migrate(db);
  ensureDemoStaff(db);
  const app = createApp(db);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  return { db, server, url: `http://127.0.0.1:${port}` };
}

function cookieHeader(response) {
  return response.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
}

async function session(url, member) {
  const signedIn = await fetch(`${url}/sign-in`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username: member.username, password: member.password }),
  });
  assert.equal(signedIn.status, 303);
  return cookieHeader(signedIn);
}

function send(url, cookie, path, options = {}) {
  const headers = new Headers(options.headers);
  headers.set("cookie", cookie);
  return fetch(`${url}${path}`, { ...options, headers });
}

function add(url, cookie, sku) {
  return send(url, cookie, "/api/sales/open/items", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sku }),
  });
}

function cardFields(overrides = {}) {
  const year = String(new Date().getFullYear() + 1);
  return {
    card_name: "Ada Reader",
    card_number: TEST_CARD_NUMBER,
    exp_month: "12",
    exp_year: year,
    cvc: "123",
    ...overrides,
  };
}

function pay(url, cookie, body) {
  return send(url, cookie, "/api/sales/open/pay", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function stock(db, sku) {
  return db.prepare("SELECT stock_count FROM books WHERE sku = ?").get(sku).stock_count;
}

test("a two-line cash sale stores tax, tender, and change, and reduces stock", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const cashier = await session(url, DEMO_STAFF[1]);
    assert.equal((await add(url, cashier, "IT-1001")).status, 200);
    assert.equal((await add(url, cashier, "IT-1009")).status, 200);

    const short = await pay(url, cashier, { method: "cash", tendered: "10.00" });
    assert.equal(short.status, 400);
    assert.equal(stock(db, "IT-1001"), 2);
    assert.equal(stock(db, "IT-1009"), 3);
    assert.equal(
      db.prepare(
        "SELECT sales.status FROM sales JOIN staff ON staff.id = sales.staff_id WHERE staff.username = 'cashier'",
      ).get().status,
      "open",
    );

    const paid = await pay(url, cashier, { method: "cash", tendered: "30.00" });
    assert.equal(paid.status, 200);
    const sale = await paid.json();
    assert.equal(sale.status, "completed");
    assert.equal(sale.payment_method, "cash");
    assert.equal(sale.lines.length, 2);
    assert.equal(sale.subtotal_cents, 2000);
    assert.equal(sale.tax_cents, 120);
    assert.equal(sale.total_cents, 2120);
    assert.equal(sale.tendered_cents, 3000);
    assert.equal(sale.change_due_cents, 880);
    assert.equal(sale.payment_id, null);
    assert.equal(stock(db, "IT-1001"), 1);
    assert.equal(stock(db, "IT-1009"), 2);

    const open = await send(url, cashier, "/api/sales/open");
    assert.equal((await open.json()).id, null);
    const latest = await send(url, cashier, "/api/sales/latest");
    assert.equal((await latest.json()).id, sale.id);
  } finally {
    server.close();
    db.close();
  }
});

test("a declined card stores no completed sale, and a successful card keeps only the token and last four", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const cashier = await session(url, DEMO_STAFF[1]);
    assert.equal((await add(url, cashier, "IT-1009")).status, 200);
    assert.equal(stock(db, "IT-1009"), 3);

    const incomplete = await pay(url, cashier, { method: "card", card_number: TEST_CARD_NUMBER });
    assert.equal(incomplete.status, 400);
    assert.deepEqual(await incomplete.json(), { error: "Enter the name on the card." });

    const badCode = await pay(url, cashier, { method: "card", ...cardFields({ cvc: "12" }) });
    assert.equal(badCode.status, 400);
    assert.deepEqual(await badCode.json(), { error: "Enter the 3-digit security code." });

    const declined = await pay(url, cashier, {
      method: "card",
      ...cardFields({ card_number: DECLINED_CARD_NUMBER }),
    });
    assert.equal(declined.status, 402);
    assert.deepEqual(await declined.json(), { error: "Your card was declined." });
    assert.equal(stock(db, "IT-1009"), 3);
    assert.equal(db.prepare("SELECT status FROM sales").get().status, "open");
    assert.equal(JSON.stringify(db.prepare("SELECT * FROM sales").all()).includes(DECLINED_CARD_NUMBER), false);

    const charged = await pay(url, cashier, {
      method: "card",
      ...cardFields({ card_number: "4242 4242 4242 4242" }),
    });
    assert.equal(charged.status, 200);
    const sale = await charged.json();
    assert.equal(sale.status, "completed");
    assert.equal(sale.payment_method, "card");
    assert.equal(sale.subtotal_cents, 1000);
    assert.equal(sale.tax_cents, 60);
    assert.equal(sale.total_cents, 1060);
    assert.equal(sale.tendered_cents, null);
    assert.equal(sale.change_due_cents, null);
    assert.equal(sale.card_last4, "4242");
    assert.match(sale.payment_id, /^pi_sandbox_[0-9a-f]{16}$/);
    assert.equal(stock(db, "IT-1009"), 2);

    const stored = JSON.stringify(db.prepare("SELECT * FROM sales").all());
    assert.equal(stored.includes(TEST_CARD_NUMBER), false);
    assert.equal(stored.includes(DECLINED_CARD_NUMBER), false);
  } finally {
    server.close();
    db.close();
  }
});

test("the second cashier cannot sell the last copy, and a zero-stock sale is refused", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const cashier = await session(url, DEMO_STAFF[1]);
    const manager = await session(url, DEMO_STAFF[0]);
    assert.equal(stock(db, "IT-1002"), 1);

    assert.equal((await add(url, cashier, "IT-1002")).status, 200);
    assert.equal((await add(url, manager, "IT-1002")).status, 200);

    const first = await pay(url, cashier, { method: "cash", tendered: "20.00" });
    assert.equal(first.status, 200);
    assert.equal(stock(db, "IT-1002"), 0);

    const second = await pay(url, manager, { method: "cash", tendered: "20.00" });
    assert.equal(second.status, 409);
    assert.deepEqual(await second.json(), { error: "This book is out of stock." });
    assert.equal(stock(db, "IT-1002"), 0);
    assert.equal(
      db.prepare("SELECT status FROM sales WHERE staff_id = (SELECT id FROM staff WHERE username = 'manager')").get()
        .status,
      "open",
    );

    const blocked = await add(url, cashier, "IT-1050");
    assert.equal(blocked.status, 409);
    assert.deepEqual(await blocked.json(), { error: "This book is out of stock." });
    assert.equal(stock(db, "IT-1050"), 0);
  } finally {
    server.close();
    db.close();
  }
});
