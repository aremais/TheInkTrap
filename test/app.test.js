import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "../src/app.js";
import { migrate, openDatabase } from "../src/db.js";

function listeningServer(db) {
  const app = createApp(db);
  const server = app.listen(0, "127.0.0.1");
  return once(server, "listening").then(() => server);
}

test("migrations apply once and record the scaffold", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "inktrap-"));
  const db = openDatabase(path.join(dir, "bookstore.sqlite"));
  try {
    migrate(db);
    migrate(db);
    const applied = db.prepare("SELECT id FROM schema_migrations ORDER BY id").all();
    assert.deepEqual(
      applied.map((row) => row.id),
      [
        "001_app.sql",
        "002_schema.sql",
        "003_sample_books.sql",
        "004_sessions.sql",
        "005_prices.sql",
        "006_card_receipt.sql",
        "007_suppliers.sql",
        "008_purchase_order_lines.sql",
        "009_receiving.sql",
        "010_receipts.sql",
        "011_holds.sql",
        "012_shop_orders.sql",
        "013_hold_pickup_dates.sql",
      ],
    );
    const meta = db.prepare("SELECT value FROM app_meta WHERE key = 'app'").get();
    assert.equal(meta.value, "the-ink-trap");
  } finally {
    db.close();
  }
});

test("hold pickup date migration keeps holds that already have emails", () => {
  const dir = path.join(import.meta.dirname, "..", "migrations");
  const db = openDatabase(":memory:");
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);
    for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) {
      if (file >= "013_") break;
      db.exec(fs.readFileSync(path.join(dir, file), "utf8"));
      db.prepare("INSERT INTO schema_migrations (id) VALUES (?)").run(file);
    }

    const bookId = db.prepare("SELECT id FROM books WHERE sku = 'IT-1001'").get().id;
    const holdId = Number(
      db
        .prepare(
          "INSERT INTO holds (book_id, customer_name, email, pickup) VALUES (?, 'Ada Reader', 'ada@example.com', 'Tomorrow')",
        )
        .run(bookId).lastInsertRowid,
    );
    db.prepare(
      `INSERT INTO hold_emails (
        hold_id, kind, to_email, subject, body, status, provider, provider_id
      ) VALUES (?, 'Order Confirmed', 'ada@example.com', 'Order confirmed', 'Held.', 'sent', 'sandbox', 'msg_sandbox_test')`,
    ).run(holdId);

    migrate(db);

    const hold = db.prepare("SELECT pickup FROM holds WHERE id = ?").get(holdId);
    assert.match(hold.pickup, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(
      db.prepare("SELECT count(*) AS n FROM hold_emails WHERE hold_id = ?").get(holdId).n,
      1,
    );
    assert.equal(
      db.prepare("SELECT id FROM schema_migrations WHERE id = '013_hold_pickup_dates.sql'").get()?.id,
      "013_hold_pickup_dates.sql",
    );
  } finally {
    db.close();
  }
});

test("home page and health check report a connected database", async () => {
  const db = openDatabase(":memory:");
  migrate(db);
  const server = await listeningServer(db);
  const { port } = server.address();
  try {
    const home = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(home.status, 200);
    const html = await home.text();
    assert.match(html, /The Ink Trap/);
    assert.match(html, /Pride and Prejudice/);

    const staff = await fetch(`http://127.0.0.1:${port}/staff`);
    assert.equal(staff.status, 200);
    const staffHtml = await staff.text();
    assert.match(staffHtml, /Database connected/);
    assert.match(staffHtml, /Sign in/);
    assert.doesNotMatch(staffHtml, /id="sale-sku"/);
    assert.doesNotMatch(staffHtml, /id="catalog-form"/);
    assert.doesNotMatch(staffHtml, /id="search-q"/);
    assert.doesNotMatch(staffHtml, /id="pickup-list"/);
    assert.match(staffHtml, /Staff sign-in only/);

    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), {
      ok: true,
      database: "connected",
      app: "the-ink-trap",
    });
  } finally {
    server.close();
    db.close();
  }
});

test("health check fails when the database has not been migrated", async () => {
  const db = openDatabase(":memory:");
  const server = await listeningServer(db);
  const { port } = server.address();
  try {
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(health.status, 503);
    const body = await health.json();
    assert.equal(body.ok, false);
    assert.equal(body.database, "unavailable");
  } finally {
    server.close();
    db.close();
  }
});
