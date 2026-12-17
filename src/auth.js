import { createHash, randomBytes } from "node:crypto";
import express from "express";
import { appStatus } from "./db.js";
import { hashPassword, verifyPassword } from "./passwords.js";
import { renderHome } from "./views/home.js";

const COOKIE = "inktrap_sid";
const MAX_AGE_SECONDS = 12 * 60 * 60;
const DUMMY_HASH = hashPassword("inktrap-session-dummy");

export const DEMO_STAFF = [
  {
    name: "Shop Manager",
    username: "manager",
    role: "manager",
    password: "inktrap-manager",
  },
  {
    name: "Front Counter",
    username: "cashier",
    role: "cashier",
    password: "inktrap-cashier",
  },
];

export function ensureDemoStaff(db) {
  const find = db.prepare("SELECT id, password_hash FROM staff WHERE username = ?");
  const insert = db.prepare(
    "INSERT INTO staff (name, username, role, password_hash) VALUES (?, ?, ?, ?)",
  );
  const fillHash = db.prepare(
    "UPDATE staff SET password_hash = ? WHERE id = ? AND password_hash IS NULL",
  );

  for (const member of DEMO_STAFF) {
    const existing = find.get(member.username);
    if (!existing) {
      insert.run(member.name, member.username, member.role, hashPassword(member.password));
      continue;
    }
    if (!existing.password_hash) {
      fillHash.run(hashPassword(member.password), existing.id);
    }
  }
}

export function attachStaff(db) {
  return (req, _res, next) => {
    req.staff = null;
    const token = readCookie(req, COOKIE);
    if (!token) return next();

    try {
      const row = db
        .prepare(
          `
          SELECT staff.id, staff.name, staff.username, staff.role
          FROM sessions
          JOIN staff ON staff.id = sessions.staff_id
          WHERE sessions.token_hash = ?
            AND sessions.expires_at > datetime('now')
        `,
        )
        .get(hashToken(token));
      if (row) {
        req.staff = {
          id: row.id,
          name: row.name,
          username: row.username,
          role: row.role,
        };
      }
    } catch (error) {
      if (!isMissingTable(error)) throw error;
    }
    next();
  };
}

export function requireStaff(req, res, next) {
  if (req.staff) return next();
  res.set("Cache-Control", "no-store");
  const path = req.originalUrl || req.url || "";
  if (path.startsWith("/api")) {
    return res.status(401).json({ error: "Please sign in." });
  }
  return res.redirect(303, "/staff");
}

export function requireManager(req, res, next) {
  if (req.staff?.role === "manager") return next();
  return res.status(403).set("Cache-Control", "no-store").json({
    error: "Only a manager can do that.",
  });
}

/** Check a manager password without creating or replacing a session. */
export function verifyManagerPassword(db, username, password) {
  const name = String(username ?? "").trim();
  const pass = String(password ?? "");
  if (!name || !pass || name.length > 80 || pass.length > 200) {
    verifyPassword(pass || "x", DUMMY_HASH);
    return { ok: false, error: "Enter the manager username and password." };
  }

  const staff = db
    .prepare(
      `
      SELECT id, name, username, role, password_hash
      FROM staff
      WHERE username = ?
    `,
    )
    .get(name);

  const hash = staff?.password_hash || DUMMY_HASH;
  const accepted =
    verifyPassword(pass, hash) && Boolean(staff?.password_hash) && staff?.role === "manager";
  if (!accepted) {
    return { ok: false, error: "That manager username or password is not correct." };
  }
  return {
    ok: true,
    manager: { id: staff.id, name: staff.name, username: staff.username, role: staff.role },
  };
}

export function createAuthRouter(db) {
  const router = express.Router();

  router.post("/sign-in", (req, res) => {
    const status = appStatus(db);
    if (!status.ok) {
      return res
        .status(503)
        .set("Cache-Control", "no-store")
        .type("html")
        .send(renderHome({ status }));
    }

    const body = req.body ?? {};
    const username = String(body.username ?? "").trim();
    const password = String(body.password ?? "");
    if (!username || !password) {
      return sendSignIn(res, 400, {
        status,
        error: "Enter a username and a password.",
        username: username.slice(0, 80),
      });
    }
    if (username.length > 80 || password.length > 200) {
      return sendSignIn(res, 401, {
        status,
        error: "The username or password is not correct.",
        username: username.slice(0, 80),
      });
    }

    const staff = db
      .prepare(
        `
        SELECT id, name, username, role, password_hash
        FROM staff
        WHERE username = ?
      `,
      )
      .get(username);

    const hash = staff?.password_hash || DUMMY_HASH;
    const accepted = verifyPassword(password, hash) && Boolean(staff?.password_hash);
    if (!accepted) {
      return sendSignIn(res, 401, {
        status,
        error: "The username or password is not correct.",
        username,
      });
    }

    db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();
    destroySession(db, readCookie(req, COOKIE));
    writeSessionCookie(res, req, createSession(db, staff.id));
    return res.redirect(303, "/staff");
  });

  router.post("/sign-out", (req, res) => {
    destroySession(db, readCookie(req, COOKIE));
    clearSessionCookie(res, req);
    return res.redirect(303, "/staff");
  });

  return router;
}

function sendSignIn(res, statusCode, page) {
  return res.status(statusCode).set("Cache-Control", "no-store").type("html").send(renderHome(page));
}

function createSession(db, staffId) {
  const token = randomBytes(32).toString("base64url");
  db.prepare(
    `
      INSERT INTO sessions (staff_id, token_hash, expires_at)
      VALUES (?, ?, datetime('now', '+12 hours'))
    `,
  ).run(staffId, hashToken(token));
  return token;
}

function destroySession(db, token) {
  if (!token) return;
  try {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  } catch (error) {
    if (!isMissingTable(error)) throw error;
  }
}

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function writeSessionCookie(res, req, token) {
  res.setHeader("Set-Cookie", cookieParts(`${COOKIE}=${encodeURIComponent(token)}`, req, MAX_AGE_SECONDS).join("; "));
}

function clearSessionCookie(res, req) {
  res.setHeader("Set-Cookie", cookieParts(`${COOKIE}=`, req, 0).join("; "));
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

function isMissingTable(error) {
  return error?.code === "ERR_SQLITE_ERROR" && /no such table/i.test(error.message ?? "");
}
