import express from "express";
import { verifyManagerPassword } from "./auth.js";
import { toCents } from "./catalog.js";
import { parseCardFields } from "./checkout.js";
import { chargeTestCard } from "./payments.js";
import { saveReceipt } from "./receipts.js";

export const TAX_PERCENT = 6;

export function taxOn(subtotalCents) {
  return Math.round((subtotalCents * TAX_PERCENT) / 100);
}

const EMPTY_SALE = {
  id: null,
  status: null,
  lines: [],
  subtotal_cents: 0,
  tax_cents: 0,
  total_cents: 0,
  tax_percent: TAX_PERCENT,
  payment_method: null,
  tendered_cents: null,
  change_due_cents: null,
  payment_id: null,
  card_last4: null,
};

export function createSalesRouter(db) {
  const router = express.Router();

  router.get("/open", (req, res) => {
    res.set("Cache-Control", "no-store").json(saleDocument(db, openSaleId(db, req.staff.id)));
  });

  router.get("/latest", (req, res) => {
    const row = db
      .prepare(
        `
        SELECT id FROM sales
        WHERE staff_id = ? AND status = 'completed'
        ORDER BY completed_at DESC, id DESC
        LIMIT 1
      `,
      )
      .get(req.staff.id);
    res.set("Cache-Control", "no-store").json(row ? saleDocument(db, Number(row.id)) : { ...EMPTY_SALE });
  });

  router.post("/open/items", (req, res) => {
    const body = req.body ?? {};
    const sku = String(body.sku ?? "").trim();
    const quantity = readQuantity(body.quantity);
    if (!sku) {
      return res.status(400).json({ error: "Choose a book to add." });
    }
    if (quantity === null) {
      return res.status(400).json({ error: "Enter a quantity of at least 1." });
    }

    const tx = transaction(db);
    try {
      let saleId = openSaleId(db, req.staff.id);
      if (!saleId) {
        const created = db
          .prepare(
            `
            INSERT INTO sales (staff_id, status, subtotal_cents, tax_cents, total_cents)
            VALUES (?, 'open', 0, 0, 0)
          `,
          )
          .run(req.staff.id);
        saleId = Number(created.lastInsertRowid);
      }

      const book = db
        .prepare("SELECT id, sku, price_cents, stock_count FROM books WHERE sku = ?")
        .get(sku);
      if (!book) {
        tx.rollback();
        return res.status(404).json({ error: "Book not found." });
      }

      const line = db
        .prepare(
          "SELECT id, quantity, unit_price_cents FROM sale_items WHERE sale_id = ? AND book_id = ?",
        )
        .get(saleId, book.id);
      const nextQuantity = (line?.quantity ?? 0) + quantity;
      if (nextQuantity > book.stock_count) {
        tx.rollback();
        return res.status(409).json({ error: stockError(book.stock_count) });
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
          VALUES (?, ?, ?, ?, ?)
        `,
        ).run(saleId, book.id, quantity, book.price_cents, book.price_cents * quantity);
      }

      writeTotals(db, saleId);
      tx.commit();
      return res.status(200).json(saleDocument(db, saleId));
    } catch (error) {
      tx.rollback();
      throw error;
    }
  });

  router.patch("/open/items/:id", (req, res) => {
    const body = req.body ?? {};
    const lineId = Number(req.params.id);
    if (!Number.isInteger(lineId) || lineId < 1) {
      return res.status(404).json({ error: "That sale line is not on this register." });
    }

    const priceCents = toCents(body.price);
    if (priceCents === null) {
      return res.status(400).json({ error: "Enter a valid price." });
    }

    let managerId = null;
    if (req.staff.role === "manager") {
      managerId = req.staff.id;
    } else {
      const authorized = verifyManagerPassword(db, body.username, body.password);
      if (!authorized.ok) {
        return res.status(403).json({ error: authorized.error });
      }
      managerId = authorized.manager.id;
    }

    const tx = transaction(db);
    try {
      const saleId = openSaleId(db, req.staff.id);
      if (!saleId) {
        tx.rollback();
        return res.status(404).json({ error: "That sale line is not on this register." });
      }

      const line = db
        .prepare(
          `
          SELECT sale_items.id, sale_items.quantity
          FROM sale_items
          WHERE sale_items.id = ? AND sale_items.sale_id = ?
        `,
        )
        .get(lineId, saleId);
      if (!line) {
        tx.rollback();
        return res.status(404).json({ error: "That sale line is not on this register." });
      }

      db.prepare(
        `
        UPDATE sale_items
        SET unit_price_cents = ?, line_total_cents = ?
        WHERE id = ?
      `,
      ).run(priceCents, priceCents * line.quantity, line.id);

      writeTotals(db, saleId);
      tx.commit();
      return res.status(200).json({
        ...saleDocument(db, saleId),
        message: "Price updated.",
        price_override_by: managerId,
      });
    } catch (error) {
      tx.rollback();
      throw error;
    }
  });

  router.post("/open/pay", (req, res) => {
    const body = req.body ?? {};
    const method = String(body.method ?? "").trim();
    if (method !== "cash" && method !== "card") {
      return res.status(400).json({ error: "Choose cash or card." });
    }

    let tendered = null;
    if (method === "cash") {
      tendered = toCents(body.tendered);
      if (tendered === null) {
        return res.status(400).json({ error: "Enter the cash tendered." });
      }
    }

    const tx = transaction(db);
    try {
      const saleId = openSaleId(db, req.staff.id);
      const lines = saleId ? saleLines(db, saleId) : [];
      if (!saleId || lines.length === 0) {
        tx.rollback();
        return res.status(400).json({ error: "Add a book before taking payment." });
      }

      for (const line of lines) {
        if (line.quantity > line.stock_count) {
          tx.rollback();
          return res.status(409).json({ error: stockError(line.stock_count) });
        }
      }

      const subtotal = lines.reduce((sum, line) => sum + line.line_total_cents, 0);
      const tax = taxOn(subtotal);
      const total = subtotal + tax;
      let tenderedCents = null;
      let changeDue = null;
      let paymentId = null;
      let cardLast4 = null;

      if (method === "cash") {
        if (tendered < total) {
          tx.rollback();
          return res.status(400).json({ error: "The cash tendered does not cover the total." });
        }
        tenderedCents = tendered;
        changeDue = tendered - total;
      } else {
        const card = parseCardFields(body);
        if (!card.ok) {
          tx.rollback();
          return res.status(400).json({ error: card.error });
        }
        try {
          const charge = chargeTestCard({
            cardNumber: card.card.number,
            amountCents: total,
          });
          paymentId = charge.id;
          cardLast4 = charge.last4;
        } catch (error) {
          tx.rollback();
          const declined = /declined/i.test(error.message);
          return res.status(declined ? 402 : 400).json({ error: error.message });
        }
      }

      for (const line of lines) {
        const updated = db
          .prepare(
            `
            UPDATE books
            SET stock_count = stock_count - ?, updated_at = datetime('now')
            WHERE id = ? AND stock_count >= ?
          `,
          )
          .run(line.quantity, line.book_id, line.quantity);
        if (updated.changes !== 1) {
          tx.rollback();
          return res.status(409).json({ error: stockError(line.stock_count) });
        }
      }

      const saved = db
        .prepare(
          `
          UPDATE sales SET
            status = 'completed',
            payment_method = ?,
            subtotal_cents = ?,
            tax_cents = ?,
            total_cents = ?,
            tendered_cents = ?,
            change_due_cents = ?,
            payment_id = ?,
            card_last4 = ?,
            completed_at = datetime('now')
          WHERE id = ? AND status = 'open'
        `,
        )
        .run(
          method,
          subtotal,
          tax,
          total,
          tenderedCents,
          changeDue,
          paymentId,
          cardLast4,
          saleId,
        );
      if (saved.changes !== 1) {
        tx.rollback();
        return res.status(409).json({ error: "This sale is no longer open." });
      }

      const receiptId = saveReceipt(db, saleId);
      tx.commit();
      return res.status(200).json({ ...saleDocument(db, saleId), receipt_id: receiptId });
    } catch (error) {
      tx.rollback();
      throw error;
    }
  });

  return router;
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

function openSaleId(db, staffId) {
  const row = db
    .prepare(
      "SELECT id FROM sales WHERE staff_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1",
    )
    .get(staffId);
  return row ? Number(row.id) : null;
}

function saleLines(db, saleId) {
  return db
    .prepare(
      `
      SELECT sale_items.book_id, sale_items.quantity, sale_items.line_total_cents, books.stock_count
      FROM sale_items
      JOIN books ON books.id = sale_items.book_id
      WHERE sale_items.sale_id = ?
    `,
    )
    .all(saleId);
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

export function saleDocument(db, saleId) {
  if (!saleId) return { ...EMPTY_SALE };
  const sale = db
    .prepare(
      `
      SELECT id, status, subtotal_cents, tax_cents, total_cents, payment_method,
             tendered_cents, change_due_cents, payment_id, card_last4
      FROM sales WHERE id = ?
    `,
    )
    .get(saleId);
  const lines = db
    .prepare(
      `
      SELECT sale_items.id, sale_items.book_id, books.sku, books.title, books.author,
             sale_items.quantity, sale_items.unit_price_cents, sale_items.line_total_cents,
             books.stock_count
      FROM sale_items
      JOIN books ON books.id = sale_items.book_id
      WHERE sale_items.sale_id = ?
      ORDER BY sale_items.id
    `,
    )
    .all(saleId);
  return {
    id: Number(sale.id),
    status: sale.status,
    subtotal_cents: sale.subtotal_cents,
    tax_cents: sale.tax_cents,
    total_cents: sale.total_cents,
    tax_percent: TAX_PERCENT,
    payment_method: sale.payment_method,
    tendered_cents: sale.tendered_cents,
    change_due_cents: sale.change_due_cents,
    payment_id: sale.payment_id,
    card_last4: sale.card_last4,
    lines,
  };
}

function readQuantity(value) {
  if (value === undefined || value === null || value === "") return 1;
  const text = String(value).trim();
  if (!/^[1-9]\d*$/.test(text)) return null;
  const quantity = Number(text);
  if (!Number.isSafeInteger(quantity) || quantity > 99) return null;
  return quantity;
}

function stockError(stock) {
  if (stock <= 0) return "This book is out of stock.";
  const copies = stock === 1 ? "1 copy is" : `${stock} copies are`;
  return `Only ${copies} on hand.`;
}
