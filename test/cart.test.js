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

function cookieHeader(response) {
  return response.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
}

async function postCart(url, fields, cookie = "") {
  const headers = { "content-type": "application/x-www-form-urlencoded" };
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${url}/cart`, {
    method: "POST",
    redirect: "manual",
    headers,
    body: new URLSearchParams(fields),
  });
  return { response, cookie: cookieHeader(response) || cookie };
}

test("the cart keeps copies, changes a quantity, and removes a line", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const pride = await postCart(url, { sku: "IT-1001", quantity: "1" });
    assert.equal(pride.response.status, 303);
    const both = await postCart(url, { sku: "IT-1009", quantity: "1" }, pride.cookie);
    const page = await (await fetch(`${url}/cart`, { headers: { cookie: both.cookie } })).text();
    assert.match(page, /Pride and Prejudice/);
    assert.match(page, /Frankenstein/);
    assert.match(page, /\$20\.00/);

    const updated = await postCart(url, { intent: "set", sku: "IT-1001", quantity: "2" }, both.cookie);
    assert.equal(updated.response.status, 303);
    const doubled = await (await fetch(`${url}/cart`, { headers: { cookie: updated.cookie } })).text();
    assert.match(doubled, /\$30\.00/);

    const removed = await postCart(url, { intent: "remove", sku: "IT-1009" }, updated.cookie);
    const left = await (await fetch(`${url}/cart`, { headers: { cookie: removed.cookie } })).text();
    assert.match(left, /Pride and Prejudice/);
    assert.equal(left.includes("Frankenstein"), false);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sales").get().count, 0);
  } finally {
    server.close();
    db.close();
  }
});

test("the cart refuses more copies than the shelf has", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const tooMany = await postCart(url, { sku: "IT-1001", quantity: "3" });
    assert.equal(tooMany.response.status, 409);
    assert.match(await tooMany.response.text(), /Only 2 copies of Pride and Prejudice are on the shelf/);
    assert.equal(db.prepare("SELECT stock_count FROM books WHERE sku = 'IT-1001'").get().stock_count, 2);

    const added = await postCart(url, { sku: "IT-1001", quantity: "2" });
    const over = await postCart(url, { intent: "set", sku: "IT-1001", quantity: "9" }, added.cookie);
    assert.equal(over.response.status, 303);
    const location = new URL(over.response.headers.get("location"), url);
    const cart = await (await fetch(location, { headers: { cookie: added.cookie } })).text();
    assert.match(cart, /Only 2 copies of Pride and Prejudice are on the shelf/);
  } finally {
    server.close();
    db.close();
  }
});
