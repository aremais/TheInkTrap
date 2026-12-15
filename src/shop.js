import express from "express";
import { clearCart, countCart, loadCart, parseQuantity, readCart, setLine, stockMessage, writeCart } from "./cart.js";
import { appStatus } from "./db.js";
import { placeHold } from "./holds.js";
import { placeCheckout } from "./orders.js";
import { searchBooks } from "./search.js";
import {
  renderBook,
  renderCart,
  renderCatalog,
  renderCheckout,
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
    if (!status.ok) return unavailable(res, req);
    const books = selectBooks(db);
    const featured = FEATURED.map((sku) => books.find((book) => book.sku === sku)).filter(Boolean);
    page(res, 200, renderShopHome(featured, books, badge(req)));
  });

  router.get("/press", (req, res) => {
    const status = appStatus(db);
    if (!status.ok) return unavailable(res, req);
    page(res, 200, renderPress({ cartCount: badge(req) }));
  });

  router.get("/books", (req, res) => {
    const status = appStatus(db);
    if (!status.ok) return unavailable(res, req);
    const q = String(req.query.q ?? "").trim().slice(0, 80);
    const grade = String(req.query.grade ?? "").trim();
    const sort = String(req.query.sort ?? "").trim();
    let books = q ? searchBooks(db, q) : selectBooks(db);
    if (grade) books = books.filter((book) => book.condition_grade === grade);
    books = sortBooks(books, sort);
    page(res, 200, renderCatalog(books, q, "", { grade, sort, cartCount: badge(req) }));
  });

  router.get("/books/:sku", (req, res) => {
    const status = appStatus(db);
    if (!status.ok) return unavailable(res, req);
    const book = findBook(db, req.params.sku);
    if (!book) return page(res, 404, renderMissing({ cartCount: badge(req) }));
    const related = relatedBooks(selectBooks(db), book);
    page(res, 200, renderBook(book, { related, cartCount: badge(req) }));
  });

  router.get("/cart", (req, res) => {
    const status = appStatus(db);
    if (!status.ok) return unavailable(res, req);
    const loaded = syncCart(req, res, db);
    const error = String(req.query.error ?? "").trim().slice(0, 200);
    page(
      res,
      200,
      renderCart({
        items: loaded.items,
        notices: loaded.notices,
        error,
        cartCount: countCart(loaded.items),
      }),
    );
  });

  router.post("/cart", (req, res) => {
    const status = appStatus(db);
    if (!status.ok) return unavailable(res, req);
    const intent = String(req.body?.intent ?? "add").trim();
    const sku = String(req.body?.sku ?? "").trim();
    const lines = readCart(req);

    if (intent === "remove" || (intent === "set" && String(req.body?.quantity ?? "").trim() === "0")) {
      if (!sku) return page(res, 404, renderMissing({ cartCount: badge(req) }));
      writeCart(res, req, setLine(lines, sku, 0));
      return res.redirect(303, "/cart");
    }

    const book = sku ? findBook(db, sku) : null;
    if (!book) return page(res, 404, renderMissing({ cartCount: badge(req) }));

    if (intent === "set") {
      const quantity = parseQuantity(req.body?.quantity);
      if (!quantity) return res.redirect(303, `/cart?error=${encodeURIComponent("Enter a quantity.")}`);
      if (quantity > book.stock_count) {
        return res.redirect(303, `/cart?error=${encodeURIComponent(stockMessage(book))}`);
      }
      writeCart(res, req, setLine(lines, book.sku, quantity));
      return res.redirect(303, "/cart");
    }

    const quantity = parseQuantity(req.body?.quantity);
    const related = relatedBooks(selectBooks(db), book);
    if (!quantity) {
      return page(res, 400, renderBook(book, { error: "Enter a quantity.", related, cartCount: badge(req) }));
    }
    const current = lines.find((line) => line.sku === book.sku)?.quantity ?? 0;
    if (book.stock_count < 1 || current + quantity > book.stock_count) {
      return page(
        res,
        409,
        renderBook(book, {
          error: stockMessage(book),
          related,
          cartCount: badge(req),
        }),
      );
    }
    writeCart(res, req, setLine(lines, book.sku, current + quantity));
    return res.redirect(303, "/cart");
  });

  router.get("/checkout", (req, res) => {
    const status = appStatus(db);
    if (!status.ok) return unavailable(res, req);
    const loaded = syncCart(req, res, db);
    const error = loaded.notices.join(" ");
    page(
      res,
      200,
      renderCheckout({
        items: loaded.items,
        error,
        cartCount: countCart(loaded.items),
      }),
    );
  });

  router.post("/checkout", async (req, res) => {
    const status = appStatus(db);
    if (!status.ok) return unavailable(res, req);
    const lines = readCart(req);
    const result = await placeCheckout(db, lines, req.body ?? {});
    if (result.ok) {
      clearCart(res, req);
      return page(res, 201, renderPurchaseConfirmation({ ...result, cartCount: 0 }));
    }
    const loaded = loadCart(db, lines);
    page(
      res,
      result.status,
      renderCheckout({
        items: loaded.items,
        error: result.error,
        values: result.values,
        cartCount: countCart(loaded.items),
      }),
    );
  });

  router.post("/holds", (req, res) => {
    const status = appStatus(db);
    if (!status.ok) return unavailable(res, req);
    const result = placeHold(db, req.body ?? {});
    if (result.ok) {
      return page(res, 201, renderHoldConfirmation({ ...result, cartCount: badge(req) }));
    }
    if (!result.book) {
      return page(res, result.status, renderCatalog([], "", result.error, { cartCount: badge(req) }));
    }
    page(
      res,
      result.status,
      renderBook(result.book, { error: result.error, values: result.values, cartCount: badge(req) }),
    );
  });

  return router;
}

function syncCart(req, res, db) {
  const loaded = loadCart(db, readCart(req));
  writeCart(
    res,
    req,
    loaded.items.map((item) => ({ sku: item.sku, quantity: item.quantity })),
  );
  return loaded;
}

function badge(req) {
  return countCart(readCart(req));
}

function page(res, status, html) {
  res.status(status).set("Cache-Control", "no-store").type("html").send(html);
}

function unavailable(res, req) {
  page(res, 503, renderUnavailable({ cartCount: badge(req) }));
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
