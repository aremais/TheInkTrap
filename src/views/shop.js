function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function money(cents) {
  const amount = Number(cents) || 0;
  const dollars = Math.trunc(amount / 100);
  const rest = String(Math.abs(amount % 100)).padStart(2, "0");
  return `$${dollars}.${rest}`;
}

function stockLabel(count) {
  if (count <= 0) return "Out of stock";
  if (count === 1) return "1 in the shop";
  return `${count} in the shop`;
}

function card(book) {
  const gone = book.stock_count <= 0 ? " gone" : "";
  return `<a class="card${gone}" href="/books/${encodeURIComponent(book.sku)}">
      <p class="kicker">${escapeHtml(book.condition_grade)}</p>
      <h2>${escapeHtml(book.title)}</h2>
      <p class="by">${escapeHtml(book.author)}</p>
      <p class="price">${escapeHtml(money(book.price_cents))}</p>
      <p class="stock">${escapeHtml(stockLabel(book.stock_count))}</p>
    </a>`;
}

function shell({ heading, main }) {
  const title = heading === "The Ink Trap" ? "The Ink Trap" : `${heading} — The Ink Trap`;
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <meta name="robots" content="noindex" />
    <style>
      :root {
        --ink: #1b1524;
        --paper: #f6f0e4;
        --card: #fffdf8;
        --line: #2a2233;
        --mute: #5c5366;
        --flash: #dff25a;
        --dusk: #ebe3ff;
      }

      * { box-sizing: border-box; }

      body {
        margin: 0;
        color: var(--ink);
        background:
          radial-gradient(900px 420px at 0% -10%, var(--dusk), transparent 60%),
          var(--paper);
        font-family: "Segoe UI", Candara, sans-serif;
        line-height: 1.45;
      }

      a { color: inherit; }

      .wrap { width: min(1080px, calc(100% - 32px)); margin: 0 auto; }

      .bar {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 16px;
        padding: 22px 0 8px;
      }

      .word {
        font-family: Palatino, "Palatino Linotype", Georgia, serif;
        font-size: 1.35rem;
        letter-spacing: -0.03em;
        text-decoration: none;
      }

      nav { display: flex; gap: 16px; font-size: 0.92rem; }

      nav a { text-decoration: none; border-bottom: 1px solid transparent; }
      nav a:hover, nav a[aria-current="page"] { border-bottom-color: var(--ink); }

      .hero { padding: 28px 0 8px; max-width: 38rem; }

      h1 {
        margin: 0;
        font-family: Palatino, "Palatino Linotype", Georgia, serif;
        font-weight: 500;
        font-size: clamp(2.6rem, 7vw, 5rem);
        letter-spacing: -0.045em;
        line-height: 0.92;
      }

      .lede { margin: 14px 0 0; font-size: 1.05rem; max-width: 36rem; }

      .search {
        display: flex;
        gap: 8px;
        margin: 22px 0 8px;
      }

      input, button, select {
        font: inherit;
        color: var(--ink);
        background: var(--card);
        border: 1px solid var(--line);
        padding: 10px 12px;
      }

      input { flex: 1; min-width: 0; }
      button { background: var(--flash); cursor: pointer; font-weight: 650; }

      input:focus-visible, button:focus-visible, select:focus-visible, a:focus-visible {
        outline: 2px solid var(--ink);
        outline-offset: 2px;
      }

      .hold {
        display: grid;
        gap: 10px;
        margin-top: 22px;
        max-width: 24rem;
      }

      .hold h2 {
        margin: 0;
        font-size: 1.6rem;
      }

      label.field {
        display: grid;
        gap: 4px;
        font-size: 0.75rem;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }

      .form-error { font-weight: 700; }

      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
        gap: 12px;
        padding: 18px 0 48px;
      }

      .card {
        display: flex;
        flex-direction: column;
        min-height: 230px;
        padding: 16px;
        text-decoration: none;
        background: var(--card);
        border: 1px solid var(--line);
      }

      .card:hover { background: var(--dusk); }
      .gone { opacity: 0.55; }

      .kicker, .stock {
        margin: 0;
        font-size: 0.75rem;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--mute);
      }

      .hero .kicker { display: block; margin: 18px 0 0; }

      .card h2, .copy h2 {
        margin: 10px 0 0;
        font-family: Palatino, Georgia, serif;
        font-weight: 500;
        font-size: 1.45rem;
        letter-spacing: -0.03em;
        line-height: 1.05;
      }

      .by { margin: 8px 0 0; }
      .price { margin: auto 0 0; padding-top: 16px; font-weight: 700; }
      .stock { margin-top: 4px; }

      .copy { padding: 12px 0 64px; max-width: 40rem; }
      .copy p { margin: 10px 0 0; }
      .back { display: inline-block; margin-bottom: 18px; }

      .empty { padding: 12px 0 48px; }

      footer {
        border-top: 1px solid var(--line);
        padding: 16px 0 28px;
        color: var(--mute);
        font-size: 0.92rem;
      }

      @media (max-width: 640px) {
        .bar { align-items: flex-start; flex-direction: column; gap: 8px; }
        .search { flex-direction: column; }
      }
    </style>
  </head>
  <body>
    <div class="wrap">
      <header class="bar">
        <a class="word" href="/">The Ink Trap</a>
        <nav>
          <a href="/books">Books</a>
          <a href="/staff">Staff</a>
        </nav>
      </header>
      <main>
        ${main}
      </main>
      <footer>
        <p>Used copies from the shop catalog. The staff desk is the same shelf.</p>
      </footer>
    </div>
  </body>
