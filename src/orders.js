import { quoteCart, stockMessage } from "./cart.js";
import { formatAddress, parseCheckout } from "./checkout.js";
import { chargeTestCard } from "./payments.js";
import { findReceipt, receiptText, saveReceipt } from "./receipts.js";
import { sendMail } from "./mail.js";

const SHOP_USERNAME = "shop";

export async function placeCheckout(db, lines, body) {
  const parsed = parseCheckout(body);
  const values = parsed.values ?? {};
  if (!lines.length) {
    return { ok: false, status: 400, values, error: "Your cart is empty." };
  }
  if (!parsed.ok) {
    return { ok: false, status: 400, values, error: parsed.error };
  }

  const { buyer, card } = parsed;
  const tx = transaction(db);
  try {
    const items = [];
    for (const line of lines) {
      const book = findBook(db, line.sku);
      if (!book) {
        tx.rollback();
        return { ok: false, status: 409, values, error: "That copy is not on the shelf." };
      }
      if (line.quantity > book.stock_count) {
        tx.rollback();
        return { ok: false, status: 409, values, error: stockMessage(book) };
      }
      const reserved = db
        .prepare(
          `
          UPDATE books
          SET stock_count = stock_count - ?, updated_at = datetime('now')
          WHERE id = ? AND stock_count >= ?
        `,
        )
        .run(line.quantity, book.id, line.quantity);
      if (reserved.changes !== 1) {
        tx.rollback();
        return { ok: false, status: 409, values, error: stockMessage(findBook(db, line.sku) ?? book) };
      }
      items.push({ ...book, quantity: line.quantity });
    }

    const quote = quoteCart(items, buyer.method.cents);
    let charge;
    try {
      charge = chargeTestCard({ cardNumber: card.number, amountCents: quote.total });
    } catch (error) {
      tx.rollback();
      const declined = /declined/i.test(error.message);
      return {
        ok: false,
        status: declined ? 402 : 400,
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
      .run(
        staffId,
        quote.subtotal + quote.shipping,
        quote.tax,
        quote.total,
        charge.id,
        charge.last4,
      );
    const saleId = Number(sale.lastInsertRowid);
    const insertItem = db.prepare(
      `
      INSERT INTO sale_items (sale_id, book_id, quantity, unit_price_cents, line_total_cents)
      VALUES (?, ?, ?, ?, ?)
    `,
    );
    for (const item of items) {
      insertItem.run(saleId, item.id, item.quantity, item.price_cents, item.price_cents * item.quantity);
    }

    const { billing, shippingAddress } = buyer;
    db.prepare(
      `
      INSERT INTO shop_orders (
        sale_id, buyer_name, email, phone,
        bill_line1, bill_line2, bill_city, bill_region, bill_postal, bill_country,
        ship_line1, ship_line2, ship_city, ship_region, ship_postal, ship_country,
        shipping_method, shipping_cents
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    ).run(
      saleId,
      buyer.name,
      buyer.email,
      buyer.phone,
      billing.line1,
      billing.line2,
      billing.city,
      billing.region,
      billing.postal,
      billing.country,
      shippingAddress.line1,
      shippingAddress.line2,
      shippingAddress.city,
      shippingAddress.region,
      shippingAddress.postal,
      shippingAddress.country,
      buyer.method.id,
      buyer.method.cents,
    );

    const shipLines = formatAddress(buyer.name, shippingAddress);
    const billLines = formatAddress(buyer.name, billing);
    const receiptId = saveReceipt(db, saleId);
    db.prepare(
      `
      UPDATE receipts
      SET shipping_cents = ?, shipping_method = ?, ship_to = ?, bill_to = ?
      WHERE id = ?
    `,
    ).run(
      buyer.method.cents,
      buyer.method.label,
      shipLines.join("\n"),
      billLines.join("\n") === shipLines.join("\n") ? "" : billLines.join("\n"),
      receiptId,
    );

    tx.commit();
    const mailed = await sendReceipt(db, receiptId, buyer.email);
    return {
      ok: true,
      name: buyer.name,
      email: buyer.email,
      phone: buyer.phone,
      lines: items.map((item) => ({
        sku: item.sku,
        title: item.title,
        author: item.author,
        quantity: item.quantity,
        price_cents: item.price_cents,
        line_total_cents: item.price_cents * item.quantity,
      })),
      subtotal_cents: quote.subtotal,
      shipping_cents: quote.shipping,
      shipping_label: buyer.method.label,
      tax_cents: quote.tax,
      total_cents: quote.total,
      card_last4: charge.last4,
      ship_lines: shipLines,
      bill_lines: billLines,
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
        SELECT id, sku, title, author, price_cents, stock_count
        FROM books
        WHERE sku = ?
      `,
      )
      .get(sku) || null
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
