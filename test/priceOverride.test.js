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

function json(url, cookie, path, method, body) {
  return send(url, cookie, path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("a cashier needs a manager password to override a sale line price", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const cashier = await session(url, DEMO_STAFF[1]);
    const desk = await (await send(url, cashier, "/staff")).text();
    assert.match(desk, /Change price needs a manager password/);
    assert.match(desk, /id="price-dialog"/);
    assert.match(desk, /id="price-new"/);
    assert.match(desk, /id="price-username"/);
    assert.match(desk, /id="price-password"/);
    assert.match(desk, /data-price-edit/);

    const added = await json(url, cashier, "/api/sales/open/items", "POST", { sku: "IT-1001" });
    assert.equal(added.status, 200);
    const sale = await added.json();
    const lineId = sale.lines[0].id;
    assert.equal(sale.lines[0].unit_price_cents, 1000);

    const missingAuth = await json(url, cashier, `/api/sales/open/items/${lineId}`, "PATCH", {
      price: "7.50",
    });
    assert.equal(missingAuth.status, 403);
    assert.deepEqual(await missingAuth.json(), {
      error: "Enter the manager username and password.",
    });

    const wrong = await json(url, cashier, `/api/sales/open/items/${lineId}`, "PATCH", {
      price: "7.50",
      username: "manager",
      password: "not-the-password",
    });
    assert.equal(wrong.status, 403);
    assert.deepEqual(await wrong.json(), {
      error: "That manager username or password is not correct.",
    });

    const cashierCreds = await json(url, cashier, `/api/sales/open/items/${lineId}`, "PATCH", {
      price: "7.50",
      username: "cashier",
      password: "inktrap-cashier",
    });
    assert.equal(cashierCreds.status, 403);

    const beforeCookie = cashier;
    const changed = await json(url, cashier, `/api/sales/open/items/${lineId}`, "PATCH", {
      price: "7.50",
      username: "manager",
      password: "inktrap-manager",
    });
    assert.equal(changed.status, 200);
    const updated = await changed.json();
    assert.equal(updated.message, "Price updated.");
    assert.equal(updated.lines[0].unit_price_cents, 750);
    assert.equal(updated.lines[0].line_total_cents, 750);
    assert.equal(updated.subtotal_cents, 750);
    assert.equal(updated.tax_cents, 45);
    assert.equal(updated.total_cents, 795);

    const stillCashier = await send(url, beforeCookie, "/api/sales/open");
    assert.equal(stillCashier.status, 200);
    assert.equal((await stillCashier.json()).lines[0].unit_price_cents, 750);

    const catalog = db.prepare("SELECT price_cents FROM books WHERE sku = 'IT-1001'").get();
    assert.equal(catalog.price_cents, 1000);
  } finally {
    server.close();
    db.close();
  }
});

test("a signed-in manager can override price without re-entering a password", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const manager = await session(url, DEMO_STAFF[0]);
    const desk = await (await send(url, manager, "/staff")).text();
    assert.match(desk, /const isManager = staffRole === "manager"/);

    await json(url, manager, "/api/sales/open/items", "POST", { sku: "IT-1009" });
    const open = await (await send(url, manager, "/api/sales/open")).json();
    const lineId = open.lines[0].id;

    const changed = await json(url, manager, `/api/sales/open/items/${lineId}`, "PATCH", {
      price: "5.00",
    });
    assert.equal(changed.status, 200);
    const sale = await changed.json();
    assert.equal(sale.lines[0].unit_price_cents, 500);
    assert.equal(sale.total_cents, 530);

    const badPrice = await json(url, manager, `/api/sales/open/items/${lineId}`, "PATCH", {
      price: "free",
    });
    assert.equal(badPrice.status, 400);
    assert.deepEqual(await badPrice.json(), { error: "Enter a valid price." });

    const missing = await json(url, manager, "/api/sales/open/items/999999", "PATCH", {
      price: "5.00",
    });
    assert.equal(missing.status, 404);
  } finally {
    server.close();
    db.close();
  }
});
