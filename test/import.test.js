import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { DEMO_STAFF, ensureDemoStaff } from "../src/auth.js";
import { createApp } from "../src/app.js";
import { migrate, openDatabase } from "../src/db.js";

const HEADER = "sku,title,author,edition,condition_grade,condition_notes,price,stock";
const SAMPLE_PATH = path.join(import.meta.dirname, "..", "data", "logbook-sample.csv");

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
  if (cookie) headers.set("cookie", cookie);
  return fetch(`${url}${path}`, { ...options, headers });
}

function upload(url, cookie, csv, contentType = "text/csv") {
  return send(url, cookie, "/api/import", {
    method: "POST",
    headers: { "content-type": contentType },
    body: csv,
  });
}

function booksCsv(rows) {
  return [HEADER, ...rows].join("\n");
}

function countBooks(db) {
  return db.prepare("SELECT COUNT(*) AS n FROM books").get().n;
}

test("a manager downloads the template and the logbook sample", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const manager = await session(url, DEMO_STAFF[0]);
    const cashier = await session(url, DEMO_STAFF[1]);

    const locked = await fetch(`${url}/api/import/template`);
    assert.equal(locked.status, 401);

    const refused = await send(url, cashier, "/api/import/template");
    assert.equal(refused.status, 403);
    assert.deepEqual(await refused.json(), { error: "Only a manager can import the logbook." });
    assert.equal((await send(url, cashier, "/api/import/sample")).status, 403);

    const template = await send(url, manager, "/api/import/template");
    assert.equal(template.status, 200);
    assert.match(template.headers.get("content-type"), /text\/csv/);
    assert.match(template.headers.get("content-disposition"), /ink-trap-books\.csv/);
    assert.equal(await template.text(), `${HEADER}\n`);

    const sample = await send(url, manager, "/api/import/sample");
    assert.match(sample.headers.get("content-disposition"), /logbook-sample\.csv/);
    const file = fs.readFileSync(SAMPLE_PATH, "utf8");
    assert.equal(await sample.text(), file);
    assert.match(file, /Persuasion/);
    assert.match(file, /^IT-3121,,/m);
  } finally {
    server.close();
    db.close();
  }
});

test("valid rows are saved, and a bad row is reported without creating a book", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const manager = await session(url, DEMO_STAFF[0]);
    const rows = [];
    for (let n = 0; n < 20; n += 1) {
      const sku = 4001 + n;
      rows.push(`IT-${sku},Title ${sku},Author ${sku},1st,Good,,4.50,1`);
    }
    rows.push("IT-4999,,Author,1st,Good,,4.50,1");
    const result = await upload(url, manager, booksCsv(rows));
    assert.equal(result.status, 200);
    const body = await result.json();
    assert.equal(body.imported, 20);
    assert.equal(body.skipped, 1);
    assert.equal(body.errors[0].row, 22);
    assert.equal(body.errors[0].error, "Title is required.");
    assert.match(body.report, /row,sku,error/);
    assert.match(body.report, /Title is required/);
    assert.equal(countBooks(db), 70);
    assert.equal(db.prepare("SELECT id FROM books WHERE sku = 'IT-4999'").get(), undefined);
    assert.equal(db.prepare("SELECT price_cents FROM books WHERE sku = 'IT-4001'").get().price_cents, 450);
  } finally {
    server.close();
    db.close();
  }
});

