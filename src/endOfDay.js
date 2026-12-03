import express from "express";

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseDay(value) {
  const date = String(value ?? "").trim();
  const match = DATE.exec(date);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

function dollars(cents) {
  return (Number(cents) / 100).toFixed(2);
}

export function dailySales(db, date) {
  const row = db
    .prepare(
      `
      SELECT
        COUNT(*) AS sale_count,
        COALESCE(SUM(total_cents), 0) AS revenue_cents,
        COALESCE(SUM(CASE WHEN payment_method = 'cash' THEN 1 ELSE 0 END), 0) AS cash_count,
        COALESCE(SUM(CASE WHEN payment_method = 'cash' THEN total_cents ELSE 0 END), 0) AS cash_cents,
        COALESCE(SUM(CASE WHEN payment_method = 'card' THEN 1 ELSE 0 END), 0) AS card_count,
        COALESCE(SUM(CASE WHEN payment_method = 'card' THEN total_cents ELSE 0 END), 0) AS card_cents
      FROM sales
      WHERE status = 'completed'
        AND date(completed_at, 'localtime') = ?
    `,
    )
    .get(date);
  return {
    date,
    sale_count: Number(row.sale_count),
    revenue_cents: Number(row.revenue_cents),
    cash_count: Number(row.cash_count),
    cash_cents: Number(row.cash_cents),
    card_count: Number(row.card_count),
    card_cents: Number(row.card_cents),
  };
}

function salesOn(db, date) {
  return db
    .prepare(
      `
      SELECT id, completed_at, payment_method, subtotal_cents, tax_cents, total_cents
      FROM sales
      WHERE status = 'completed'
        AND date(completed_at, 'localtime') = ?
      ORDER BY completed_at, id
    `,
    )
    .all(date);
}

function chosenDate(db, value) {
  if (value === undefined) {
    return db.prepare("SELECT date('now', 'localtime') AS day").get().day;
  }
  return parseDay(value);
}

function dayCsv(report, sales) {
  const summary = [
    "date,sales,revenue,cash_sales,cash_revenue,card_sales,card_revenue",
    [
      report.date,
      report.sale_count,
      dollars(report.revenue_cents),
      report.cash_count,
      dollars(report.cash_cents),
      report.card_count,
      dollars(report.card_cents),
    ].join(","),
    "",
    "sale_id,completed_at,payment,subtotal,tax,total",
    ...sales.map((sale) =>
      [
        sale.id,
        sale.completed_at,
        sale.payment_method,
        dollars(sale.subtotal_cents),
        dollars(sale.tax_cents),
        dollars(sale.total_cents),
      ].join(","),
    ),
  ];
  return `${summary.join("\n")}\n`;
}

export function createEndOfDayRouter(db) {
  const router = express.Router();

  router.use((req, res, next) => {
    if (req.staff?.role === "manager") return next();
    return res.status(403).set("Cache-Control", "no-store").json({
      error: "Only a manager can close the day.",
    });
  });

  router.get("/", (req, res) => {
    const date = chosenDate(db, req.query.date);
    if (!date) return res.status(400).json({ error: "Choose a date." });
    res.set("Cache-Control", "no-store").json(dailySales(db, date));
  });

  router.get("/export", (req, res) => {
    const date = chosenDate(db, req.query.date);
    if (!date) return res.status(400).json({ error: "Choose a date." });
    const report = dailySales(db, date);
    res
      .status(200)
      .set("Cache-Control", "no-store")
      .set("Content-Type", "text/csv; charset=utf-8")
      .set("Content-Disposition", `attachment; filename="end-of-day-${date}.csv"`)
      .send(dayCsv(report, salesOn(db, date)));
  });

  return router;
}
