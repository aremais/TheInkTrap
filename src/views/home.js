function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function signInForm(error, username) {
  const alert = error ? `<p class="form-error" role="alert">${escapeHtml(error)}</p>` : "";
  return `<form class="sign-in" method="post" action="/sign-in">
            ${alert}
            <label>
              Username
              <input name="username" autocomplete="username" spellcheck="false" required maxlength="80" value="${escapeHtml(username)}" />
            </label>
            <label>
              Password
              <input name="password" type="password" autocomplete="current-password" required maxlength="200" />
            </label>
            <button type="submit">Sign in</button>
          </form>`;
}

function signOutForm() {
  return `<form class="sign-out" method="post" action="/sign-out">
            <button type="submit">Sign out</button>
          </form>`;
}

function frame(title, body, { live = false, wide = false } = {}) {
  const kind = `${live ? "frame live" : "frame later"}${wide ? " wide" : ""}`;
  return `<section class="${kind}">
            <h2>${escapeHtml(title)}</h2>
            ${body}
          </section>`;
}

function catalogScreen(staff) {
  if (!staff) {
    return frame("Catalog", `<p>Title, author, SKU, edition, condition, notes, price.</p><p class="mark">Sign in to open</p>`);
  }

  return frame(
    "Catalog",
    `<p id="catalog-msg" class="form-error" role="status"></p>
     <form id="catalog-form" class="catalog-form">
       <input type="hidden" name="id" id="book-id" />
       <div class="grid-2">
         <label>Title <input name="title" id="book-title" required /></label>
         <label>Author <input name="author" id="book-author" required /></label>
         <label>SKU <input name="sku" id="book-sku" placeholder="IT-1051" required /></label>
         <label>Edition <input name="edition" id="book-edition" placeholder="1st Paperback" required /></label>
         <label>Condition
           <select name="condition_grade" id="book-grade" required>
             <option value="Fine">Fine</option>
             <option value="Very Good">Very Good</option>
             <option value="Good" selected>Good</option>
             <option value="Fair">Fair</option>
             <option value="Poor">Poor</option>
           </select>
         </label>
         <label>Price ($) <input name="price" id="book-price" placeholder="12.50" required /></label>
       </div>
       <label>Condition Notes <input name="condition_notes" id="book-notes" /></label>
       <div class="grid-2">
         <button type="submit" id="catalog-submit">Add Book</button>
         <button type="button" id="catalog-cancel" hidden>Cancel Edit</button>
       </div>
     </form>
     <div id="catalog-list" class="catalog-list"><p>Loading books...</p></div>`,
    { live: true, wide: true }
  );
}

function laterFrames(staff) {
  const screens = [
    ["Search", "Title, author, or SKU. Stock on each hit."],
    ["Import", "CSV template, then validate and save. Manager only."],
    ["Sale", "Lines, tax, and total."],
    ["Payment", "Cash with change due, or card."],
    ["Stock", "A completed sale reduces the count."],
  ];
  return [
    catalogScreen(staff),
    ...screens.map(([title, note]) => frame(title, `<p>${escapeHtml(note)}</p><p class="mark">Screen not drawn</p>`)),
  ].join("");
}

