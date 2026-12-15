import express from "express";
import { appStatus } from "./db.js";
import { searchBooks } from "./search.js";
import { placeHold } from "./holds.js";
import { placePurchase } from "./orders.js";
import {
  renderBook,
  renderCatalog,
  renderHoldConfirmation,
  renderMissing,
  renderPress,
  renderPurchaseConfirmation,
  renderShopHome,
  renderUnavailable,
} from "./views/shop.js";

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
    res.set("Cache-Control", "no-store").type("html").send(renderShopHome(featured, books));
  });

  router.get("/press", (req, res) => {
    const status = appStatus(db);
    if (!status.ok) {
      return res.status(503).set("Cache-Control", "no-store").type("html").send(renderUnavailable());
    }
    res.set("Cache-Control", "no-store").type("html").send(renderPress());
  });

  router.get("/books", (req, res) => {
    const status = appStatus(db);
    if (!status.ok) {
      return res.status(503).set("Cache-Control", "no-store").type("html").send(renderUnavailable());
    }
    const q = String(req.query.q ?? "").trim().slice(0, 80);
    const grade = String(req.query.grade ?? "").trim();
    const sort = String(req.query.sort ?? "").trim();
    let books = q ? searchBooks(db, q) : selectBooks(db);
    if (grade) books = books.filter((book) => book.condition_grade === grade);
    books = sortBooks(books, sort);
    res.set("Cache-Control", "no-store").type("html").send(renderCatalog(books, q, "", { grade, sort }));
  });

  router.get("/books/:sku", (req, res) => {
    const status = appStatus(db);
    if (!status.ok) {
      return res.status(503).set("Cache-Control", "no-store").type("html").send(renderUnavailable());
    }
    const book = findBook(db, req.params.sku);
    if (!book) {
      return res.status(404).set("Cache-Control", "no-store").type("html").send(renderMissing());
    }
    const related = relatedBooks(selectBooks(db), book);
    res.set("Cache-Control", "no-store").type("html").send(renderBook(book, { related }));
  });

  router.post("/orders", async (req, res) => {
    const status = appStatus(db);
    if (!status.ok) {
      return res.status(503).set("Cache-Control", "no-store").type("html").send(renderUnavailable());
    }
    const result = await placePurchase(db, req.body ?? {});
    if (result.ok) {
      return res
        .status(201)
        .set("Cache-Control", "no-store")
        .type("html")
        .send(renderPurchaseConfirmation(result));
    }
    if (!result.book) {
      return res
        .status(result.status)
        .set("Cache-Control", "no-store")
        .type("html")
        .send(renderCatalog([], "", result.error));
    }
    const related = relatedBooks(selectBooks(db), result.book);
    return res
      .status(result.status)
      .set("Cache-Control", "no-store")
      .type("html")
      .send(renderBook(result.book, { error: result.error, values: result.values, action: "buy", related }));
  });

  router.post("/holds", (req, res) => {
    const status = appStatus(db);
    if (!status.ok) {
      return res.status(503).set("Cache-Control", "no-store").type("html").send(renderUnavailable());
    }
    const result = placeHold(db, req.body ?? {});
    if (result.ok) {
      return res
        .status(201)
        .set("Cache-Control", "no-store")
        .type("html")
        .send(renderHoldConfirmation(result));
    }
    if (!result.book) {
      return res
        .status(result.status)
        .set("Cache-Control", "no-store")
        .type("html")
        .send(renderCatalog([], "", result.error));
    }
    return res
      .status(result.status)
      .set("Cache-Control", "no-store")
      .type("html")
      .send(renderBook(result.book, { error: result.error, values: result.values }));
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

function sortBooks(books, sort) {
  const list = [...books];
  if (sort === "price-asc") list.sort((a, b) => a.price_cents - b.price_cents || a.title.localeCompare(b.title));
  if (sort === "price-desc") list.sort((a, b) => b.price_cents - a.price_cents || a.title.localeCompare(b.title));
  if (sort === "title") list.sort((a, b) => a.title.localeCompare(b.title));
  return list;
}

function relatedBooks(books, book) {
  const sameAuthor = books.filter((item) => item.sku !== book.sku && item.author === book.author);
  const others = books.filter(
    (item) => item.sku !== book.sku && item.author !== book.author && item.stock_count > 0,
  );
  return [...sameAuthor, ...others].slice(0, 4);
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
