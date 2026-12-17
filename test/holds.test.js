import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { DEMO_STAFF, ensureDemoStaff } from "../src/auth.js";
import { createApp } from "../src/app.js";
import { migrate, openDatabase } from "../src/db.js";
import { addDaysYmd, localYmd } from "../src/holds.js";

function laterDate(days = 3) {
  return addDaysYmd(localYmd(), days);
}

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

async function session(url, member) {
  const signedIn = await fetch(`${url}/sign-in`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username: member.username, password: member.password }),
  });
  assert.equal(signedIn.status, 303);
  return signedIn.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
}

function send(url, cookie, path, options = {}) {
  const headers = new Headers(options.headers);
  if (cookie) headers.set("cookie", cookie);
  return fetch(`${url}${path}`, { ...options, headers });
}

function stock(db, sku) {
  return db.prepare("SELECT stock_count FROM books WHERE sku = ?").get(sku).stock_count;
}

function postHold(url, fields) {
  return fetch(`${url}/holds`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
  });
}

test("a copy on the shelf offers a hold, and the queue waits for staff", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const copy = await (await fetch(`${url}/books/IT-1001`)).text();
    assert.match(copy, /Hold this copy/);
    assert.match(copy, /name="name"/);
    assert.match(copy, /name="email"/);
    assert.match(copy, /Today/);
    assert.match(copy, /Later date/);
    assert.match(copy, /type="date"/);
    assert.match(copy, /name="pickup_when"/);
    assert.doesNotMatch(copy, /Tomorrow/);
    assert.doesNotMatch(copy, /This week/);

    const gone = await (await fetch(`${url}/books/IT-1050`)).text();
    assert.equal(gone.includes("Reserve this copy"), false);

    const closed = await send(url, "", "/api/holds");
    assert.equal(closed.status, 401);

    const cashier = await session(url, DEMO_STAFF[1]);
    const page = await (await send(url, cashier, "/staff")).text();
    assert.match(page, /id="pickup-list"/);
    assert.match(page, /Mark an order ready/);

    const signedOut = await (await fetch(`${url}/staff`)).text();
    assert.equal(signedOut.includes('id="pickup-list"'), false);
    assert.equal(signedOut.includes('id="sale-sku"'), false);
    assert.match(signedOut, /Sign in/);
  } finally {
    server.close();
    db.close();
  }
});

test("submitting a hold reserves that copy, and a refused email stays on the order", async () => {
  const { db, server, url } = await listeningServer();
  try {
    assert.equal(stock(db, "IT-1001"), 2);
    const reserved = await postHold(url, {
      sku: "IT-1001",
      name: "Ada Reader",
      email: "reader@example.com",
      pickup: "Today",
    });
    assert.equal(reserved.status, 201);
    const page = await reserved.text();
    assert.match(page, /Held for Ada Reader/);
    assert.match(page, /Pride and Prejudice is reserved for pickup today/);
    assert.match(page, /A confirmation was sent to reader@example.com/);
    assert.equal(stock(db, "IT-1001"), 1);

    const mail = db.prepare("SELECT kind, status, provider_id FROM hold_emails").get();
    assert.equal(mail.kind, "Order Confirmed");
    assert.equal(mail.status, "sent");
    assert.match(mail.provider_id, /^msg_sandbox_/);

    const later = laterDate(5);
    const bounced = await postHold(url, {
      sku: "IT-1001",
      name: "Casey Reader",
      email: "bounce@example.com",
      pickup_when: "later",
      pickup_date: later,
    });
    assert.equal(bounced.status, 201);
    const bouncedPage = await bounced.text();
    assert.match(bouncedPage, /This copy is still held/);
    assert.match(bouncedPage, new RegExp(`reserved for pickup on`));
    assert.equal(stock(db, "IT-1001"), 0);
    assert.equal(db.prepare("SELECT pickup FROM holds WHERE email = 'bounce@example.com'").get().pickup, later);
    const failure = db
      .prepare("SELECT status, error FROM hold_emails WHERE to_email = 'bounce@example.com'")
      .get();
    assert.equal(failure.status, "failed");
    assert.equal(failure.error, "The mail provider refused that address.");

    const late = await postHold(url, {
      sku: "IT-1001",
      name: "Late Reader",
      email: "late@example.com",
      pickup_when: "later",
      pickup_date: laterDate(2),
    });
    assert.equal(late.status, 409);
    assert.match(await late.text(), /That copy is out of stock/);
    assert.equal(stock(db, "IT-1001"), 0);

    const before = stock(db, "IT-1009");
    const badEmail = await postHold(url, {
      sku: "IT-1009",
      name: "Ada Reader",
      email: "not-an-email",
      pickup: "Today",
    });
    assert.equal(badEmail.status, 400);
    assert.match(await badEmail.text(), /Please enter a valid email/);
    const nameless = await postHold(url, {
      sku: "IT-1009",
      name: "  ",
      email: "ada@example.com",
      pickup: "Today",
    });
    assert.equal(nameless.status, 400);
    assert.match(await nameless.text(), /Enter a name/);
    const badDay = await postHold(url, {
      sku: "IT-1009",
      name: "Ada Reader",
      email: "ada@example.com",
      pickup: "Friday",
    });
    assert.equal(badDay.status, 400);
    assert.match(await badDay.text(), /Choose today or a later pickup date/);
    const past = await postHold(url, {
      sku: "IT-1009",
      name: "Ada Reader",
      email: "ada@example.com",
      pickup_when: "later",
      pickup_date: localYmd(),
    });
    assert.equal(past.status, 400);
    assert.match(await past.text(), /Choose a pickup date after today/);
    assert.equal(stock(db, "IT-1009"), before);

    const missing = await postHold(url, {
      sku: "IT-9999",
      name: "Ada Reader",
      email: "ada@example.com",
      pickup: "Today",
    });
    assert.equal(missing.status, 404);

    const cashier = await session(url, DEMO_STAFF[1]);
    const ready = await send(url, cashier, "/api/holds/2/ready", { method: "POST" });
    assert.equal(ready.status, 200);
    assert.equal((await ready.json()).message, "Marked ready. The ready email could not be sent.");
    const queue = await (await send(url, cashier, "/api/holds")).json();
    const bouncedHold = queue.find((hold) => hold.email === "bounce@example.com");
    assert.equal(bouncedHold.status, "Ready");
    assert.equal(bouncedHold.emails.filter((email) => email.status === "failed").length, 2);
  } finally {
    server.close();
    db.close();
  }
});

