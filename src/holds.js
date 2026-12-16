import express from "express";
import { sendSandboxMail, SANDBOX_MAIL_ACCOUNT } from "./mail.js";
import { saleDocument, taxOn } from "./sales.js";
import { STORE } from "./store.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const HOLD_PICKUP_DAYS = 30;

export function localYmd(when = new Date()) {
  const year = when.getFullYear();
  const month = String(when.getMonth() + 1).padStart(2, "0");
  const day = String(when.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDaysYmd(ymd, days) {
  const [year, month, day] = ymd.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return localYmd(date);
}

export function parsePickup(body, when = new Date()) {
  const source = body ?? {};
  const choice = String(source.pickup_when ?? source.when ?? "").trim().toLowerCase();
  let pickup = String(source.pickup ?? "").trim();
  if (choice === "today") pickup = "Today";
  if (choice === "later" || choice === "date") {
    pickup = String(source.pickup_date ?? source.pickup ?? "").trim();
  }
  if (pickup === "Today") return { ok: true, pickup: "Today" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(pickup)) {
    return { ok: false, pickup: pickup || "Today", error: "Choose today or a later pickup date." };
  }
  const today = localYmd(when);
  if (pickup <= today) {
    return { ok: false, pickup, error: "Choose a pickup date after today." };
  }
  const limit = addDaysYmd(today, HOLD_PICKUP_DAYS);
  if (pickup > limit) {
    return {
      ok: false,
      pickup,
      error: `Choose a pickup date within the next ${HOLD_PICKUP_DAYS} days.`,
    };
  }
  return { ok: true, pickup };
}

export function formatPickupPhrase(pickup) {
  if (pickup === "Today") return "today";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(pickup ?? ""));
  if (!match) return String(pickup ?? "").toLowerCase();
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return `on ${date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`;
}

export function placeHold(db, body) {
  const sku = String(body.sku ?? "").trim();
  const book = sku ? findBook(db, sku) : null;
  const parsed = parsePickup(body);
  const pickup = parsed.pickup;
  const email = String(body.email ?? "").trim();
  const name = cleanName(body.name);
  const values = {
    name: String(body.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80),
    email: email.slice(0, 120),
    pickup,
    pickup_when: pickup === "Today" ? "today" : "later",
    pickup_date: pickup === "Today" ? "" : pickup,
  };

  if (!book) {
    return { ok: false, status: 404, error: "That copy is not on the shelf." };
  }
  if (!name) {
    return { ok: false, status: 400, book, values, error: "Enter a name." };
  }
  if (email.length > 120 || !EMAIL.test(email)) {
    return { ok: false, status: 400, book, values, error: "Please enter a valid email." };
  }
  if (!parsed.ok) {
    return { ok: false, status: 400, book, values, error: parsed.error };
  }

  const tx = transaction(db);
  try {
    const reserved = db
      .prepare(
        `
        UPDATE books
        SET stock_count = stock_count - 1, updated_at = datetime('now')
        WHERE id = ? AND stock_count >= 1
      `,
      )
      .run(book.id);
    if (reserved.changes !== 1) {
      tx.rollback();
      return {
        ok: false,
        status: 409,
        book: findBook(db, sku),
        values,
        error: "That copy is out of stock.",
      };
    }
    const inserted = db
      .prepare(
        "INSERT INTO holds (book_id, customer_name, email, pickup) VALUES (?, ?, ?, ?)",
      )
      .run(book.id, name, email, pickup);
    tx.commit();
    const mailed = sendHoldMail(
      db,
      { id: Number(inserted.lastInsertRowid), customer_name: name, email, pickup, title: book.title, sku: book.sku },
      "Order Confirmed",
    );
    return { ok: true, book: findBook(db, sku), name, email, pickup, mailed };
  } catch (error) {
    tx.rollback();
    throw error;
  }
}

export function createHoldRouter(db) {
  const router = express.Router();

  router.get("/", (_req, res) => {
    res.set("Cache-Control", "no-store").json(listHolds(db));
  });

  router.post("/:id/ready", (req, res) => {
    const result = markReady(db, req.params.id);
    if (result.error) return res.status(result.status).json({ error: result.error });
    return res.status(result.status).json(result.body);
  });

  router.post("/:id/pickup", (req, res) => {
    const result = pickUp(db, req.params.id, req.staff.id);
    if (result.error) return res.status(result.status).json({ error: result.error });
    return res.status(result.status).json(result.body);
  });

  return router;
}

function markReady(db, id) {
  const hold = findHold(db, id);
  if (!hold) return { status: 404, error: "That order is not on file." };
  if (hold.status === "Ready") return { status: 409, error: "This order is already ready." };
  if (hold.status !== "Confirmed") return { status: 409, error: "This order is already picked up." };

  const updated = db
    .prepare(
      `
      UPDATE holds
      SET status = 'Ready', ready_at = datetime('now')
      WHERE id = ? AND status = 'Confirmed'
    `,
    )
    .run(hold.id);
  if (updated.changes !== 1) return { status: 409, error: "This order is already ready." };

  const mailed = sendHoldMail(db, hold, "Ready for Pickup");
  return {
    status: 200,
    body: {
      message: mailed
        ? `Ready for pickup email sent to ${hold.email}.`
        : "Marked ready. The ready email could not be sent.",
      hold: present(findHold(db, id)),
    },
  };
}

function pickUp(db, id, staffId) {
  const tx = transaction(db);
  try {
    const hold = findHold(db, id);
    if (!hold) {
      tx.rollback();
      return { status: 404, error: "That order is not on file." };
    }
    if (hold.status === "Picked Up") {
      tx.rollback();
      return { status: 409, error: "This order is already on a sale." };
    }
    if (hold.status !== "Ready") {
      tx.rollback();
      return { status: 409, error: "Mark the order ready before opening the sale." };
    }

    const restored = db
      .prepare(
        `
        UPDATE books
        SET stock_count = stock_count + 1, updated_at = datetime('now')
        WHERE id = ?
      `,
      )
      .run(hold.book_id);
    if (restored.changes !== 1) {
      tx.rollback();
      return { status: 409, error: "That copy is not on the shelf." };
    }

    let saleId = openSaleId(db, staffId);
    if (!saleId) {
      const created = db
        .prepare(
          `
          INSERT INTO sales (staff_id, status, subtotal_cents, tax_cents, total_cents)
          VALUES (?, 'open', 0, 0, 0)
        `,
        )
        .run(staffId);
      saleId = Number(created.lastInsertRowid);
    }

    const book = db
      .prepare("SELECT id, price_cents, stock_count FROM books WHERE id = ?")
      .get(hold.book_id);
    const line = db
      .prepare("SELECT id, quantity FROM sale_items WHERE sale_id = ? AND book_id = ?")
      .get(saleId, book.id);
    const nextQuantity = (line?.quantity ?? 0) + 1;
    if (nextQuantity > book.stock_count) {
      tx.rollback();
      return { status: 409, error: "This book is out of stock." };
    }
    if (nextQuantity > 99) {
      tx.rollback();
      return { status: 409, error: "That sale already has 99 of this title." };
    }

    if (line) {
      db.prepare(
        `
        UPDATE sale_items
        SET quantity = ?, line_total_cents = unit_price_cents * ?
        WHERE id = ?
      `,
      ).run(nextQuantity, nextQuantity, line.id);
    } else {
      db.prepare(
        `
        INSERT INTO sale_items (sale_id, book_id, quantity, unit_price_cents, line_total_cents)
        VALUES (?, ?, 1, ?, ?)
      `,
      ).run(saleId, book.id, book.price_cents, book.price_cents);
    }
    writeTotals(db, saleId);

    const saved = db
      .prepare(
        `
        UPDATE holds
        SET status = 'Picked Up', sale_id = ?, picked_up_at = datetime('now')
        WHERE id = ? AND status = 'Ready'
      `,
      )
      .run(saleId, hold.id);
    if (saved.changes !== 1) {
      tx.rollback();
      return { status: 409, error: "This order is already on a sale." };
    }

    tx.commit();
    return {
      status: 200,
      body: { message: "Opened on the register.", sale: saleDocument(db, saleId) },
    };
  } catch (error) {
    tx.rollback();
    throw error;
  }
}

function sendHoldMail(db, hold, kind) {
  const subject = kind === "Order Confirmed" ? "Order confirmed" : "Ready for pickup";
  const when = formatPickupPhrase(hold.pickup);
  const text =
    kind === "Order Confirmed"
      ? `${hold.customer_name},\n\nThe Ink Trap is holding ${hold.title} (${hold.sku}) for pickup ${when}.\n${STORE.lines.join("\n")}`
      : `${hold.customer_name},\n\n${hold.title} (${hold.sku}) is ready for pickup ${when}.\n${STORE.lines.join("\n")}`;
  try {
    const sent = sendSandboxMail({ to: hold.email, subject, text });
    db.prepare(
      `
      INSERT INTO hold_emails (
        hold_id, kind, to_email, subject, body, status, provider, provider_id
      ) VALUES (?, ?, ?, ?, ?, 'sent', ?, ?)
    `,
    ).run(hold.id, kind, hold.email, subject, text, SANDBOX_MAIL_ACCOUNT, sent.id);
    return true;
  } catch (error) {
    db.prepare(
      `
      INSERT INTO hold_emails (
        hold_id, kind, to_email, subject, body, status, error
      ) VALUES (?, ?, ?, ?, ?, 'failed', ?)
    `,
    ).run(hold.id, kind, hold.email, subject, text, error.message);
    return false;
  }
}

function listHolds(db) {
  const holds = db
    .prepare(
      `
      SELECT holds.id, holds.customer_name, holds.email, holds.pickup, holds.status,
             holds.sale_id, books.sku, books.title
      FROM holds
      JOIN books ON books.id = holds.book_id
      ORDER BY CASE holds.status
        WHEN 'Confirmed' THEN 0
        WHEN 'Ready' THEN 1
        ELSE 2
      END, holds.id
    `,
    )
    .all();
  const emails = db
    .prepare("SELECT hold_id, kind, status, error FROM hold_emails ORDER BY id")
    .all();
  return holds.map((hold) => present(hold, emails.filter((email) => email.hold_id === hold.id)));
}

function present(hold, emails = undefined) {
  const row = {
    id: Number(hold.id),
    customer_name: hold.customer_name,
    email: hold.email,
    pickup: hold.pickup,
    status: hold.status,
    sale_id: hold.sale_id === null || hold.sale_id === undefined ? null : Number(hold.sale_id),
    sku: hold.sku,
    title: hold.title,
  };
  if (emails) {
    row.emails = emails.map((email) => ({
      kind: email.kind,
      status: email.status,
      error: email.error,
    }));
  }
  return row;
}

function findHold(db, id) {
  return (
    db
      .prepare(
        `
        SELECT holds.id, holds.book_id, holds.customer_name, holds.email, holds.pickup,
               holds.status, holds.sale_id, books.sku, books.title
        FROM holds
        JOIN books ON books.id = holds.book_id
        WHERE holds.id = ?
      `,
      )
      .get(id) || null
  );
}

function findBook(db, sku) {
  return (
    db
      .prepare(
        `
        SELECT id, sku, title, author, edition, condition_grade, condition_notes,
               price_cents, stock_count
        FROM books
        WHERE sku = ?
      `,
      )
      .get(sku) || null
  );
}

function openSaleId(db, staffId) {
  const row = db
    .prepare(
      "SELECT id FROM sales WHERE staff_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1",
    )
    .get(staffId);
  return row ? Number(row.id) : null;
}

function writeTotals(db, saleId) {
  const subtotal = Number(
    db
      .prepare("SELECT COALESCE(SUM(line_total_cents), 0) AS subtotal FROM sale_items WHERE sale_id = ?")
      .get(saleId).subtotal,
  );
  const tax = taxOn(subtotal);
  db.prepare("UPDATE sales SET subtotal_cents = ?, tax_cents = ?, total_cents = ? WHERE id = ?").run(
    subtotal,
    tax,
    subtotal + tax,
    saleId,
  );
}

function transaction(db) {
  db.exec("BEGIN IMMEDIATE");
  let open = true;
  return {
    commit() {
      if (!open) return;
      db.exec("COMMIT");
      open = false;
    },
    rollback() {
      if (!open) return;
      db.exec("ROLLBACK");
      open = false;
    },
  };
}

function cleanName(value) {
  const name = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!name || name.length > 80) return null;
  return name;
}