test("a duplicate SKU is skipped, including a repeat inside the file", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const manager = await session(url, DEMO_STAFF[0]);
    const existing = await upload(
      url,
      manager,
      booksCsv(["it-1001,Another copy,Jane Austen,Reprint,Good,,5.00,1"]),
    );
    assert.equal(existing.status, 200);
    const duplicate = await existing.json();
    assert.equal(duplicate.imported, 0);
    assert.equal(duplicate.errors[0].error, "This SKU already exists.");
    assert.equal(countBooks(db), 50);

    const repeated = await upload(
      url,
      manager,
      booksCsv([
        "IT-6001,First copy,Ann Author,1st,Good,,4.00,1",
        "it-6001,Second copy,Ann Author,1st,Good,,4.00,1",
      ]),
    );
    const body = await repeated.json();
    assert.equal(body.imported, 1);
    assert.equal(body.errors[0].error, "This SKU is repeated in the file.");
    assert.equal(db.prepare("SELECT title FROM books WHERE sku = 'IT-6001'").get().title, "First copy");

    const quoted = await upload(
      url,
      manager,
      booksCsv(['IT-7001,"Pride, and a comma",Ann Author,1st,Fair,"Note, with a comma",3.25,2']),
    );
    assert.equal((await quoted.json()).imported, 1);
    const saved = db.prepare("SELECT title, condition_notes, stock_count, price_cents FROM books WHERE sku = 'IT-7001'").get();
    assert.equal(saved.title, "Pride, and a comma");
    assert.equal(saved.condition_notes, "Note, with a comma");
    assert.equal(saved.stock_count, 2);
    assert.equal(saved.price_cents, 325);
  } finally {
    server.close();
    db.close();
  }
});

test("bad grades, prices, and stock are reported and a cashier cannot upload", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const manager = await session(url, DEMO_STAFF[0]);
    const cashier = await session(url, DEMO_STAFF[1]);
    const refused = await upload(url, cashier, booksCsv(["IT-8001,Title,Author,1st,Good,,4.00,1"]));
    assert.equal(refused.status, 403);
    assert.equal(countBooks(db), 50);

    const bad = await upload(
      url,
      manager,
      booksCsv([
        "IT-8001,Title,Author,1st,Mint,,4.00,1",
        "IT-8002,Title,Author,1st,Good,,free,1",
        "IT-8003,Title,Author,1st,Good,,4.00,-1",
      ]),
    );
    const body = await bad.json();
    assert.equal(body.imported, 0);
    assert.deepEqual(
      body.errors.map((item) => item.error),
      [
        "Please select a valid condition grade.",
        "Please enter a valid price.",
        "Stock must be a whole number, zero or more.",
      ],
    );
    assert.match(body.report, /"Stock must be a whole number, zero or more."/);

    const header = await upload(url, manager, "title,author\nHello,World\n");
    assert.equal(header.status, 400);
    assert.match((await header.json()).error, /missing/);

    const empty = await upload(url, manager, `${HEADER}\n`);
    assert.equal(empty.status, 400);
    assert.equal(countBooks(db), 50);
  } finally {
    server.close();
    db.close();
  }
});

test("the logbook sample imports 20 books and writes an error report for the two bad rows", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const manager = await session(url, DEMO_STAFF[0]);
    const sample = fs.readFileSync(SAMPLE_PATH);
    const boundary = "----inktrapboundary";
    const body = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="file"; filename="logbook-sample.csv"',
      "Content-Type: text/csv",
      "",
      sample.toString("utf8").replace(/\n$/, ""),
      `--${boundary}--`,
      "",
    ].join("\r\n");
    const uploaded = await send(url, manager, "/api/import", {
      method: "POST",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      body,
    });
    assert.equal(uploaded.status, 200);
    const report = await uploaded.json();
    assert.equal(report.imported, 20);
    assert.equal(report.skipped, 2);
    assert.deepEqual(
      report.errors.map((item) => [item.row, item.sku, item.error]),
      [
        [22, "IT-3121", "Title is required."],
        [23, "IT-1001", "This SKU already exists."],
      ],
    );
    assert.equal(countBooks(db), 70);
    const persuasion = db.prepare("SELECT price_cents, stock_count FROM books WHERE sku = 'IT-3101'").get();
    assert.equal(persuasion.price_cents, 900);
    assert.equal(persuasion.stock_count, 1);
    const twist = db.prepare("SELECT condition_notes FROM books WHERE sku = 'IT-3104'").get();
    assert.equal(twist.condition_notes, "Name on the flyleaf, light pencil.");
    assert.equal(db.prepare("SELECT id FROM books WHERE sku = 'IT-3121'").get(), undefined);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM books WHERE sku = 'IT-1001'").get().n, 1);

    const again = await upload(url, manager, fs.readFileSync(SAMPLE_PATH, "utf8"));
    const second = await again.json();
    assert.equal(second.imported, 0);
    assert.equal(second.skipped, 22);
    assert.equal(countBooks(db), 70);
  } finally {
    server.close();
    db.close();
  }
});