test("staff mark a hold ready, open it on the register, and payment takes that copy", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const placed = await postHold(url, {
      sku: "IT-1001",
      name: "Sam Reader",
      email: "sam@example.com",
      pickup_when: "later",
      pickup_date: laterDate(7),
    });
    assert.equal(placed.status, 201);
    assert.equal(stock(db, "IT-1001"), 1);

    const cashier = await session(url, DEMO_STAFF[1]);
    const early = await send(url, cashier, "/api/holds/1/pickup", { method: "POST" });
    assert.equal(early.status, 409);
    assert.equal((await early.json()).error, "Mark the order ready before opening the sale.");

    const ready = await send(url, cashier, "/api/holds/1/ready", { method: "POST" });
    assert.equal(ready.status, 200);
    assert.equal((await ready.json()).message, "Ready for pickup email sent to sam@example.com.");
    const again = await send(url, cashier, "/api/holds/1/ready", { method: "POST" });
    assert.equal(again.status, 409);

    const added = await send(url, cashier, "/api/sales/open/items", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sku: "IT-1002" }),
    });
    assert.equal(added.status, 200);
    const openSale = await added.json();

    const picked = await send(url, cashier, "/api/holds/1/pickup", { method: "POST" });
    assert.equal(picked.status, 200);
    const opened = await picked.json();
    assert.equal(opened.message, "Opened on the register.");
    assert.equal(opened.sale.id, openSale.id);
    assert.deepEqual(
      opened.sale.lines.map((line) => line.sku),
      ["IT-1002", "IT-1001"],
    );
    assert.equal(stock(db, "IT-1001"), 2);

    const paid = await send(url, cashier, "/api/sales/open/pay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ method: "cash", tendered: "25.00" }),
    });
    assert.equal(paid.status, 200);
    assert.equal(stock(db, "IT-1001"), 1);
    assert.equal(stock(db, "IT-1002"), 0);
    const hold = db.prepare("SELECT status, sale_id FROM holds WHERE id = 1").get();
    assert.equal(hold.status, "Picked Up");
    assert.equal(hold.sale_id, openSale.id);

    const repeat = await send(url, cashier, "/api/holds/1/pickup", { method: "POST" });
    assert.equal(repeat.status, 409);
    assert.equal((await repeat.json()).error, "This order is already on a sale.");
  } finally {
    server.close();
    db.close();
  }
});