export function renderHome({ status, staff = null, error = "", username = "" }) {
  const connected = status.ok;
  const session = !connected
    ? "Database unavailable. The app process is up, and the database file did not respond."
    : staff
      ? `${escapeHtml(staff.name)}. Signed in as ${escapeHtml(staff.username)}.`
      : "Database connected. Sign in to open the catalog and sales.";

  const signFrame = !connected
    ? frame("Database", `<p>${escapeHtml(session)}</p>`, { live: true })
    : staff
      ? frame("Signed in", `<p>${session}</p>${signOutForm()}`, { live: true })
      : frame("Sign in.", `<p>${escapeHtml(session)}</p>${signInForm(error, username)}`, { live: true });

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>The Ink Trap — Staff</title>
    <meta name="robots" content="noindex" />
    <style>
      :root {
        --line: #222;
        --muted: #555;
        --paper: #fff;
        --board: #ececec;
      }

      * { box-sizing: border-box; }

      body {
        margin: 0;
        background: var(--board);
        color: var(--line);
        font-family: "Segoe UI", Candara, sans-serif;
        font-size: 16px;
        line-height: 1.4;
      }

      .board {
        width: min(980px, 100%);
        margin: 0 auto;
        padding: 16px;
      }

      .bar, .frame {
        background: var(--paper);
        border: 2px solid var(--line);
      }

      .bar {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        align-items: baseline;
        padding: 12px 14px;
      }

      h1, h2, p { margin: 0; }

      h1 { font-size: 1.35rem; font-weight: 650; }
      h1 a, .note a { color: inherit; }
      .note { color: var(--muted); font-size: 0.92rem; }

      .map {
        display: grid;
        grid-template-columns: minmax(260px, 320px) 1fr;
        gap: 12px;
        margin-top: 12px;
        align-items: start;
      }

      .live h2 { font-size: 1.25rem; }

      .stack {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
      }

      .frame { padding: 12px 14px 14px; }
      .frame.wide { grid-column: 1 / -1; }

      .later {
        border-style: dashed;
        color: var(--muted);
      }

      h2 { font-size: 1rem; font-weight: 650; }
      .frame p { margin-top: 8px; }

      .mark {
        display: inline-block;
        margin-top: 10px;
        border: 1px dashed var(--muted);
        padding: 2px 6px;
        font-size: 0.78rem;
        letter-spacing: 0.04em;
        text-transform: uppercase;
      }

      .sign-in, .sign-out, .catalog-form {
        display: grid;
        gap: 10px;
        margin-top: 14px;
      }

      .grid-2 {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
      }

      label {
        display: grid;
        gap: 4px;
        font-size: 0.78rem;
        letter-spacing: 0.06em;
        text-transform: uppercase;
      }

      input, select, button {
        font: inherit;
        color: var(--line);
        background: var(--paper);
        border: 2px solid var(--line);
        padding: 8px 10px;
        width: 100%;
      }

      button { cursor: pointer; text-transform: uppercase; letter-spacing: 0.08em; font-weight: 650; }
      .mini-btn { padding: 4px 8px; font-size: 0.75rem; width: auto; }

      input:focus-visible, select:focus-visible, button:focus-visible {
        outline: 2px solid var(--line);
        outline-offset: 2px;
      }

      .form-error { color: var(--line); font-weight: 650; }

      .catalog-list {
        margin-top: 14px;
        max-height: 320px;
        overflow-y: auto;
        border-top: 2px solid var(--line);
      }

      .book-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        padding: 8px 0;
        border-bottom: 1px solid #ccc;
        font-size: 0.9rem;
      }

      .book-actions { display: flex; gap: 6px; flex-shrink: 0; }

      @media (max-width: 720px) {
        .map, .stack, .grid-2 { grid-template-columns: 1fr; }
        .bar { flex-direction: column; }
      }
    </style>
  </head>
  <body>
    <main class="board">
      <header class="bar">
        <h1><a href="/">The Ink Trap</a></h1>
        <p class="note"><a href="/">Shop</a> · Staff system wireframe. Visual design is not decided.</p>
      </header>
      <div class="map">
        ${signFrame}
        <div class="stack">
          ${laterFrames(staff)}
        </div>
      </div>
    </main>
    ${staff ? `<script>
      const form = document.getElementById("catalog-form");
      const listEl = document.getElementById("catalog-list");
      const msgEl = document.getElementById("catalog-msg");
      const submitBtn = document.getElementById("catalog-submit");
      const cancelBtn = document.getElementById("catalog-cancel");

      function resetForm() {
        form.reset();
        document.getElementById("book-id").value = "";
        submitBtn.textContent = "Add Book";
        cancelBtn.hidden = true;
      }

      cancelBtn.addEventListener("click", resetForm);

      async function loadBooks() {
        const res = await fetch("/api/books");
        if (!res.ok) return;
        const books = await res.json();
        listEl.innerHTML = books.map((b) => \`
          <div class="book-row">
            <div>
              <strong>\${b.title}</strong> — \${b.author}<br/>
              <small>\${b.sku} · \${b.edition} · \${b.condition_grade} · $\${(b.price_cents / 100).toFixed(2)} · Stock: \${b.stock_count ?? 0}</small>
            </div>
            <div class="book-actions">
              <button type="button" class="mini-btn" data-edit="\${b.id}">Edit</button>
              <button type="button" class="mini-btn" data-del="\${b.id}">Delete</button>
            </div>
          </div>
        \`).join("");

        listEl.querySelectorAll("[data-edit]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const book = books.find((x) => String(x.id) === btn.dataset.edit);
            if (!book) return;
            document.getElementById("book-id").value = book.id;
            document.getElementById("book-title").value = book.title;
            document.getElementById("book-author").value = book.author;
            document.getElementById("book-sku").value = book.sku;
            document.getElementById("book-edition").value = book.edition;
            document.getElementById("book-grade").value = book.condition_grade;
            document.getElementById("book-price").value = (book.price_cents / 100).toFixed(2);
            document.getElementById("book-notes").value = book.condition_notes || "";
            submitBtn.textContent = "Save Changes";
            cancelBtn.hidden = false;
            msgEl.textContent = "Editing " + book.sku;
          });
        });

        listEl.querySelectorAll("[data-del]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const res = await fetch("/api/books/" + btn.dataset.del, { method: "DELETE" });
            const data = await res.json();
            msgEl.textContent = data.message || data.error || "";
            if (res.ok) loadBooks();
          });
        });
      }

      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const id = document.getElementById("book-id").value;
        const payload = Object.fromEntries(new FormData(form).entries());
        const res = await fetch(id ? "/api/books/" + id : "/api/books", {
          method: id ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        msgEl.textContent = data.message || data.error || "";
        if (res.ok) {
          resetForm();
          loadBooks();
        }
      });

      loadBooks();
    </script>` : ""}
  </body>
</html>
`;
}