import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";
import { migrate, openDatabase } from "../src/db.js";
import { hashPassword } from "../src/passwords.js";

const book = {
  title: "The Left Hand of Darkness",
  author: "Ursula K. Le Guin",
  sku: "IT-2006",
  edition: "First",
  condition_grade: "Very Good",
  condition_notes: "Light shelf wear",
  price: "12.50",
};

const clerk = { username: "clerk", password: "correct-horse" };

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
  headers.set("cookie", cookie);
  return fetch(`${url}${path}`, { ...options, headers });
}

test("catalog lists, creates, edits, and deletes a book", async () => {
  const { db, server, url, cookie } = await listeningServer();
  try {
    const listed = await send(url, cookie, "/api/books");
    assert.equal(listed.status, 200);
    const books = await listed.json();
    assert.equal(books.length, 50);
    assert.equal(books[0].title <= books[1].title, true);

    const created = await send(url, cookie, "/api/books", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(book),
    });
    assert.equal(created.status, 201);
    const saved = await created.json();
    assert.equal(saved.message, "Book added successfully.");
    assert.equal(Number.isInteger(saved.id), true);

    const one = await send(url, cookie, `/api/books/${saved.id}`);
    assert.equal(one.status, 200);
    const row = await one.json();
    assert.equal(row.title, book.title);
    assert.equal(row.author, book.author);
    assert.equal(row.sku, book.sku);
    assert.equal(row.edition, book.edition);
    assert.equal(row.condition_grade, "Very Good");
    assert.equal(row.condition_notes, "Light shelf wear");
    assert.equal(row.price_cents, 1250);

    const duplicate = await send(url, cookie, "/api/books", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...book, title: "Another copy", sku: "it-2006" }),
    });
    assert.equal(duplicate.status, 409);
    assert.deepEqual(await duplicate.json(), { error: "This SKU already exists." });

    const sample = db.prepare("SELECT id, sku FROM books WHERE sku = 'IT-1001'").get();
    const taken = await send(url, cookie, `/api/books/${saved.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...book, sku: sample.sku.toLowerCase(), price: "8" }),
    });
    assert.equal(taken.status, 409);
    assert.deepEqual(await taken.json(), {
      error: "This SKU already belongs to another book.",
    });

    const updated = await send(url, cookie, `/api/books/${saved.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...book,
        title: "The Left Hand of Darkness",
        condition_notes: "Price reduced",
        price: "8.00",
      }),
    });
    assert.equal(updated.status, 200);
    const after = db.prepare("SELECT title, price_cents, condition_notes, stock_count FROM books WHERE id = ?").get(saved.id);
    assert.equal(after.price_cents, 800);
    assert.equal(after.condition_notes, "Price reduced");
    assert.equal(after.stock_count, 0);

    const stocked = await send(url, cookie, `/api/books/${saved.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...book, add_stock: "2" }),
    });
    assert.equal(stocked.status, 200);
    assert.equal(db.prepare("SELECT stock_count FROM books WHERE id = ?").get(saved.id).stock_count, 2);

    const again = await send(url, cookie, `/api/books/${saved.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...book, add_stock: 3 }),
    });
    assert.equal(again.status, 200);
    assert.equal(db.prepare("SELECT stock_count FROM books WHERE id = ?").get(saved.id).stock_count, 5);

    const badStock = await send(url, cookie, `/api/books/${saved.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...book, add_stock: "-1" }),
    });
    assert.equal(badStock.status, 400);
    assert.deepEqual(await badStock.json(), { error: "Please enter a whole number of copies to add." });
    assert.equal(db.prepare("SELECT stock_count FROM books WHERE id = ?").get(saved.id).stock_count, 5);

    const removed = await send(url, cookie, `/api/books/${saved.id}`, { method: "DELETE" });
    assert.equal(removed.status, 200);
    assert.deepEqual(await removed.json(), { message: "Book deleted successfully." });
    const missing = await send(url, cookie, `/api/books/${saved.id}`);
    assert.equal(missing.status, 404);
  } finally {
    server.close();
    db.close();
  }
});

test("catalog rejects an incomplete book and blocks delete when a sale references it", async () => {
  const { db, server, url, cookie } = await listeningServer();
  try {
    const invalid = await send(url, cookie, "/api/books", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...book, title: "  ", condition_grade: "Mint", price: "12.5.0" }),
    });
    assert.equal(invalid.status, 400);
    assert.deepEqual(await invalid.json(), { error: "Please complete all required fields." });

    const badGrade = await send(url, cookie, "/api/books", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...book, sku: "IT-2007", condition_grade: "Mint" }),
    });
    assert.equal(badGrade.status, 400);
    assert.deepEqual(await badGrade.json(), { error: "Please select a valid condition grade." });

    const badPrice = await send(url, cookie, "/api/books", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...book, sku: "IT-2008", price: "free" }),
    });
    assert.equal(badPrice.status, 400);
    assert.deepEqual(await badPrice.json(), { error: "Please enter a valid price." });

    const sold = db.prepare("SELECT id FROM books WHERE sku = 'IT-1044'").get();
    const staff = db.prepare("INSERT INTO staff (name, username, role) VALUES ('Front Counter', 'cashier', 'cashier')").run();
    const sale = db
      .prepare(
        `INSERT INTO sales (
          staff_id, status, payment_method, subtotal_cents, tax_cents, total_cents, completed_at
        ) VALUES (?, 'completed', 'card', 650, 50, 700, '2026-11-25 12:00:00')`,
      )
      .run(Number(staff.lastInsertRowid));
    db.prepare(
      `INSERT INTO sale_items (sale_id, book_id, quantity, unit_price_cents, line_total_cents)
       VALUES (?, ?, 1, 650, 650)`,
    ).run(Number(sale.lastInsertRowid), sold.id);

    const blocked = await send(url, cookie, `/api/books/${sold.id}`, { method: "DELETE" });
    assert.equal(blocked.status, 409);
    assert.deepEqual(await blocked.json(), {
      error: "This book cannot be deleted because it is on a sale, a purchase order, or a hold.",
    });

    const absent = await send(url, cookie, "/api/books/999999");
    assert.equal(absent.status, 404);
    const absentDelete = await send(url, cookie, "/api/books/999999", { method: "DELETE" });
    assert.equal(absentDelete.status, 404);
  } finally {
    server.close();
    db.close();
  }
});
