import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";
import { migrate, openDatabase } from "../src/db.js";
import { LOW_STOCK_AT } from "../src/purchaseOrders.js";
import { hashPassword } from "../src/passwords.js";

const clerk = { username: "clerk", password: "correct-horse" };

async function listeningServer() {
  const db = openDatabase(":memory:");
  migrate(db);
  db.prepare(
    "INSERT INTO staff (name, username, role, password_hash) VALUES (?, ?, 'manager', ?)",
  ).run("Floor Manager", clerk.username, hashPassword(clerk.password));
  const supplier = db
    .prepare(
      "INSERT INTO suppliers (kind, name, contact_name, email) VALUES ('publisher', ?, ?, ?)",
    )
    .run("Penguin Classics", "Ada Holt", "orders@penguin.example");
  const quiet = db
    .prepare("INSERT INTO suppliers (kind, name, contact_name) VALUES ('supplier', ?, ?)")
    .run("Quiet Shelf Co", "No Mail");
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
  return {
    db,
    server,
    url,
    cookie,
    supplierId: Number(supplier.lastInsertRowid),
    quietId: Number(quiet.lastInsertRowid),
  };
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

test("purchase orders stay closed until sign-in", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const closed = await send(url, "", "/api/purchase-orders");
    assert.equal(closed.status, 401);
    const print = await send(url, "", "/staff/purchase-orders/1", { redirect: "manual" });
    assert.equal(print.status, 303);
    assert.equal(print.headers.get("location"), "/staff");
  } finally {
    server.close();
    db.close();
  }
});

test("a draft takes a supplier, lines, and low-stock titles", async () => {
  const { db, server, url, cookie, supplierId } = await listeningServer();
  try {
    assert.equal(LOW_STOCK_AT, 1);
    const suggestions = await send(url, cookie, "/api/purchase-orders/suggestions");
    const low = await suggestions.json();
    const skus = low.map((book) => book.sku);
    assert.equal(skus.includes("IT-1050"), true);
    assert.equal(skus.includes("IT-1002"), true);
    assert.equal(skus.includes("IT-1009"), false);
    assert.equal(low.every((book) => book.stock_count <= 1), true);

    const missing = await json(url, cookie, "/api/purchase-orders", "POST", { supplier_id: 9999 });
    assert.equal(missing.status, 400);

    const created = await json(url, cookie, "/api/purchase-orders", "POST", { supplier_id: supplierId });
    assert.equal(created.status, 201);
    const { id } = await created.json();

    const added = await json(url, cookie, `/api/purchase-orders/${id}/items`, "POST", {
      sku: "IT-1050",
      quantity: 2,
    });
    assert.equal(added.status, 201);
    const again = await json(url, cookie, `/api/purchase-orders/${id}/items`, "POST", { sku: "it-1050", quantity: 1 });
    assert.equal(again.status, 200);
    const order = (await again.json()).order;
    assert.equal(order.lines.length, 1);
    assert.equal(order.lines[0].sku, "IT-1050");
    assert.equal(order.lines[0].title, "The Metamorphosis");
    assert.equal(order.lines[0].quantity, 3);
    assert.equal(order.supplier_name, "Penguin Classics");

    const unknown = await json(url, cookie, `/api/purchase-orders/${id}/items`, "POST", { sku: "NO-SUCH" });
    assert.equal(unknown.status, 404);
    const badQty = await json(url, cookie, `/api/purchase-orders/${id}/items`, "POST", {
      sku: "IT-1002",
      quantity: 0,
    });
    assert.equal(badQty.status, 400);

    const staffPage = await send(url, cookie, "/staff");
    const html = await staffPage.text();
    assert.match(html, /id="po-start"/);
    assert.match(html, /Low stock/);
  } finally {
    server.close();
    db.close();
  }
});

test("status, print, and email follow the order, and lines lock after draft", async () => {
  const { db, server, url, cookie, supplierId, quietId } = await listeningServer();
  try {
    const { id } = await (
      await json(url, cookie, "/api/purchase-orders", "POST", { supplier_id: supplierId })
    ).json();
    await json(url, cookie, `/api/purchase-orders/${id}/items`, "POST", { sku: "IT-1050", quantity: 1 });

    const badStatus = await json(url, cookie, `/api/purchase-orders/${id}`, "PATCH", { status: "Shipped" });
    assert.equal(badStatus.status, 400);

    for (const status of ["Sent", "Partially Received", "Received", "Cancelled", "Draft", "Sent"]) {
      const updated = await json(url, cookie, `/api/purchase-orders/${id}`, "PATCH", { status });
      assert.equal(updated.status, 200);
      assert.equal((await updated.json()).status, status);
    }

    const locked = await json(url, cookie, `/api/purchase-orders/${id}/items`, "POST", { sku: "IT-1002" });
    assert.equal(locked.status, 409);
    const remove = await send(url, cookie, `/api/purchase-orders/${id}/items/1`, { method: "DELETE" });
    assert.equal(remove.status, 409);
    assert.equal(db.prepare("SELECT quantity FROM purchase_order_items WHERE purchase_order_id = ?").get(id).quantity, 1);

    const printed = await send(url, cookie, `/staff/purchase-orders/${id}`);
    assert.equal(printed.status, 200);
    const page = await printed.text();
    assert.match(page, /The Ink Trap/);
    assert.match(page, /Penguin Classics/);
    assert.match(page, /The Metamorphosis/);
    assert.match(page, /Status: Sent/);
    assert.match(page, /Print/);

    const emailed = await json(url, cookie, `/api/purchase-orders/${id}/email`, "POST", {});
    assert.equal(emailed.status, 201);
    const mail = await emailed.json();
    assert.equal(mail.to_email, "orders@penguin.example");
    assert.match(mail.subject, /purchase order/);
    const stored = db.prepare("SELECT body FROM purchase_order_emails WHERE purchase_order_id = ?").get(id);
    assert.match(stored.body, /The Metamorphosis/);
    assert.match(stored.body, /Status: Sent/);

    const quietOrder = await json(url, cookie, "/api/purchase-orders", "POST", { supplier_id: quietId });
    const quietIdOrder = (await quietOrder.json()).id;
    const noMail = await json(url, cookie, `/api/purchase-orders/${quietIdOrder}/email`, "POST", {});
    assert.equal(noMail.status, 400);

    const book = db.prepare("SELECT id FROM books WHERE sku = 'IT-1050'").get();
    const blockedBook = await send(url, cookie, `/api/books/${book.id}`, { method: "DELETE" });
    assert.equal(blockedBook.status, 409);
  } finally {
    server.close();
    db.close();
  }
});
