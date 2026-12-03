import express from "express";

export const PO_STATUSES = ["Draft", "Sent", "Partially Received", "Received", "Cancelled"];
export const LOW_STOCK_AT = 1;

function orderRow(db, id) {
  return db
    .prepare(
      `
      SELECT
        purchase_orders.id,
        purchase_orders.status,
        purchase_orders.created_at,
        purchase_orders.updated_at,
        suppliers.id AS supplier_id,
        suppliers.name AS supplier_name,
        suppliers.kind AS supplier_kind,
        suppliers.contact_name AS supplier_contact,
        suppliers.email AS supplier_email,
        suppliers.phone AS supplier_phone,
        suppliers.address AS supplier_address
      FROM purchase_orders
      JOIN suppliers ON suppliers.id = purchase_orders.supplier_id
      WHERE purchase_orders.id = ?
    `,
    )
    .get(id);
}

function orderLines(db, id) {
  return db
    .prepare(
      `
      SELECT
        purchase_order_items.id,
        purchase_order_items.quantity,
        purchase_order_items.received_quantity,
        books.id AS book_id,
        books.sku,
        books.title,
        books.author,
        books.stock_count
      FROM purchase_order_items
      JOIN books ON books.id = purchase_order_items.book_id
      WHERE purchase_order_items.purchase_order_id = ?
      ORDER BY books.title COLLATE NOCASE
    `,
    )
    .all(id);
}

export function findPurchaseOrder(db, id) {
  const order = orderRow(db, id);
  if (!order) return null;
  const lines = orderLines(db, id);
  const emailed = db
    .prepare(
      `
      SELECT to_email, sent_at
      FROM purchase_order_emails
      WHERE purchase_order_id = ?
      ORDER BY id DESC
      LIMIT 1
    `,
    )
    .get(id);
  return { ...order, lines, last_email: emailed ?? null };
}

export function lowStockBooks(db) {
  return db
    .prepare(
      `
      SELECT id, sku, title, author, stock_count
      FROM books
      WHERE stock_count <= ?
      ORDER BY stock_count, title COLLATE NOCASE
    `,
    )
    .all(LOW_STOCK_AT);
}

export function purchaseOrderText(order) {
  const lines = order.lines.length
    ? order.lines
        .map((line) => `${line.sku}  ${line.title}  ${line.author}  Qty ${line.quantity}`)
        .join("\n")
    : "No titles on this order.";
  return [
    "The Ink Trap",
    `Purchase order ${order.id}`,
    `Status: ${order.status}`,
    `Supplier: ${order.supplier_name}`,
    order.supplier_contact,
    order.supplier_email,
    "",
    lines,
  ]
    .filter((line) => line !== "")
    .join("\n");
}

function quantityOf(value) {
  const quantity = Number(value);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) return null;
  return quantity;
}

function isDraft(order) {
  return order.status === "Draft";
}

function receivedOf(value) {
  const received = Number(value);
  if (!Number.isInteger(received) || received < 0 || received > 999) return null;
  return received;
}

