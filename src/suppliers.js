import express from "express";

export const SUPPLIER_KINDS = ["publisher", "manufacturer", "supplier"];

const LIMITS = {
  name: 120,
  contact_name: 120,
  email: 120,
  phone: 40,
  address: 240,
  notes: 500,
};

function clean(value, max) {
  return String(value ?? "").trim().slice(0, max);
}

function likeTerm(value) {
  return `%${value.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
}

export function validateSupplier(body) {
  const kind = String(body.kind ?? "").trim();
  const name = clean(body.name, LIMITS.name);
  const contact_name = clean(body.contact_name, LIMITS.contact_name);
  const email = clean(body.email, LIMITS.email);
  const phone = clean(body.phone, LIMITS.phone);
  const address = clean(body.address, LIMITS.address);
  const notes = clean(body.notes, LIMITS.notes);

  if (!name) {
    return { error: "Please enter a name." };
  }
  if (!SUPPLIER_KINDS.includes(kind)) {
    return { error: "Please select publisher, manufacturer, or supplier." };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Please enter a valid email." };
  }
  return { supplier: { kind, name, contact_name, email, phone, address, notes } };
}

export function searchSuppliers(db, q) {
  const term = likeTerm(q);
  return db
    .prepare(
      `
      SELECT id, kind, name, contact_name, email, phone, address, notes
      FROM suppliers
      WHERE name LIKE ? ESCAPE '\\'
         OR contact_name LIKE ? ESCAPE '\\'
         OR email LIKE ? ESCAPE '\\'
         OR phone LIKE ? ESCAPE '\\'
         OR address LIKE ? ESCAPE '\\'
         OR kind LIKE ? ESCAPE '\\'
      ORDER BY name COLLATE NOCASE, id
    `,
    )
    .all(term, term, term, term, term, term);
}

function listSuppliers(db) {
  return db
    .prepare(
      `
      SELECT id, kind, name, contact_name, email, phone, address, notes
      FROM suppliers
      ORDER BY name COLLATE NOCASE, id
    `,
    )
    .all();
}

function isForeignKeyError(error) {
  return error.code === "ERR_SQLITE_ERROR" && error.message.includes("FOREIGN KEY");
}

export function createSupplierRouter(db) {
  const router = express.Router();

  router.get("/", (req, res) => {
    const q = String(req.query.q ?? "").trim().slice(0, 80);
    res.set("Cache-Control", "no-store").json(q ? searchSuppliers(db, q) : listSuppliers(db));
  });

  router.get("/:id", (req, res) => {
    const supplier = db
      .prepare(
        `
        SELECT id, kind, name, contact_name, email, phone, address, notes
        FROM suppliers
        WHERE id = ?
      `,
      )
      .get(req.params.id);
    if (!supplier) {
      return res.status(404).json({ error: "Supplier not found." });
    }
    res.set("Cache-Control", "no-store").json(supplier);
  });

  router.post("/", (req, res) => {
    const result = validateSupplier(req.body);
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }
    const supplier = result.supplier;
    const saved = db
      .prepare(
        `
        INSERT INTO suppliers (kind, name, contact_name, email, phone, address, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      )
      .run(
        supplier.kind,
        supplier.name,
        supplier.contact_name,
        supplier.email,
        supplier.phone,
        supplier.address,
        supplier.notes,
      );
    res.status(201).json({
      message: "Supplier added.",
      id: Number(saved.lastInsertRowid),
    });
  });

  router.put("/:id", (req, res) => {
    const result = validateSupplier(req.body);
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }
    const supplier = result.supplier;
    const updated = db
      .prepare(
        `
        UPDATE suppliers SET
          kind = ?,
          name = ?,
          contact_name = ?,
          email = ?,
          phone = ?,
          address = ?,
          notes = ?,
          updated_at = datetime('now')
        WHERE id = ?
      `,
      )
      .run(
        supplier.kind,
        supplier.name,
        supplier.contact_name,
        supplier.email,
        supplier.phone,
        supplier.address,
        supplier.notes,
        req.params.id,
      );
    if (updated.changes === 0) {
      return res.status(404).json({ error: "Supplier not found." });
    }
    res.json({ message: "Supplier updated." });
  });

  router.delete("/:id", (req, res) => {
    try {
      const deleted = db.prepare("DELETE FROM suppliers WHERE id = ?").run(req.params.id);
      if (deleted.changes === 0) {
        return res.status(404).json({ error: "Supplier not found." });
      }
      res.json({ message: "Supplier deleted." });
    } catch (error) {
      if (isForeignKeyError(error)) {
        return res.status(409).json({
          error: "This supplier cannot be deleted because it has a purchase order.",
        });
      }
      throw error;
    }
  });

  return router;
}
