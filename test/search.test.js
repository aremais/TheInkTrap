import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { DEMO_STAFF, ensureDemoStaff } from "../src/auth.js";
import { createApp } from "../src/app.js";
import { migrate, openDatabase } from "../src/db.js";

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

function signIn(url, member) {
  return fetch(`${url}/sign-in`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username: member.username, password: member.password }),
  });
}

async function session(url, member) {
  const signedIn = await signIn(url, member);
  assert.equal(signedIn.status, 303);
  return cookieHeader(signedIn);
}

function send(url, cookie, path, options = {}) {
  const headers = new Headers(options.headers);
  if (cookie) headers.set("cookie", cookie);
  return fetch(`${url}${path}`, { ...options, headers });
}

test("staff search matches a partial title, author, or SKU and shows stock", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const locked = await fetch(`${url}/api/search?q=pride`);
    assert.equal(locked.status, 401);

    const manager = await session(url, DEMO_STAFF[0]);
    const cashier = await session(url, DEMO_STAFF[1]);

    const desk = await send(url, cashier, "/staff");
    const html = await desk.text();
    assert.match(html, /id="search-q"/);
    assert.match(html, /id="sale-sku"/);
    assert.match(html, /id="sale-lines"/);
    assert.match(html, /id="pay-chooser"/);
    assert.match(html, /data-pay-method="cash"/);
    assert.match(html, /data-pay-method="card"/);
    assert.match(html, /data-pay-method="gift"/);
    assert.match(html, /id="cash-tendered"/);
    assert.match(html, /id="card-name"/);
    assert.match(html, /id="card-number"/);
    assert.match(html, /id="card-exp-month"/);
    assert.match(html, /id="card-exp-year"/);
    assert.match(html, /id="card-cvc"/);
    assert.match(html, /id="gift-number"/);
    assert.match(html, /id="stock-lines"/);
    assert.doesNotMatch(html, /id="import-file"/);
    assert.doesNotMatch(html, /id="catalog-form"/);
    assert.doesNotMatch(html, /id="supplier-form"/);
    assert.doesNotMatch(html, /id="po-start"/);
    assert.doesNotMatch(html, /id="recv-form"/);
    assert.doesNotMatch(html, /id="eod-form"/);
    assert.doesNotMatch(html, /End of day/);

    const managerDesk = await send(url, manager, "/staff");
    const managerHtml = await managerDesk.text();
    assert.match(managerHtml, /id="import-file"/);
    assert.match(managerHtml, /id="catalog-form"/);
    assert.match(managerHtml, /id="supplier-form"/);
    assert.match(managerHtml, /id="eod-form"/);

    const blank = await send(url, cashier, "/api/search?q=%20");
    assert.deepEqual(await blank.json(), []);

    const title = await send(url, cashier, "/api/search?q=moby");
    assert.equal(title.status, 200);
    const moby = await title.json();
    assert.equal(moby.length, 1);
    assert.equal(moby[0].title, "Moby-Dick");
    assert.equal(moby[0].stock_count, db.prepare("SELECT stock_count FROM books WHERE sku = 'IT-1007'").get().stock_count);

    const author = await send(url, cashier, "/api/search?q=AUSTEN");
    const austen = await author.json();
    assert.ok(austen.some((book) => book.title === "Pride and Prejudice"));
    assert.ok(austen.every((book) => /austen/i.test(book.author)));

    const sku = await send(url, manager, "/api/search?q=it-1050");
    const gone = await sku.json();
    assert.equal(gone.length, 1);
    assert.equal(gone[0].sku, "IT-1050");
    assert.equal(gone[0].stock_count, 0);

    const unknown = await send(url, cashier, "/api/search?q=ZZZ-NO-BOOK");
    assert.deepEqual(await unknown.json(), []);

    const literal = await send(url, cashier, "/api/search?q=" + encodeURIComponent("100%"));
    assert.equal(literal.status, 200);
    assert.deepEqual(await literal.json(), []);
  } finally {
    server.close();
    db.close();
  }
});

test("the sales screen adds a search hit and refuses a copy that is not on hand", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const cashier = await session(url, DEMO_STAFF[1]);
    const manager = await session(url, DEMO_STAFF[0]);

    const empty = await send(url, cashier, "/api/sales/open");
    assert.deepEqual(await empty.json(), {
      id: null,
      status: null,
      lines: [],
      subtotal_cents: 0,
      tax_cents: 0,
      total_cents: 0,
      tax_percent: 6,
      payment_method: null,
      tendered_cents: null,
      change_due_cents: null,
      payment_id: null,
      card_last4: null,
    });

    const found = await send(url, cashier, "/api/search?q=pride");
    const hit = (await found.json()).find((book) => book.sku === "IT-1001");
    assert.equal(hit.stock_count, 2);
    assert.equal(hit.price_cents, 1000);

    const added = await send(url, cashier, "/api/sales/open/items", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sku: hit.sku.toLowerCase() }),
    });
    assert.equal(added.status, 200);
    const sale = await added.json();
    assert.equal(sale.lines.length, 1);
    assert.equal(sale.lines[0].sku, "IT-1001");
    assert.equal(sale.lines[0].quantity, 1);
    assert.equal(sale.lines[0].line_total_cents, 1000);
    assert.equal(sale.subtotal_cents, 1000);
    assert.equal(sale.tax_cents, 60);
    assert.equal(sale.total_cents, 1060);

    const again = await send(url, cashier, "/api/sales/open/items", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sku: "IT-1001" }),
    });
    const two = await again.json();
    assert.equal(two.lines.length, 1);
    assert.equal(two.lines[0].quantity, 2);
    assert.equal(two.subtotal_cents, 2000);
    assert.equal(two.tax_cents, 120);
    assert.equal(two.total_cents, 2120);

    const over = await send(url, cashier, "/api/sales/open/items", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sku: "IT-1001" }),
    });
    assert.equal(over.status, 409);
    assert.deepEqual(await over.json(), { error: "Only 2 copies are on hand." });
    assert.equal(db.prepare("SELECT stock_count FROM books WHERE sku = 'IT-1001'").get().stock_count, 2);

    const out = await send(url, cashier, "/api/sales/open/items", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sku: "IT-1050" }),
    });
    assert.equal(out.status, 409);
    assert.deepEqual(await out.json(), { error: "This book is out of stock." });

    const missing = await send(url, cashier, "/api/sales/open/items", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sku: "IT-9999" }),
    });
    assert.equal(missing.status, 404);

    const other = await send(url, manager, "/api/sales/open");
    assert.equal((await other.json()).id, null);
  } finally {
    server.close();
    db.close();
  }
});