</html>`;
}

export function renderShopHome(featured, count) {
  return shell({
    heading: "The Ink Trap",
    main: `<section class="hero">
        <h1>The Ink Trap</h1>
        <p class="lede">A used-book shop with ${count} titles on the shelf. The price starts from the current paperback, then follows the condition of the copy.</p>
        <form method="get" action="/books">
          <label class="kicker" for="q">Find a book</label>
          <div class="search">
            <input id="q" name="q" placeholder="Title, author, or SKU" maxlength="80" />
            <button type="submit">Search</button>
          </div>
        </form>
      </section>
      <section class="grid" aria-label="On the table">
        ${featured.map(card).join("")}
      </section>`,
  });
}

export function renderCatalog(books, q = "", notice = "") {
  const heading = q ? `Results for ${q}` : "Books";
  const list = books.length
    ? `<section class="grid" aria-label="Books">${books.map(card).join("")}</section>`
    : `<p class="empty">${escapeHtml(notice || "No book matches that.")}</p>`;
  return shell({
    heading,
    main: `<section class="hero">
        <h1>${escapeHtml(heading)}</h1>
        <form method="get" action="/books">
          <label class="kicker" for="q">Find a book</label>
          <div class="search">
            <input id="q" name="q" value="${escapeHtml(q)}" placeholder="Title, author, or SKU" maxlength="80" />
            <button type="submit">Search</button>
          </div>
        </form>
      </section>
      ${list}`,
  });
}

const PICKUP_CHOICES = ["Today", "Tomorrow", "This week"];

function holdForm(book, values = {}) {
  if (book.stock_count <= 0) return "";
  const pickup = PICKUP_CHOICES.includes(values.pickup) ? values.pickup : "Today";
  const options = PICKUP_CHOICES.map(
    (choice) =>
      `<option value="${escapeHtml(choice)}"${choice === pickup ? " selected" : ""}>${escapeHtml(choice)}</option>`,
  ).join("");
  return `<form class="hold" method="post" action="/holds">
        <h2>Hold this copy</h2>
        <input type="hidden" name="sku" value="${escapeHtml(book.sku)}" />
        <label class="field">Name
          <input name="name" required maxlength="80" value="${escapeHtml(values.name || "")}" />
        </label>
        <label class="field">Email
          <input name="email" type="email" required maxlength="120" value="${escapeHtml(values.email || "")}" />
        </label>
        <label class="field">Pickup
          <select name="pickup">${options}</select>
        </label>
        <button type="submit">Reserve this copy</button>
      </form>`;
}

export function renderBook(book, { error = "", values = {} } = {}) {
  const notes = book.condition_notes
    ? `<p>${escapeHtml(book.condition_notes)}</p>`
    : "";
  const alert = error ? `<p class="form-error" role="alert">${escapeHtml(error)}</p>` : "";
  return shell({
    heading: book.title,
    main: `<article class="copy">
        <a class="back" href="/books">All books</a>
        <p class="kicker">${escapeHtml(book.sku)} · ${escapeHtml(book.condition_grade)}</p>
        <h1>${escapeHtml(book.title)}</h1>
        <p>${escapeHtml(book.author)}</p>
        <p>${escapeHtml(book.edition)}</p>
        ${notes}
        <p class="price">${escapeHtml(money(book.price_cents))}</p>
        <p class="stock">${escapeHtml(stockLabel(book.stock_count))}</p>
        ${alert}
        ${holdForm(book, values)}
      </article>`,
  });
}

export function renderHoldConfirmation({ name, email, pickup, book, mailed }) {
  const mailLine = mailed
    ? `A confirmation was sent to ${email}.`
    : "The confirmation email could not be sent. This copy is still held.";
  return shell({
    heading: "Hold confirmed",
    main: `<article class="copy">
        <a class="back" href="/books/${encodeURIComponent(book.sku)}">Back to the book</a>
        <p class="kicker">Order confirmed</p>
        <h1>Held for ${escapeHtml(name)}</h1>
        <p>${escapeHtml(book.title)} is reserved for pickup ${escapeHtml(String(pickup).toLowerCase())}.</p>
        <p>${escapeHtml(mailLine)}</p>
      </article>`,
  });
}

export function renderUnavailable() {
  return shell({
    heading: "The Ink Trap",
    main: `<section class="hero">
        <h1>The Ink Trap</h1>
        <p class="lede">Database unavailable. The shop cannot read the shelf.</p>
      </section>`,
  });
}
