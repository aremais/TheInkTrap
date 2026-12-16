import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { DEMO_STAFF, ensureDemoStaff } from "../src/auth.js";
import { createApp } from "../src/app.js";
import { migrate, openDatabase } from "../src/db.js";
import { TEST_CARD_NUMBER } from "../src/payments.js";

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

function json(url, cookie, path, method, body) {
  return send(url, cookie, path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("receipts stay closed until sign-in", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const closed = await send(url, "", "/api/receipts");
    assert.equal(closed.status, 401);
    const print = await send(url, "", "/staff/receipts/1", { redirect: "manual" });
    assert.equal(print.status, 303);
    assert.equal(print.headers.get("location"), "/staff");
  } finally {
    server.close();
    db.close();
  }
});

test("a cash sale prints, emails through the sandbox, and reprints the saved title", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const cashier = await session(url, DEMO_STAFF[1]);
    assert.equal((await json(url, cashier, "/api/sales/open/items", "POST", { sku: "IT-1001" })).status, 200);
    const paid = await json(url, cashier, "/api/sales/open/pay", "POST", { method: "cash", tendered: "20.00" });
    assert.equal(paid.status, 200);
    const sale = await paid.json();
    assert.equal(sale.receipt_id, 1);
    assert.equal(sale.total_cents, 1060);

    const printed = await send(url, cashier, `/staff/receipts/${sale.receipt_id}`);
    assert.equal(printed.status, 200);
    const page = await printed.text();
    assert.match(page, /The Ink Trap/);
    assert.match(page, /14 Binder Lane/);
    assert.match(page, /Hudson, NY 12534/);
    assert.match(page, /Pride and Prejudice/);
    assert.match(page, /Tax: \$0\.60/);
    assert.match(page, /Total: \$10\.60/);
    assert.match(page, /Payment: Cash/);
    assert.match(page, /Tendered: \$20\.00/);
    assert.match(page, /Change: \$9\.40/);
    assert.match(page, /Print/);

    db.prepare("UPDATE books SET title = 'Pride Edited' WHERE sku = 'IT-1001'").run();
    const reprint = await (await send(url, cashier, `/staff/receipts/${sale.receipt_id}`)).text();
    assert.match(reprint, /Pride and Prejudice/);
    assert.equal(reprint.includes("Pride Edited"), false);

    const emailed = await json(url, cashier, `/api/receipts/${sale.receipt_id}/email`, "POST", {
      email: "reader@example.com",
    });
    assert.equal(emailed.status, 201);
    const mail = await emailed.json();
    assert.equal(mail.message, "Email sent to reader@example.com.");
    assert.match(mail.provider_id, /^msg_sandbox_[0-9a-f]{16}$/);
    const stored = db.prepare("SELECT to_email, provider, body FROM receipt_emails WHERE receipt_id = ?").get(sale.receipt_id);
    assert.equal(stored.to_email, "reader@example.com");
    assert.equal(stored.provider, "mail_inktrap_sandbox");
    assert.match(stored.body, /Pride and Prejudice/);
    assert.match(stored.body, /Total: \$10\.60/);

    const bounced = await json(url, cashier, `/api/receipts/${sale.receipt_id}/email`, "POST", {
      email: "bounce@example.com",
    });
    assert.equal(bounced.status, 502);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM receipt_emails WHERE receipt_id = ?").get(sale.receipt_id).n, 1);
    assert.equal((await send(url, cashier, `/staff/receipts/${sale.receipt_id}`)).status, 200);

    const bad = await json(url, cashier, `/api/receipts/${sale.receipt_id}/email`, "POST", { email: "not-an-email" });
    assert.equal(bad.status, 400);

    const staffPage = await send(url, cashier, "/staff");
    const html = await staffPage.text();
    assert.match(html, /id="receipt-list"/);
    assert.match(html, /email it to the address you enter/);
  } finally {
    server.close();
    db.close();
  }
});

test("a card receipt shows the last four digits and no cash tender", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const manager = await session(url, DEMO_STAFF[0]);
    await json(url, manager, "/api/sales/open/items", "POST", { sku: "IT-1002" });
    const paid = await json(url, manager, "/api/sales/open/pay", "POST", {
      method: "card",
      card_name: "Ada Reader",
      card_number: TEST_CARD_NUMBER,
      exp_month: "12",
      exp_year: String(new Date().getFullYear() + 1),
      cvc: "123",
    });
    const sale = await paid.json();
    assert.equal(paid.status, 200);
    const page = await (await send(url, manager, `/staff/receipts/${sale.receipt_id}`)).text();
    assert.match(page, /Jane Eyre/);
    assert.match(page, /Payment: Card ending 4242/);
    assert.equal(page.includes("Tendered"), false);
    assert.equal(page.includes("Change:"), false);
  } finally {
    server.close();
    db.close();
  }
});
