import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";
import { migrate, openDatabase } from "../src/db.js";
import { hashPassword } from "../src/passwords.js";

const clerk = { username: "clerk", password: "correct-horse" };

const penguin = {
  kind: "publisher",
  name: "Penguin Classics",
  contact_name: "Ada Holt",
  email: "orders@penguin.example",
  phone: "212-555-0148",
  address: "1745 Broadway, New York",
  notes: "Paperback reorders",
};

async function listeningServer() {
  const db = openDatabase(":memory:");
  migrate(db);
  db.prepare(
    "INSERT INTO staff (name, username, role, password_hash) VALUES (?, ?, 'manager', ?)",
  ).run("Floor Manager", clerk.username, hashPassword(clerk.password));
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
  return { db, server, url, cookie };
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

test("the supplier directory is closed until sign-in", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const closed = await send(url, "", "/api/suppliers");
    assert.equal(closed.status, 401);
    assert.deepEqual(await closed.json(), { error: "Please sign in." });
  } finally {
    server.close();
    db.close();
  }
});

test("staff can add, search, and update a publisher, a manufacturer, and a supplier", async () => {
  const { db, server, url, cookie } = await listeningServer();
  try {
    const created = await json(url, cookie, "/api/suppliers", "POST", penguin);
    assert.equal(created.status, 201);
    const saved = await created.json();
    assert.equal(saved.message, "Supplier added.");

    const maker = await json(url, cookie, "/api/suppliers", "POST", {
      kind: "manufacturer",
      name: "North River Bindery",
      contact_name: "Jules Kemp",
      email: "desk@northriver.example",
      phone: "617-555-0190",
    });
    assert.equal(maker.status, 201);

    const wholesaler = await json(url, cookie, "/api/suppliers", "POST", {
      kind: "supplier",
      name: "Harbor Remainder",
      contact_name: "Mina Cole",
      email: "mina@harbor.example",
      phone: "415-555-0133",
    });
    assert.equal(wholesaler.status, 201);
    const wholesalerId = (await wholesaler.json()).id;

    const blank = await json(url, cookie, "/api/suppliers", "POST", { kind: "publisher", name: "  " });
    assert.equal(blank.status, 400);
    const badKind = await json(url, cookie, "/api/suppliers", "POST", { kind: "vendor", name: "Loose Books" });
    assert.equal(badKind.status, 400);
    const badEmail = await json(url, cookie, "/api/suppliers", "POST", {
      kind: "publisher",
      name: "Bad Mail",
      email: "not-an-email",
    });
    assert.equal(badEmail.status, 400);

    const byName = await send(url, cookie, "/api/suppliers?q=peng");
    assert.equal(byName.status, 200);
    const nameHits = await byName.json();
    assert.equal(nameHits.length, 1);
    assert.equal(nameHits[0].name, "Penguin Classics");
    assert.equal(nameHits[0].kind, "publisher");
    assert.equal(nameHits[0].email, "orders@penguin.example");

    const byEmail = await send(url, cookie, "/api/suppliers?q=mina@harbor");
    const emailHits = await byEmail.json();
    assert.equal(emailHits.length, 1);
    assert.equal(emailHits[0].id, wholesalerId);

    const byKind = await send(url, cookie, "/api/suppliers?q=manufacturer");
    const kindHits = await byKind.json();
    assert.equal(kindHits.length, 1);
    assert.equal(kindHits[0].name, "North River Bindery");

    const none = await send(url, cookie, "/api/suppliers?q=nobody");
    assert.deepEqual(await none.json(), []);

    const updated = await json(url, cookie, `/api/suppliers/${saved.id}`, "PUT", {
      ...penguin,
      contact_name: "Ada Holt-Reed",
      phone: "212-555-0100",
    });
    assert.equal(updated.status, 200);
    const row = await (await send(url, cookie, `/api/suppliers/${saved.id}`)).json();
    assert.equal(row.contact_name, "Ada Holt-Reed");
    assert.equal(row.phone, "212-555-0100");
    assert.equal(row.notes, "Paperback reorders");

    const missing = await json(url, cookie, "/api/suppliers/9999", "PUT", penguin);
    assert.equal(missing.status, 404);
  } finally {
    server.close();
    db.close();
  }
});

test("a supplier with a purchase order cannot be deleted", async () => {
  const { db, server, url, cookie } = await listeningServer();
  try {
    const created = await json(url, cookie, "/api/suppliers", "POST", penguin);
    const { id } = await created.json();
    const free = await json(url, cookie, "/api/suppliers", "POST", {
      kind: "supplier",
      name: "Quiet Shelf Co",
      contact_name: "No Orders",
    });
    const freeId = (await free.json()).id;

    db.prepare("INSERT INTO purchase_orders (supplier_id) VALUES (?)").run(id);

    const blocked = await send(url, cookie, `/api/suppliers/${id}`, { method: "DELETE" });
    assert.equal(blocked.status, 409);
    assert.deepEqual(await blocked.json(), {
      error: "This supplier cannot be deleted because it has a purchase order.",
    });
    const stillThere = db.prepare("SELECT name FROM suppliers WHERE id = ?").get(id);
    assert.equal(stillThere.name, "Penguin Classics");

    const removed = await send(url, cookie, `/api/suppliers/${freeId}`, { method: "DELETE" });
    assert.equal(removed.status, 200);
    assert.equal(db.prepare("SELECT id FROM suppliers WHERE id = ?").get(freeId), undefined);

    const gone = await send(url, cookie, `/api/suppliers/${freeId}`, { method: "DELETE" });
    assert.equal(gone.status, 404);

    const staffPage = await send(url, cookie, "/staff");
    const html = await staffPage.text();
    assert.match(html, /id="supplier-form"/);
    assert.match(html, /Publisher/);
    assert.match(html, /Manufacturer/);
  } finally {
    server.close();
    db.close();
  }
});
