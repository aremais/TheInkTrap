import { chargeTestCard } from "./payments.js";
import { findReceipt, receiptText, saveReceipt } from "./receipts.js";
import { taxOn } from "./sales.js";
import { sendMail } from "./mail.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SHOP_USERNAME = "shop";

export async function placePurchase(db, body) {
  const sku = String(body.sku ?? "").trim();
  const book = sku ? findBook(db, sku) : null;
  const email = String(body.email ?? "").trim();
  const name = cleanName(body.name);
  const cardNumber = String(body.card_number ?? "").trim();
  const values = {
    name: String(body.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80),
    email: email.slice(0, 120),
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
  if (!cardNumber) {
    return { ok: false, status: 400, book, values, error: "Enter the card number." };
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

    const subtotal = book.price_cents;
    const tax = taxOn(subtotal);
    const total = subtotal + tax;
    let charge;
    try {
      charge = chargeTestCard({ cardNumber, amountCents: total });
    } catch (error) {
      tx.rollback();
      const declined = /declined/i.test(error.message);
      return {
        ok: false,
        status: declined ? 402 : 400,
        book: findBook(db, sku),
        values,
        error: error.message,
      };
    }

    const staffId = shopStaffId(db);
    const sale = db
      .prepare(
        `
        INSERT INTO sales (
          staff_id, status, payment_method,
          subtotal_cents, tax_cents, total_cents,
          payment_id, card_last4, completed_at
        ) VALUES (?, 'completed', 'card', ?, ?, ?, ?, ?, datetime('now'))
      `,
      )
      .run(staffId, subtotal, tax, total, charge.id, charge.last4);
    const saleId = Number(sale.lastInsertRowid);
    db.prepare(
      `
      INSERT INTO sale_items (sale_id, book_id, quantity, unit_price_cents, line_total_cents)
      VALUES (?, ?, 1, ?, ?)
    `,
    ).run(saleId, book.id, subtotal, subtotal);

    const receiptId = saveReceipt(db, saleId);
    tx.commit();
    const mailed = await sendReceipt(db, receiptId, email);
    return {
      ok: true,
      book: findBook(db, sku),
      name,
      email,
      total_cents: total,
      card_last4: charge.last4,
      mailed,
    };
  } catch (error) {
    tx.rollback();
    throw error;
  }
}

function shopStaffId(db) {
  const existing = db.prepare("SELECT id FROM staff WHERE username = ?").get(SHOP_USERNAME);
  if (existing) return Number(existing.id);
  const inserted = db
    .prepare(
      "INSERT INTO staff (name, username, role, password_hash) VALUES ('The shop', ?, 'cashier', NULL)",
    )
    .run(SHOP_USERNAME);
  return Number(inserted.lastInsertRowid);
}

async function sendReceipt(db, receiptId, email) {
  const receipt = findReceipt(db, receiptId);
  const subject = `The Ink Trap receipt ${receipt.id}`;
  const text = receiptText(receipt);
  try {
    const sent = await sendMail({ to: email, subject, text });
    db.prepare(
      `
      INSERT INTO receipt_emails (receipt_id, to_email, subject, body, provider, provider_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
    ).run(receipt.id, sent.to, subject, text, sent.account, sent.id);
    return true;
  } catch (error) {
    console.error(`Receipt email to ${email} failed: ${error.message}`);
    return false;
  }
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

function cleanName(value) {
  const name = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!name || name.length > 80) return null;
  return name;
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
