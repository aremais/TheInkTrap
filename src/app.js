import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { attachStaff, createAuthRouter, requireManager, requireStaff } from "./auth.js";
import { createCatalogRouter } from "./catalog.js";
import { appStatus } from "./db.js";
import { createEndOfDayRouter } from "./endOfDay.js";
import { createHoldRouter } from "./holds.js";
import { createImportRouter } from "./import.js";
import { createPurchaseOrderRouter, findPurchaseOrder } from "./purchaseOrders.js";
import { createReceiptRouter, findReceipt } from "./receipts.js";
import { createSalesRouter } from "./sales.js";
import { createSearchRouter } from "./search.js";
import { createShopRouter } from "./shop.js";
import { createSupplierRouter } from "./suppliers.js";
import { renderHome } from "./views/home.js";
import { renderPurchaseOrderPage } from "./views/purchaseOrder.js";
import { renderReceiptPage } from "./views/receipt.js";

export function createApp(db) {
  if (!db) {
    throw new Error("createApp requires a database");
  }

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));
  app.use(express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), "../public")));
  app.use(attachStaff(db));
  app.use(createAuthRouter(db));

  app.get("/health", (_req, res) => {
    const status = appStatus(db);
    res
      .status(status.ok ? 200 : 503)
      .set("Cache-Control", "no-store")
      .json({
        ok: status.ok,
        database: status.database,
        app: "the-ink-trap",
      });
  });

  app.get("/staff/receipts/:id", requireStaff, (req, res) => {
    const receipt = findReceipt(db, req.params.id);
    if (!receipt) {
      return res.status(404).set("Cache-Control", "no-store").type("html").send("That receipt is not on file.");
    }
    res.set("Cache-Control", "no-store").type("html").send(renderReceiptPage(receipt));
  });

  app.get("/staff/purchase-orders/:id", requireStaff, requireManager, (req, res) => {
    const order = findPurchaseOrder(db, req.params.id);
    if (!order) {
      return res
        .status(404)
        .set("Cache-Control", "no-store")
        .type("html")
        .send("That purchase order is not on file.");
    }
    res.set("Cache-Control", "no-store").type("html").send(renderPurchaseOrderPage(order));
  });

  app.get("/staff", (req, res) => {
    const status = appStatus(db);
    res
      .status(status.ok ? 200 : 503)
      .set("Cache-Control", "no-store")
      .type("html")
      .send(renderHome({ status, staff: req.staff }));
  });

  app.use(createShopRouter(db));

  app.use("/api", requireStaff);
  app.use("/api/books", requireManager, createCatalogRouter(db));
  app.use("/api/suppliers", requireManager, createSupplierRouter(db));
  app.use("/api/purchase-orders", requireManager, createPurchaseOrderRouter(db));
  app.use("/api/search", createSearchRouter(db));
  app.use("/api/sales", createSalesRouter(db));
  app.use("/api/holds", createHoldRouter(db));
  app.use("/api/receipts", createReceiptRouter(db));
  app.use("/api/import", requireManager, createImportRouter(db));
  app.use("/api/end-of-day", createEndOfDayRouter(db));

  return app;
}
