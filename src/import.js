import fs from "node:fs";
import path from "node:path";
import express from "express";
import { GRADES, toCents } from "./catalog.js";

const COLUMNS = [
  "sku",
  "title",
  "author",
  "edition",
  "condition_grade",
  "condition_notes",
  "price",
  "stock",
];
const MAX_BYTES = 1_000_000;
const MAX_ROWS = 1000;
const SAMPLE_PATH = path.join(import.meta.dirname, "..", "data", "logbook-sample.csv");

const TEMPLATE = `${COLUMNS.join(",")}
`;

export function createImportRouter(db) {
  const router = express.Router();

  router.get("/template", (_req, res) => {
    sendCsv(res, "ink-trap-books.csv", TEMPLATE);
  });

  router.get("/sample", (_req, res) => {
    sendCsv(res, "logbook-sample.csv", fs.readFileSync(SAMPLE_PATH, "utf8"));
  });

  router.post("/", async (req, res) => {
    try {
      const csv = await readUpload(req);
      res.set("Cache-Control", "no-store").json(importCsv(db, csv));
    } catch (error) {
      if (!error.status || error.status >= 500) throw error;
      res.status(error.status).set("Cache-Control", "no-store").json({ error: error.message });
    }
  });

  return router;
}

export function importCsv(db, text) {
  const table = parseCsv(String(text ?? ""));
  if (table.length === 0) fail(400, "The CSV has no rows.");

  const header = table[0].map((cell) => cell.trim().toLowerCase());
  const missing = COLUMNS.filter((name) => !header.includes(name));
  if (missing.length) fail(400, `The CSV is missing ${missing.join(", ")}.`);
  if (new Set(header).size !== header.length) fail(400, "The CSV repeats a column name.");

  const dataRows = table.slice(1);
  const filled = dataRows.filter((row) => row.some((cell) => String(cell).trim() !== ""));
  if (filled.length === 0) fail(400, "The CSV has no rows.");
  if (filled.length > MAX_ROWS) fail(400, "The CSV has too many rows.");

  const index = Object.fromEntries(COLUMNS.map((name) => [name, header.indexOf(name)]));
  const existing = new Set(db.prepare("SELECT sku FROM books").all().map((row) => row.sku.toLowerCase()));
  const accepted = new Set();
  const pending = [];
  const errors = [];

  dataRows.forEach((cells, position) => {
    const fileRow = position + 2;
    if (cells.every((cell) => String(cell).trim() === "")) return;
    const value = (name) => String(cells[index[name]] ?? "").trim();
    const sku = value("sku");
    const book = {
      sku,
      title: value("title"),
      author: value("author"),
      edition: value("edition"),
      condition_grade: value("condition_grade"),
      condition_notes: value("condition_notes"),
    };
    const required = [
      ["sku", "SKU is required."],
      ["title", "Title is required."],
      ["author", "Author is required."],
      ["edition", "Edition is required."],
    ];
    const blank = required.find(([field]) => !book[field]);
    if (blank) {
      errors.push({ row: fileRow, sku, error: blank[1] });
      return;
    }
    if (!GRADES.includes(book.condition_grade)) {
      errors.push({ row: fileRow, sku, error: "Please select a valid condition grade." });
      return;
    }
    const price_cents = toCents(value("price"));
    if (price_cents === null) {
      errors.push({ row: fileRow, sku, error: "Please enter a valid price." });
      return;
    }
    const stock = readStock(value("stock"));
    if (stock === null) {
      errors.push({ row: fileRow, sku, error: "Stock must be a whole number, zero or more." });
      return;
    }

    const key = sku.toLowerCase();
    if (accepted.has(key)) {
      errors.push({ row: fileRow, sku, error: "This SKU is repeated in the file." });
      return;
    }
    if (existing.has(key)) {
      errors.push({ row: fileRow, sku, error: "This SKU already exists." });
      return;
    }
    accepted.add(key);
    pending.push({ ...book, price_cents, stock_count: stock });
  });

  const insert = db.prepare(
    `
    INSERT INTO books (
      sku, title, author, edition, condition_grade, condition_notes, price_cents, stock_count
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `,
  );
  const saved = [];
  db.exec("BEGIN");
  try {
    for (const book of pending) {
      const result = insert.run(
        book.sku,
        book.title,
        book.author,
        book.edition,
        book.condition_grade,
        book.condition_notes,
        book.price_cents,
        book.stock_count,
      );
      saved.push({ id: Number(result.lastInsertRowid), sku: book.sku });
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  return {
    imported: saved.length,
    skipped: errors.length,
    books: saved,
    errors,
    report: errorReport(errors),
  };
}

function errorReport(errors) {
  const lines = [["row", "sku", "error"], ...errors.map((item) => [item.row, item.sku, item.error])];
  return `${lines.map((line) => line.map(csvField).join(",")).join("\n")}\n`;
}

function csvField(value) {
  const text = String(value ?? "");
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

function readStock(value) {
  if (value === "") return 0;
  if (!/^\d+$/.test(value)) return null;
  const stock = Number(value);
  return Number.isSafeInteger(stock) ? stock : null;
}

function parseCsv(text) {
  const src = text.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n").replaceAll("\r", "\n");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < src.length; i += 1) {
    const char = src[i];
    if (inQuotes) {
      if (char === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      continue;
    }
    if (char === ",") {
      row.push(field);
      field = "";
      continue;
    }
    if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      continue;
    }
    field += char;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function readUpload(req) {
  const type = String(req.headers["content-type"] || "");
  return readRaw(req).then((buffer) => {
    if (buffer.length === 0) fail(400, "Choose a CSV file.");
    if (type.includes("multipart/form-data")) return csvFromMultipart(buffer, type);
    if (type.includes("csv") || type.startsWith("text/plain")) return buffer.toString("utf8");
    fail(400, "Upload a CSV file.");
  });
}

function readRaw(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    req.on("data", (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BYTES) {
        settled = true;
        reject(Object.assign(new Error("The CSV file is too large."), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!settled) resolve(Buffer.concat(chunks));
    });
    req.on("error", (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
  });
}

function csvFromMultipart(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  if (!match) fail(400, "Choose a CSV file.");
  const boundary = match[1] || match[2].trim();
  const parts = buffer.toString("utf8").split(`--${boundary}`);
  for (const part of parts) {
    let chunk = part;
    if (chunk.startsWith("\r\n")) chunk = chunk.slice(2);
    else if (chunk.startsWith("\n")) chunk = chunk.slice(1);
    if (!chunk || chunk.startsWith("--")) continue;
    const splitAt = chunk.indexOf("\r\n\r\n");
    const alt = chunk.indexOf("\n\n");
    const split = splitAt === -1 ? alt : splitAt;
    if (split === -1) continue;
    const head = chunk.slice(0, split);
    if (!/name="file"/i.test(head) && !/filename=/i.test(head)) continue;
    const sep = splitAt === -1 ? 2 : 4;
    let body = chunk.slice(split + sep);
    if (body.endsWith("\r\n")) body = body.slice(0, -2);
    else if (body.endsWith("\n")) body = body.slice(0, -1);
    return body;
  }
  fail(400, "Choose a CSV file.");
}

function sendCsv(res, filename, body) {
  res
    .status(200)
    .set("Cache-Control", "no-store")
    .set("Content-Type", "text/csv; charset=utf-8")
    .set("Content-Disposition", `attachment; filename="${filename}"`)
    .send(body);
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
