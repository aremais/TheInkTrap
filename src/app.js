import express from "express";
import { attachStaff, createAuthRouter, requireStaff } from "./auth.js";
import { createCatalogRouter } from "./catalog.js";
import { appStatus } from "./db.js";
import { createShopRouter } from "./shop.js";
import { renderHome } from "./views/home.js";

export function createApp(db) {
  if (!db) {
    throw new Error("createApp requires a database");
  }

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));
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
  app.use("/api/books", createCatalogRouter(db));

  return app;
}
