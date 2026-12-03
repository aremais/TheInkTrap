import express from "express";

export function searchBooks(db, q) {
  const term = `%${q.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
  return db
    .prepare(
      `
      SELECT id, sku, title, author, edition, condition_grade, condition_notes, price_cents, stock_count
      FROM books
      WHERE title LIKE ? ESCAPE '\\'
         OR author LIKE ? ESCAPE '\\'
         OR sku LIKE ? ESCAPE '\\'
      ORDER BY title COLLATE NOCASE
    `,
    )
    .all(term, term, term);
}

export function createSearchRouter(db) {
  const router = express.Router();

  router.get("/", (req, res) => {
    const q = String(req.query.q ?? "").trim().slice(0, 80);
    res.set("Cache-Control", "no-store").json(q ? searchBooks(db, q) : []);
  });

  return router;
}
