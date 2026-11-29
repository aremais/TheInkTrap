import express from "express";
import { appStatus } from "./db.js";
import { renderBook, renderCatalog, renderShopHome, renderUnavailable } from "./views/shop.js";

const FEATURED = ["IT-1001", "IT-1009", "IT-1007", "IT-1018", "IT-1020", "IT-1034"];

export function createShopRouter(db) {
  const router = express.Router();

  router.get("/", (req, res) => {
    const status = appStatus(db);
    if (!status.ok) {
      return res.status(503).set("Cache-Control", "no-store").type("html").send(renderUnavailable());
    }
    const books = selectBooks(db);
    const featured = FEATURED.map((sku) => books.find((book) => book.sku === sku)).filter(Boolean);
    res.set("Cache-Control", "no-store").type("html").send(renderShopHome(featured, books.length));
  });

  router.get("/books", (req, res) => {
    const status = appStatus(db);
    if (!status.ok) {
      return res.status(503).set("Cache-Control", "no-store").type("html").send(renderUnavailable());
    }
    const q = String(req.query.q ?? "").trim().slice(0, 80);
    const books = q ? searchBooks(db, q) : selectBooks(db);
    res.set("Cache-Control", "no-store").type("html").send(renderCatalog(books, q));
  });

  router.get("/books/:sku", (req, res) => {
    const status = appStatus(db);
    if (!status.ok) {
      return res.status(503).set("Cache-Control", "no-store").type("html").send(renderUnavailable());
    }
    const book = findBook(db, req.params.sku);
    if (!book) {
      return res
        .status(404)
        .set("Cache-Control", "no-store")
        .type("html")
        .send(renderCatalog([], "", "That copy is not on the shelf."));
    }
    res.set("Cache-Control", "no-store").type("html").send(renderBook(book));
  });

  return router;
}

function selectBooks(db) {
  return db
    .prepare(
      `
      SELECT sku, title, author, edition, condition_grade, condition_notes, price_cents, stock_count
      FROM books
      ORDER BY title COLLATE NOCASE
    `,
    )
    .all();
}

function searchBooks(db, q) {
  const term = `%${q.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
  return db
    .prepare(
      `
      SELECT sku, title, author, edition, condition_grade, condition_notes, price_cents, stock_count
      FROM books
      WHERE title LIKE ? ESCAPE '\\'
         OR author LIKE ? ESCAPE '\\'
         OR sku LIKE ? ESCAPE '\\'
      ORDER BY title COLLATE NOCASE
    `,
    )
    .all(term, term, term);
}

function findBook(db, sku) {
  return db
    .prepare(
      `
      SELECT sku, title, author, edition, condition_grade, condition_notes, price_cents, stock_count
      FROM books
      WHERE sku = ?
    `,
    )
    .get(sku);
}
