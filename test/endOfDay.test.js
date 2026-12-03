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

function addSale(db, staffId, fields) {
  return Number(
    db
      .prepare(
        `INSERT INTO sales (
          staff_id, status, payment_method, subtotal_cents, tax_cents, total_cents,
          tendered_cents, change_due_cents, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        staffId,
        fields.status,
        fields.payment_method ?? null,
        fields.subtotal_cents,
        fields.tax_cents,
        fields.total_cents,
        fields.tendered_cents ?? null,
        fields.change_due_cents ?? null,
        fields.completed_at ?? null,
      ).lastInsertRowid,
  );
}

test("end of day stays closed until a manager signs in", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const closed = await send(url, "", "/api/end-of-day");
    assert.equal(closed.status, 401);

    const cashier = await session(url, DEMO_STAFF[1]);
    const refused = await send(url, cashier, "/api/end-of-day");
    assert.equal(refused.status, 403);
    assert.equal((await refused.json()).error, "Only a manager can close the day.");
    const exportRefused = await send(url, cashier, "/api/end-of-day/export");
    assert.equal(exportRefused.status, 403);

    const cashierPage = await (await send(url, cashier, "/staff")).text();
    assert.match(cashierPage, /End of day/);
    assert.match(cashierPage, /Manager only/);
    assert.equal(cashierPage.includes('id="eod-form"'), false);

    const manager = await session(url, DEMO_STAFF[0]);
    const managerPage = await (await send(url, manager, "/staff")).text();
    assert.match(managerPage, /id="eod-form"/);
    assert.match(managerPage, /Download CSV/);
  } finally {
    server.close();
    db.close();
  }
});

test("a chosen date reports the sales, the revenue, and the cash versus card split", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const manager = await session(url, DEMO_STAFF[0]);
    const staffId = db.prepare("SELECT id FROM staff WHERE username = 'manager'").get().id;
    const cash = addSale(db, staffId, {
      status: "completed",
      payment_method: "cash",
      subtotal_cents: 1000,
      tax_cents: 60,
      total_cents: 1060,
      tendered_cents: 2000,
      change_due_cents: 940,
      completed_at: "2026-11-01 18:00:00",
    });
    const card = addSale(db, staffId, {
      status: "completed",
      payment_method: "card",
      subtotal_cents: 2000,
      tax_cents: 120,
      total_cents: 2120,
      completed_at: "2026-11-01 18:30:00",
    });
    addSale(db, staffId, {
      status: "completed",
      payment_method: "cash",
      subtotal_cents: 500,
      tax_cents: 0,
      total_cents: 500,
      tendered_cents: 500,
      change_due_cents: 0,
      completed_at: "2026-11-02 18:00:00",
    });
    addSale(db, staffId, {
      status: "voided",
      payment_method: "cash",
      subtotal_cents: 9999,
      tax_cents: 0,
      total_cents: 9999,
      completed_at: "2026-11-01 18:00:00",
    });
    addSale(db, staffId, {
      status: "open",
      subtotal_cents: 0,
      tax_cents: 0,
      total_cents: 0,
      completed_at: "2026-11-01 18:00:00",
    });

    const day = await send(url, manager, "/api/end-of-day?date=2026-11-01");
    assert.equal(day.status, 200);
    assert.deepEqual(await day.json(), {
      date: "2026-11-01",
      sale_count: 2,
      revenue_cents: 3180,
      cash_count: 1,
      cash_cents: 1060,
      card_count: 1,
      card_cents: 2120,
    });

    const later = await (await send(url, manager, "/api/end-of-day?date=2026-11-02")).json();
    assert.equal(later.sale_count, 1);
    assert.equal(later.revenue_cents, 500);
    assert.equal(later.cash_count, 1);
    assert.equal(later.card_count, 0);

    const empty = await (await send(url, manager, "/api/end-of-day?date=2026-11-03")).json();
    assert.equal(empty.sale_count, 0);
    assert.equal(empty.revenue_cents, 0);

    const bad = await send(url, manager, "/api/end-of-day?date=2026-02-31");
    assert.equal(bad.status, 400);

    const csv = await send(url, manager, "/api/end-of-day/export?date=2026-11-01");
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get("content-type"), /text\/csv/);
    assert.match(csv.headers.get("content-disposition"), /end-of-day-2026-11-01\.csv/);
    const body = await csv.text();
    assert.match(body, /date,sales,revenue,cash_sales,cash_revenue,card_sales,card_revenue/);
    assert.match(body, /2026-11-01,2,31\.80,1,10\.60,1,21\.20/);
    assert.match(body, new RegExp(`^${cash},2026-11-01 18:00:00,cash,10\\.00,0\\.60,10\\.60$`, "m"));
    assert.match(body, new RegExp(`^${card},2026-11-01 18:30:00,card,20\\.00,1\\.20,21\\.20$`, "m"));
    assert.equal(body.includes("2026-11-02"), false);
    assert.equal(body.includes("99.99"), false);
  } finally {
    server.close();
    db.close();
  }
});

test("a completed register sale is counted on the local date", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const manager = await session(url, DEMO_STAFF[0]);
    const added = await send(url, manager, "/api/sales/open/items", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sku: "IT-1001" }),
    });
    assert.equal(added.status, 200);
    const paid = await send(url, manager, "/api/sales/open/pay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ method: "cash", tendered: "20.00" }),
    });
    assert.equal(paid.status, 200);

    const today = db.prepare("SELECT date('now', 'localtime') AS day").get().day;
    const report = await (await send(url, manager, `/api/end-of-day?date=${today}`)).json();
    assert.equal(report.sale_count, 1);
    assert.equal(report.revenue_cents, 1060);
    assert.equal(report.cash_count, 1);
    assert.equal(report.cash_cents, 1060);
    assert.equal(report.card_count, 0);
    assert.equal(report.card_cents, 0);
  } finally {
    server.close();
    db.close();
  }
});
