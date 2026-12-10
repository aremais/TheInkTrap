import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";
import { migrate, openDatabase } from "../src/db.js";

async function listeningServer() {
  const db = openDatabase(":memory:");
  migrate(db);
  const app = createApp(db);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  return { db, server, url: `http://127.0.0.1:${port}` };
}

test("the shop lists the shelf, a copy, and a search", async () => {
  const { db, server, url } = await listeningServer();
  try {
    const home = await fetch(`${url}/`);
    assert.equal(home.status, 200);
    const html = await home.text();
    assert.match(html, /The Ink Trap/);
    assert.match(html, /Pride and Prejudice/);
    assert.match(html, /\$10\.00/);
    assert.match(html, /href="\/staff"/);

    const austen = await fetch(`${url}/books?q=austen`);
    assert.equal(austen.status, 200);
    const found = await austen.text();
    assert.match(found, /Pride and Prejudice/);
    assert.doesNotMatch(found, /Moby-Dick/);

    const copy = await fetch(`${url}/books/IT-1001`);
    assert.equal(copy.status, 200);
    const detail = await copy.text();
    assert.match(detail, /Jane Austen/);
    assert.match(detail, /Penguin Classics/);
    assert.match(detail, /Fine/);
    assert.match(detail, /\$10\.00/);
    assert.match(detail, /Buy this copy/);
    assert.match(detail, /Hold this copy/);

    const gone = await fetch(`${url}/books/IT-1050`);
    const missingCopy = await gone.text();
    assert.match(missingCopy, /Out of stock/);
    assert.equal(missingCopy.includes("Buy this copy"), false);

    const missing = await fetch(`${url}/books/IT-9999`);
    assert.equal(missing.status, 404);
  } finally {
    server.close();
    db.close();
  }
});
