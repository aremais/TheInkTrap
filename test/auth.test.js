import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { DEMO_STAFF, ensureDemoStaff } from "../src/auth.js";
import { createApp } from "../src/app.js";
import { migrate, openDatabase } from "../src/db.js";
import { verifyPassword } from "../src/passwords.js";

async function listeningServer() {
  const db = openDatabase(":memory:");
  migrate(db);
  ensureDemoStaff(db);
  const app = createApp(db);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  return { db, server, url: `http://127.0.0.1:${port}` };
}

function cookieHeader(response) {
  return response.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
}

function signIn(url, username, password) {
  return fetch(`${url}/sign-in`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username, password }),
  });
}

test("demo passwords are stored as scrypt hashes", () => {
  const db = openDatabase(":memory:");
  migrate(db);
  try {
    ensureDemoStaff(db);
    for (const member of DEMO_STAFF) {
      const row = db.prepare("SELECT password_hash FROM staff WHERE username = ?").get(member.username);
      assert.match(row.password_hash, /^scrypt\$/);
      assert.equal(row.password_hash.includes(member.password), false);
      assert.equal(verifyPassword(member.password, row.password_hash), true);
      assert.equal(verifyPassword("wrong-password", row.password_hash), false);
    }
    const again = db.prepare("SELECT COUNT(*) AS n FROM staff").get();
    ensureDemoStaff(db);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM staff").get().n, again.n);
  } finally {
    db.close();
  }
});

test("sign-in starts a session and sign-out ends it", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const locked = await fetch(`${url}/api/books`);
    assert.equal(locked.status, 401);
    assert.deepEqual(await locked.json(), { error: "Please sign in." });

    const home = await fetch(`${url}/staff`);
    assert.equal(home.status, 200);
    const signedOut = await home.text();
    assert.match(signedOut, /Sign in/);
    assert.match(signedOut, /action="\/sign-in"/);
    assert.match(signedOut, /Database connected/);

    const manager = DEMO_STAFF[0];
    const signedIn = await signIn(url, manager.username.toUpperCase(), manager.password);
    assert.equal(signedIn.status, 303);
    assert.equal(signedIn.headers.get("location"), "/staff");
    const setCookie = signedIn.headers.getSetCookie()[0];
    const attributes = setCookie.split(";").slice(1).map((part) => part.trim());
    assert.match(setCookie, /^inktrap_sid=/);
    assert.ok(attributes.includes("HttpOnly"));
    assert.ok(attributes.includes("SameSite=Lax"));
    assert.equal(attributes.includes("Secure"), false);
    const cookie = cookieHeader(signedIn);

    const desk = await fetch(`${url}/staff`, { headers: { cookie } });
    const deskHtml = await desk.text();
    assert.match(deskHtml, /Shop Manager/);
    assert.match(deskHtml, /Signed in as manager/);
    assert.match(deskHtml, /action="\/sign-out"/);
    assert.doesNotMatch(deskHtml, new RegExp(manager.password));

    const books = await fetch(`${url}/api/books`, { headers: { cookie } });
    assert.equal(books.status, 200);
    assert.equal((await books.json()).length, 50);

    const health = await fetch(`${url}/health`);
    assert.equal(health.status, 200);

    const signedOutResponse = await fetch(`${url}/sign-out`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie },
    });
    assert.equal(signedOutResponse.status, 303);
    const after = await fetch(`${url}/api/books`, { headers: { cookie } });
    assert.equal(after.status, 401);

    const cashier = DEMO_STAFF[1];
    const cashierIn = await signIn(url, ` ${cashier.username} `, cashier.password);
    assert.equal(cashierIn.status, 303);
    const cashierDesk = await fetch(`${url}/staff`, { headers: { cookie: cookieHeader(cashierIn) } });
    assert.match(await cashierDesk.text(), /Front Counter/);
  } finally {
    server.close();
    db.close();
  }
});

test("a wrong password, an unknown user, and an expired session stay signed out", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const manager = DEMO_STAFF[0];
    const wrong = await signIn(url, manager.username, "not-the-password");
    const unknown = await signIn(url, "nobody", "not-the-password");
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    const wrongHtml = await wrong.text();
    const unknownHtml = await unknown.text();
    assert.match(wrongHtml, /The username or password is not correct/);
    assert.match(unknownHtml, /The username or password is not correct/);
    assert.equal(wrong.headers.getSetCookie().length, 0);
    assert.equal(unknown.headers.getSetCookie().length, 0);
    assert.equal(wrongHtml.includes("<script>"), false);

    const injected = await signIn(url, "<script>", "nope");
    const injectedHtml = await injected.text();
    assert.equal(injectedHtml.includes("<script>"), false);
    assert.match(injectedHtml, /&lt;script&gt;/);

    const blank = await signIn(url, "", "");
    assert.equal(blank.status, 400);
    assert.match(await blank.text(), /Enter a username and a password/);

    const signedIn = await signIn(url, manager.username, manager.password);
    const cookie = cookieHeader(signedIn);
    db.prepare("UPDATE sessions SET expires_at = datetime('now', '-1 minute')").run();
    const expired = await fetch(`${url}/api/books`, { headers: { cookie } });
    assert.equal(expired.status, 401);

    const stored = db.prepare("SELECT token_hash FROM sessions").get();
    const token = decodeURIComponent(cookie.split("=")[1]);
    assert.match(stored.token_hash, /^[a-f0-9]{64}$/);
    assert.notEqual(stored.token_hash, token);
  } finally {
    server.close();
    db.close();
  }
});
