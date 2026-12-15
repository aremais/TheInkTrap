import { taxOn } from "./sales.js";

const COOKIE = "inktrap_cart";
const MAX_AGE_SECONDS = 14 * 24 * 60 * 60;
const MAX_LINES = 30;

export function readCart(req) {
  const raw = readCookie(req, COOKIE);
  if (!raw) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const merged = new Map();
  for (const line of parsed) {
    const sku = cleanSku(line?.sku);
    const quantity = wholeQuantity(line?.quantity);
    if (!sku || !quantity) continue;
    merged.set(sku, Math.min(99, (merged.get(sku) ?? 0) + quantity));
  }
  return [...merged.entries()].slice(0, MAX_LINES).map(([sku, quantity]) => ({ sku, quantity }));
}

export function countCart(lines) {
  return lines.reduce((sum, line) => sum + line.quantity, 0);
}

export function writeCart(res, req, lines) {
  const payload = JSON.stringify(
    lines.slice(0, MAX_LINES).map((line) => ({ sku: line.sku, quantity: line.quantity })),
  );
  res.append("Set-Cookie", cookieParts(`${COOKIE}=${encodeURIComponent(payload)}`, req, MAX_AGE_SECONDS).join("; "));
}

export function clearCart(res, req) {
  res.append("Set-Cookie", cookieParts(`${COOKIE}=`, req, 0).join("; "));
}

export function setLine(lines, sku, quantity) {
  let found = false;
  const next = [];
  for (const line of lines) {
    if (line.sku !== sku) {
      next.push(line);
      continue;
    }
    found = true;
    if (quantity > 0) next.push({ sku, quantity });
  }
  if (!found && quantity > 0) next.push({ sku, quantity });
  return next;
}

export function parseQuantity(value) {
  const text = String(value ?? "").trim();
  if (!/^\d{1,2}$/.test(text)) return null;
  const quantity = Number(text);
  if (quantity < 1 || quantity > 99) return null;
  return quantity;
}

export function stockMessage(book) {
  if (!book || book.stock_count <= 0) return "That copy is out of stock.";
  if (book.stock_count === 1) return `Only 1 copy of ${book.title} is on the shelf.`;
  return `Only ${book.stock_count} copies of ${book.title} are on the shelf.`;
}

export function loadCart(db, lines) {
  const find = db.prepare(
    `
    SELECT id, sku, title, author, condition_grade, price_cents, stock_count
    FROM books
    WHERE sku = ?
  `,
  );
  const items = [];
  const notices = [];
  for (const line of lines) {
    const book = find.get(line.sku);
    if (!book || book.stock_count < 1) {
      notices.push(book ? `${book.title} is out of stock and left the cart.` : `${line.sku} left the cart.`);
      continue;
    }
    const quantity = Math.min(line.quantity, book.stock_count);
    if (quantity < line.quantity) notices.push(stockMessage(book));
    items.push({
      ...book,
      quantity,
      line_total_cents: book.price_cents * quantity,
    });
  }
  return { items, notices };
}

export function quoteCart(items, shippingCents = 0) {
  const subtotal = items.reduce((sum, item) => sum + item.price_cents * item.quantity, 0);
  const shipping = shippingCents;
  const tax = taxOn(subtotal);
  return {
    subtotal,
    shipping,
    tax,
    total: subtotal + shipping + tax,
  };
}

function cleanSku(value) {
  const sku = String(value ?? "").trim();
  if (!sku || sku.length > 40 || /[\r\n\t]/.test(sku)) return "";
  return sku;
}

function wholeQuantity(value) {
  const quantity = Number(value);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) return 0;
  return quantity;
}

function cookieParts(pair, req, maxAge) {
  const parts = [pair, "HttpOnly", "SameSite=Lax", "Path=/", `Max-Age=${maxAge}`];
  if (req.secure) parts.push("Secure");
  return parts;
}

function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return "";
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq === -1 || trimmed.slice(0, eq) !== name) continue;
    try {
      return decodeURIComponent(trimmed.slice(eq + 1));
    } catch {
      return "";
    }
  }
  return "";
}
