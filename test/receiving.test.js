import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";
import { migrate, openDatabase } from "../src/db.js";
import { hashPassword } from "../src/passwords.js";

const clerk = { username: "clerk", password: "correct-horse" };

async function listeningServer() {
  const db = openDatabase(":memory:");
  migrate(db);
  db.prepare(
    "INSERT INTO staff (name, username, role, password_hash) VALUES (?, ?, 'manager', ?)",
  ).run("Floor Manager", clerk.username, hashPassword(clerk.password));
  const supplier = db
    .prepare("INSERT INTO suppliers (kind, name, contact_name, email) VALUES ('publisher', ?, ?, ?)")
    .run("Penguin Classics", "Ada Holt", "orders@penguin.example");
  const app = createApp(db);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}`;
  const signedIn = await fetch(`${url}/sign-in`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(clerk),
  });
  assert.equal(signedIn.status, 303);
  const cookie = signedIn.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
  return { db, server, url, cookie, supplierId: Number(supplier.lastInsertRowid) };
}

function send(url, cookie, path, options = {}) {
  const headers = new Headers(options.headers);
  if (cookie) headers.set("cookie", cookie);
  return fetch(`${url}${path}`, { ...options, headers });
}

function json(url, cookie, path, method, body) {
  return send(url, cookie, path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function stock(db, sku) {
  return db.prepare("SELECT stock_count FROM books WHERE sku = ?").get(sku).stock_count;
}

async function orderWithLines(url, cookie, supplierId) {
  const created = await json(url, cookie, "/api/purchase-orders", "POST", { supplier_id: supplierId });
  const { id } = await created.json();
  await json(url, cookie, `/api/purchase-orders/${id}/items`, "POST", { sku: "IT-1050", quantity: 2 });
  const added = await json(url, cookie, `/api/purchase-orders/${id}/items`, "POST", { sku: "IT-1002", quantity: 1 });
  const order = (await added.json()).order;
  const metamorphosis = order.lines.find((line) => line.sku === "IT-1050");
  const eyre = order.lines.find((line) => line.sku === "IT-1002");
  return { id, metamorphosis, eyre };
}

test("receiving stays closed until sign-in", async () => {
  const { db, server, url, cookie } = await listeningServer();
  try {
    const closed = await json(url, "", "/api/purchase-orders/1/receipt", "POST", { lines: [] });
    assert.equal(closed.status, 401);
    const page = await send(url, cookie, "/staff");
    const html = await page.text();
    assert.match(html, /id="recv-form"/);
    assert.match(html, /Confirm receipt/);
  } finally {
    server.close();
    db.close();
  }
});

test("confirm receipt adds stock, flags a shortage and an overage, and sets the status", async () => {
  const { db, server, url, cookie, supplierId } = await listeningServer();
  try {
    assert.equal(stock(db, "IT-1050"), 0);
    assert.equal(stock(db, "IT-1002"), 1);
    const { id, metamorphosis, eyre } = await orderWithLines(url, cookie, supplierId);
    assert.equal(metamorphosis.received_quantity, 0);

    const partial = await json(url, cookie, `/api/purchase-orders/${id}/receipt`, "POST", {
      lines: [
        { id: metamorphosis.id, received: 1 },
        { id: eyre.id, received: 1 },
      ],
    });
    assert.equal(partial.status, 200);
    const first = await partial.json();
    assert.equal(first.status, "Partially Received");
    assert.equal(first.message, "Receipt confirmed. Status is Partially Received.");
    assert.equal(first.shortages.length, 1);
    assert.equal(first.shortages[0].sku, "IT-1050");
    assert.equal(first.shortages[0].short, 1);
    assert.equal(first.overages.length, 0);
    assert.equal(stock(db, "IT-1050"), 1);
    assert.equal(stock(db, "IT-1002"), 2);

    const finished = await json(url, cookie, `/api/purchase-orders/${id}/receipt`, "POST", {
      lines: [
        { id: metamorphosis.id, received: 1 },
        { id: eyre.id, received: 2 },
      ],
    });
    assert.equal(finished.status, 200);
    const second = await finished.json();
    assert.equal(second.status, "Received");
    assert.equal(second.shortages.length, 0);
    assert.equal(second.overages.length, 1);
    assert.equal(second.overages[0].sku, "IT-1002");
    assert.equal(second.overages[0].extra, 2);
    assert.equal(second.overages[0].received, 3);
    assert.equal(stock(db, "IT-1050"), 2);
    assert.equal(stock(db, "IT-1002"), 4);
    const saved = db.prepare("SELECT status FROM purchase_orders WHERE id = ?").get(id);
    assert.equal(saved.status, "Received");
  } finally {
    server.close();
    db.close();
  }
});

test("a cancelled order, a blank receipt, and a bad line leave stock unchanged", async () => {
  const { db, server, url, cookie, supplierId } = await listeningServer();
  try {
    const { id, metamorphosis } = await orderWithLines(url, cookie, supplierId);
    const before = stock(db, "IT-1050");

    const blank = await json(url, cookie, `/api/purchase-orders/${id}/receipt`, "POST", {
      lines: [{ id: metamorphosis.id, received: 0 }],
    });
    assert.equal(blank.status, 400);

    const badQty = await json(url, cookie, `/api/purchase-orders/${id}/receipt`, "POST", {
      lines: [{ id: metamorphosis.id, received: -1 }],
    });
    assert.equal(badQty.status, 400);

    const missing = await json(url, cookie, `/api/purchase-orders/${id}/receipt`, "POST", {
      lines: [
        { id: metamorphosis.id, received: 1 },
        { id: 9999, received: 1 },
      ],
    });
    assert.equal(missing.status, 400);
    assert.equal(stock(db, "IT-1050"), before);

    await json(url, cookie, `/api/purchase-orders/${id}`, "PATCH", { status: "Cancelled" });
    const cancelled = await json(url, cookie, `/api/purchase-orders/${id}/receipt`, "POST", {
      lines: [{ id: metamorphosis.id, received: 1 }],
    });
    assert.equal(cancelled.status, 409);
    assert.equal(stock(db, "IT-1050"), before);
    assert.equal(
      db.prepare("SELECT received_quantity FROM purchase_order_items WHERE id = ?").get(metamorphosis.id)
        .received_quantity,
      0,
    );

    const empty = await json(url, cookie, "/api/purchase-orders", "POST", { supplier_id: supplierId });
    const emptyId = (await empty.json()).id;
    const noLines = await json(url, cookie, `/api/purchase-orders/${emptyId}/receipt`, "POST", { lines: [] });
    assert.equal(noLines.status, 400);

    const gone = await json(url, cookie, "/api/purchase-orders/9999/receipt", "POST", { lines: [] });
    assert.equal(gone.status, 404);
  } finally {
    server.close();
    db.close();
  }
});
