import express from "express";
import { sendMail } from "./mail.js";
import { STORE } from "./store.js";

function money(cents) {
  const amount = Number(cents) || 0;
  const dollars = Math.trunc(amount / 100);
  const rest = String(Math.abs(amount % 100)).padStart(2, "0");
  return `$${dollars}.${rest}`;
}

function receiptRow(db, id) {
  return db
    .prepare(
      `
      SELECT
        id, sale_id, store_name, store_lines, staff_name,
        subtotal_cents, tax_cents, total_cents, payment_method,
        tendered_cents, change_due_cents, card_last4, completed_at,
        shipping_cents, shipping_method, ship_to, bill_to
      FROM receipts
      WHERE id = ?
    `,
    )
    .get(id);
}

function receiptLines(db, id) {
  return db
    .prepare(
      `
      SELECT sku, title, quantity, unit_price_cents, line_total_cents
      FROM receipt_lines
      WHERE receipt_id = ?
      ORDER BY id
    `,
    )
    .all(id);
}

function lastEmail(db, id) {
  return (
    db
      .prepare(
        `
        SELECT to_email, provider_id, sent_at
        FROM receipt_emails
        WHERE receipt_id = ?
        ORDER BY id DESC
        LIMIT 1
      `,
      )
      .get(id) ?? null
  );
}

export function findReceipt(db, id) {
  const receipt = receiptRow(db, id);
  if (!receipt) return null;
  return {
    ...receipt,
    lines: receiptLines(db, id),
    last_email: lastEmail(db, id),
  };
}

export function receiptText(receipt) {
  const lines = receipt.lines
    .map(
      (line) =>
        `${line.sku}  ${line.title}  Qty ${line.quantity}  ${money(line.unit_price_cents)}  ${money(line.line_total_cents)}`,
    )
    .join("\n");
  const payment =
    receipt.payment_method === "cash"
      ? [`Payment: Cash`, `Tendered: ${money(receipt.tendered_cents)}`, `Change: ${money(receipt.change_due_cents)}`]
      : [`Payment: Card ending ${receipt.card_last4}`];
  const shipping = Number(receipt.shipping_cents) || 0;
  const merchandise = shipping ? receipt.subtotal_cents - shipping : receipt.subtotal_cents;
  const amounts = [
    `Subtotal: ${money(merchandise)}`,
    ...(shipping ? [`Shipping (${receipt.shipping_method}): ${money(shipping)}`] : []),
    `Tax: ${money(receipt.tax_cents)}`,
    `Total: ${money(receipt.total_cents)}`,
  ];
  const destination = [];
  if (receipt.ship_to) destination.push("", "Ship to:", ...String(receipt.ship_to).split("\n"));
  if (receipt.bill_to) destination.push("", "Billed to:", ...String(receipt.bill_to).split("\n"));
  return [
    receipt.store_name,
    ...String(receipt.store_lines).split("\n"),
    "",
    `Receipt ${receipt.id}`,
    `Sale ${receipt.sale_id}`,
    receipt.completed_at,
    `Sold by ${receipt.staff_name}`,
    "",
    lines,
    "",
    ...amounts,
    ...payment,
    ...destination,
  ].join("\n");
}

export function saveReceipt(db, saleId) {
  const sale = db
    .prepare(
      `
      SELECT
        sales.id, sales.subtotal_cents, sales.tax_cents, sales.total_cents,
        sales.payment_method, sales.tendered_cents, sales.change_due_cents,
        sales.card_last4, sales.completed_at, staff.name AS staff_name
      FROM sales
      JOIN staff ON staff.id = sales.staff_id
      WHERE sales.id = ? AND sales.status = 'completed'
    `,
    )
    .get(saleId);
  if (!sale) {
    throw new Error("A receipt needs a completed sale.");
  }
  const lines = db
    .prepare(
      `
      SELECT books.sku, books.title, sale_items.quantity,
             sale_items.unit_price_cents, sale_items.line_total_cents
      FROM sale_items
      JOIN books ON books.id = sale_items.book_id
      WHERE sale_items.sale_id = ?
      ORDER BY sale_items.id
    `,
    )
    .all(saleId);
  if (lines.length === 0) {
    throw new Error("A receipt needs a line.");
  }
  const saved = db
    .prepare(
      `
      INSERT INTO receipts (
        sale_id, store_name, store_lines, staff_name,
        subtotal_cents, tax_cents, total_cents, payment_method,
        tendered_cents, change_due_cents, card_last4, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    )
    .run(
      sale.id,
      STORE.name,
      STORE.lines.join("\n"),
      sale.staff_name,
      sale.subtotal_cents,
      sale.tax_cents,
      sale.total_cents,
      sale.payment_method,
      sale.tendered_cents,
      sale.change_due_cents,
      sale.card_last4,
      sale.completed_at,
    );
  const receiptId = Number(saved.lastInsertRowid);
  const insertLine = db.prepare(
    `
    INSERT INTO receipt_lines (receipt_id, sku, title, quantity, unit_price_cents, line_total_cents)
    VALUES (?, ?, ?, ?, ?, ?)
  `,
  );
  for (const line of lines) {
    insertLine.run(receiptId, line.sku, line.title, line.quantity, line.unit_price_cents, line.line_total_cents);
  }
  return receiptId;
}

export function createReceiptRouter(db) {
  const router = express.Router();

  router.get("/", (_req, res) => {
    const receipts = db
      .prepare(
        `
        SELECT
          receipts.id, receipts.sale_id, receipts.total_cents, receipts.payment_method,
          receipts.card_last4, receipts.completed_at, receipts.staff_name,
          (
            SELECT to_email FROM receipt_emails
            WHERE receipt_id = receipts.id
            ORDER BY id DESC
            LIMIT 1
          ) AS emailed_to
        FROM receipts
        ORDER BY receipts.id DESC
      `,
      )
      .all();
    res.set("Cache-Control", "no-store").json(receipts);
  });

  router.get("/:id", (req, res) => {
    const receipt = findReceipt(db, req.params.id);
    if (!receipt) return res.status(404).json({ error: "That receipt is not on file." });
    res.set("Cache-Control", "no-store").json(receipt);
  });

  router.post("/:id/email", async (req, res) => {
    const receipt = findReceipt(db, req.params.id);
    if (!receipt) return res.status(404).json({ error: "That receipt is not on file." });
    const email = String(req.body.email ?? "").trim();
    let sent;
    try {
      sent = await sendMail({
        to: email,
        subject: `The Ink Trap receipt ${receipt.id}`,
        text: receiptText(receipt),
      });
    } catch (error) {
      const invalid = /valid email|subject and a message/i.test(error.message);
      return res.status(invalid ? 400 : 502).json({ error: error.message });
    }
    db.prepare(
      `
      INSERT INTO receipt_emails (receipt_id, to_email, subject, body, provider, provider_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
    ).run(
      receipt.id,
      sent.to,
      `The Ink Trap receipt ${receipt.id}`,
      receiptText(receipt),
      sent.account,
      sent.id,
    );
    res.status(201).json({
      message: `Email sent to ${sent.to}.`,
      to_email: sent.to,
      provider_id: sent.id,
    });
  });

  return router;
}