function receiptFlags(lines) {
  const shortages = [];
  const overages = [];
  for (const line of lines) {
    if (line.received_quantity < line.quantity) {
      shortages.push({
        sku: line.sku,
        title: line.title,
        ordered: line.quantity,
        received: line.received_quantity,
        short: line.quantity - line.received_quantity,
      });
    } else if (line.received_quantity > line.quantity) {
      overages.push({
        sku: line.sku,
        title: line.title,
        ordered: line.quantity,
        received: line.received_quantity,
        extra: line.received_quantity - line.quantity,
      });
    }
  }
  return { shortages, overages };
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

export function createPurchaseOrderRouter(db) {
  const router = express.Router();

  router.get("/suggestions", (_req, res) => {
    res.set("Cache-Control", "no-store").json(lowStockBooks(db));
  });

  router.get("/", (_req, res) => {
    const orders = db
      .prepare(
        `
        SELECT
          purchase_orders.id,
          purchase_orders.status,
          purchase_orders.created_at,
          suppliers.name AS supplier_name,
          COUNT(purchase_order_items.id) AS line_count
        FROM purchase_orders
        JOIN suppliers ON suppliers.id = purchase_orders.supplier_id
        LEFT JOIN purchase_order_items ON purchase_order_items.purchase_order_id = purchase_orders.id
        GROUP BY purchase_orders.id
        ORDER BY purchase_orders.id DESC
      `,
      )
      .all();
    res.set("Cache-Control", "no-store").json(orders);
  });

  router.post("/", (req, res) => {
    const supplier = db.prepare("SELECT id FROM suppliers WHERE id = ?").get(req.body.supplier_id);
    if (!supplier) {
      return res.status(400).json({ error: "Choose a supplier." });
    }
    const saved = db.prepare("INSERT INTO purchase_orders (supplier_id) VALUES (?)").run(supplier.id);
    res.status(201).json({
      message: "Purchase order started.",
      id: Number(saved.lastInsertRowid),
    });
  });

  router.get("/:id", (req, res) => {
    const order = findPurchaseOrder(db, req.params.id);
    if (!order) return res.status(404).json({ error: "Purchase order not found." });
    res.set("Cache-Control", "no-store").json(order);
  });

  router.patch("/:id", (req, res) => {
    const status = String(req.body.status ?? "").trim();
    if (!PO_STATUSES.includes(status)) {
      return res.status(400).json({ error: "Choose a purchase order status." });
    }
    const updated = db
      .prepare(
        `
        UPDATE purchase_orders
        SET status = ?, updated_at = datetime('now')
        WHERE id = ?
      `,
      )
      .run(status, req.params.id);
    if (updated.changes === 0) {
      return res.status(404).json({ error: "Purchase order not found." });
    }
    res.json({ message: `Status is ${status}.`, status });
  });

  router.post("/:id/items", (req, res) => {
    const order = orderRow(db, req.params.id);
    if (!order) return res.status(404).json({ error: "Purchase order not found." });
    if (!isDraft(order)) {
      return res.status(409).json({ error: "Lines can change only while the order is a draft." });
    }
    const quantity = quantityOf(req.body.quantity ?? 1);
    if (quantity === null) {
      return res.status(400).json({ error: "Enter a quantity from 1 to 999." });
    }
    const sku = String(req.body.sku ?? "").trim();
    const book = sku
      ? db.prepare("SELECT id, sku, title FROM books WHERE sku = ?").get(sku)
      : db.prepare("SELECT id, sku, title FROM books WHERE id = ?").get(req.body.book_id);
    if (!book) {
      return res.status(404).json({ error: "That title is not on the shelf." });
    }
    const existing = db
      .prepare(
        `
        SELECT id, quantity
        FROM purchase_order_items
        WHERE purchase_order_id = ? AND book_id = ?
      `,
      )
      .get(order.id, book.id);
    if (existing && existing.quantity + quantity > 999) {
      return res.status(400).json({ error: "Quantity cannot pass 999." });
    }
    if (existing) {
      db.prepare("UPDATE purchase_order_items SET quantity = quantity + ? WHERE id = ?").run(
        quantity,
        existing.id,
      );
    } else {
      db.prepare(
        `
        INSERT INTO purchase_order_items (purchase_order_id, book_id, quantity)
        VALUES (?, ?, ?)
      `,
      ).run(order.id, book.id, quantity);
    }
    res.status(existing ? 200 : 201).json({
      message: `Added ${book.title}.`,
      order: findPurchaseOrder(db, order.id),
    });
  });

  router.delete("/:id/items/:itemId", (req, res) => {
    const order = orderRow(db, req.params.id);
    if (!order) return res.status(404).json({ error: "Purchase order not found." });
    if (!isDraft(order)) {
      return res.status(409).json({ error: "Lines can change only while the order is a draft." });
    }
    const removed = db
      .prepare("DELETE FROM purchase_order_items WHERE id = ? AND purchase_order_id = ?")
      .run(req.params.itemId, order.id);
    if (removed.changes === 0) {
      return res.status(404).json({ error: "That line is not on this order." });
    }
    res.json({ message: "Line removed.", order: findPurchaseOrder(db, order.id) });
  });

  router.post("/:id/receipt", (req, res) => {
    const order = orderRow(db, req.params.id);
    if (!order) return res.status(404).json({ error: "Purchase order not found." });
    if (order.status === "Cancelled") {
      return res.status(409).json({ error: "A cancelled order cannot be received." });
    }
    const lines = orderLines(db, order.id);
    if (lines.length === 0) {
      return res.status(400).json({ error: "This order has no titles." });
    }
    if (!Array.isArray(req.body.lines)) {
      return res.status(400).json({ error: "Enter a received quantity." });
    }

    const byId = new Map(lines.map((line) => [line.id, line]));
    const seen = new Set();
    const incoming = [];
    for (const item of req.body.lines) {
      const id = Number(item?.id);
      const line = byId.get(id);
      if (!line) {
        return res.status(400).json({ error: "That line is not on this order." });
      }
      if (seen.has(id)) {
        return res.status(400).json({ error: "That line is listed twice." });
      }
      seen.add(id);
      const received = receivedOf(item.received ?? 0);
      if (received === null) {
        return res.status(400).json({ error: "Enter a received quantity from 0 to 999." });
      }
      if (line.received_quantity + received > 9999) {
        return res.status(400).json({ error: "Received quantity cannot pass 9999." });
      }
      incoming.push({ ...line, received });
    }
    if (incoming.every((line) => line.received === 0)) {
      return res.status(400).json({ error: "Enter a received quantity." });
    }

    const tx = transaction(db);
    try {
      for (const line of incoming) {
        if (line.received === 0) continue;
        db.prepare("UPDATE purchase_order_items SET received_quantity = received_quantity + ? WHERE id = ?").run(
          line.received,
          line.id,
        );
        db.prepare(
          "UPDATE books SET stock_count = stock_count + ?, updated_at = datetime('now') WHERE id = ?",
        ).run(line.received, line.book_id);
      }
      const updated = orderLines(db, order.id);
      const status = updated.every((line) => line.received_quantity >= line.quantity)
        ? "Received"
        : "Partially Received";
      db.prepare("UPDATE purchase_orders SET status = ?, updated_at = datetime('now') WHERE id = ?").run(
        status,
        order.id,
      );
      tx.commit();
    } catch (error) {
      tx.rollback();
      throw error;
    }

    const saved = findPurchaseOrder(db, order.id);
    const { shortages, overages } = receiptFlags(saved.lines);
    res.json({
      message: `Receipt confirmed. Status is ${saved.status}.`,
      status: saved.status,
      shortages,
      overages,
      order: saved,
    });
  });

  router.post("/:id/email", (req, res) => {
    const order = findPurchaseOrder(db, req.params.id);
    if (!order) return res.status(404).json({ error: "Purchase order not found." });
    if (!order.supplier_email) {
      return res.status(400).json({ error: "This supplier has no email address." });
    }
    const subject = `The Ink Trap purchase order ${order.id}`;
    const body = purchaseOrderText(order);
    db.prepare(
      `
      INSERT INTO purchase_order_emails (purchase_order_id, to_email, subject, body)
      VALUES (?, ?, ?, ?)
    `,
    ).run(order.id, order.supplier_email, subject, body);
    res.status(201).json({
      message: `Email recorded for ${order.supplier_email}.`,
      to_email: order.supplier_email,
      subject,
    });
  });

  return router;
}
