import express from "express";

export const GRADES = ["Fine", "Very Good", "Good", "Fair", "Poor"];

// Convert dollars to whole cents without floating-point errors.
export function toCents(value) {
  const price = String(value ?? "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(price)) {
    return null;
  }
  const [dollars, cents = ""] = price.split(".");
  const amount = Number(dollars) * 100 + Number(cents.padEnd(2, "0"));
  return Number.isSafeInteger(amount) ? amount : null;
}

// Validate the book information.
function validateBook(body) {
  const title = String(body.title ?? "").trim();
  const author = String(body.author ?? "").trim();
  const sku = String(body.sku ?? "").trim();
  const edition = String(body.edition ?? "").trim();
  const condition_grade = body.condition_grade;
  const condition_notes = String(body.condition_notes ?? "").trim();
  const price_cents = toCents(body.price);
  if (!title || !author || !sku || !edition) {
    return { error: "Please complete all required fields." };
  }
  if (!GRADES.includes(condition_grade)) {
    return { error: "Please select a valid condition grade." };
  }
  if (price_cents === null) {
    return { error: "Please enter a valid price." };
  }
  const add_stock = readAddedStock(body.add_stock);
  if (add_stock === null) {
    return { error: "Please enter a whole number of copies to add." };
  }
  return {
    book: {
      title,
      author,
      sku,
      edition,
      condition_grade,
      condition_notes,
      price_cents,
      add_stock,
    },
  };
}

function readAddedStock(value) {
  const text = String(value ?? "").trim();
  if (!text) return 0;
  if (!/^\d+$/.test(text)) return null;
  const count = Number(text);
  return Number.isSafeInteger(count) ? count : null;
}

function isUniqueSkuError(error) {
  return error.code === "ERR_SQLITE_ERROR" && error.message.includes("UNIQUE");
}

export function createCatalogRouter(db) {
  const router = express.Router();

  // Display all books.
  router.get("/", (_req, res) => {
    const books = db
      .prepare(
        `
      SELECT * FROM books
      ORDER BY title COLLATE NOCASE
    `,
      )
      .all();
    res.json(books);
  });

  // Display one book.
  router.get("/:id", (req, res) => {
    const book = db
      .prepare(
        `
      SELECT * FROM books WHERE id = ?
    `,
      )
      .get(req.params.id);
    if (!book) {
      return res.status(404).json({
        error: "Book not found.",
      });
    }
    res.json(book);
  });

  // Add a new book.
  router.post("/", (req, res) => {
    const result = validateBook(req.body);
    if (result.error) {
      return res.status(400).json({
        error: result.error,
      });
    }
    const book = result.book;
    try {
      const saved = db
        .prepare(
          `
        INSERT INTO books (
          sku, title, author, edition,
          condition_grade, condition_notes,
          price_cents, stock_count
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
        )
        .run(
          book.sku,
          book.title,
          book.author,
          book.edition,
          book.condition_grade,
          book.condition_notes,
          book.price_cents,
          book.add_stock,
        );
      res.status(201).json({
        message: "Book added successfully.",
        id: Number(saved.lastInsertRowid),
      });
    } catch (error) {
      if (isUniqueSkuError(error)) {
        return res.status(409).json({
          error: "This SKU already exists.",
        });
      }
      throw error;
    }
  });

  // Edit an existing book.
  router.put("/:id", (req, res) => {
    const result = validateBook(req.body);
    if (result.error) {
      return res.status(400).json({
        error: result.error,
      });
    }
    const book = result.book;
    try {
      const updated = db
        .prepare(
          `
        UPDATE books SET
          sku = ?,
          title = ?,
          author = ?,
          edition = ?,
          condition_grade = ?,
          condition_notes = ?,
          price_cents = ?,
          stock_count = stock_count + ?,
          updated_at = datetime('now')
        WHERE id = ?
      `,
        )
        .run(
          book.sku,
          book.title,
          book.author,
          book.edition,
          book.condition_grade,
          book.condition_notes,
          book.price_cents,
          book.add_stock,
          req.params.id,
        );
      if (updated.changes === 0) {
        return res.status(404).json({
          error: "Book not found.",
        });
      }
      res.json({
        message: "Book updated successfully.",
      });
    } catch (error) {
      if (isUniqueSkuError(error)) {
        return res.status(409).json({
          error: "This SKU already belongs to another book.",
        });
      }
      throw error;
    }
  });

  // Delete a book.
  router.delete("/:id", (req, res) => {
    try {
      const deleted = db
        .prepare(
          `
        DELETE FROM books WHERE id = ?
      `,
        )
        .run(req.params.id);
      if (deleted.changes === 0) {
        return res.status(404).json({
          error: "Book not found.",
        });
      }
      res.json({
        message: "Book deleted successfully.",
      });
    } catch (error) {
      if (error.code === "ERR_SQLITE_ERROR" && error.message.includes("FOREIGN KEY")) {
        return res.status(409).json({
          error: "This book cannot be deleted because it is on a sale, a purchase order, or a hold.",
        });
      }
      throw error;
    }
  });

  return router;
}
