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

function frame(title, body, { live = false } = {}) {
  const kind = live ? "frame live" : "frame later";
  return `<section class="${kind}">
            <h2>${escapeHtml(title)}</h2>
            ${body}
          </section>`;
}

function laterFrames() {
  const screens = [
    ["Catalog", "Title, author, SKU, edition, condition, notes, price."],
    ["Search", "Title, author, or SKU. Stock on each hit."],
    ["Import", "CSV template, then validate and save. Manager only."],
    ["Sale", "Lines, tax, and total."],
    ["Payment", "Cash with change due, or card."],
    ["Stock", "A completed sale reduces the count."],
  ];
  return screens
    .map(([title, note]) => frame(title, `<p>${escapeHtml(note)}</p><p class="mark">Screen not drawn</p>`))
    .join("");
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

      h1 {
        font-size: 1.35rem;
        font-weight: 650;
      }

      h1 a, .note a { color: inherit; }

      .note {
        color: var(--muted);
        font-size: 0.92rem;
      }

      .map {
        display: grid;
        grid-template-columns: minmax(260px, 340px) 1fr;
        gap: 12px;
        margin-top: 12px;
      }

      .live h2 { font-size: 1.25rem; }

      .stack {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
      }

      .frame { padding: 12px 14px 14px; }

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

      .sign-in, .sign-out {
        display: grid;
        gap: 10px;
        margin-top: 14px;
      }

      label {
        display: grid;
        gap: 4px;
        font-size: 0.78rem;
        letter-spacing: 0.06em;
        text-transform: uppercase;
      }

      input, button {
        font: inherit;
        color: var(--line);
        background: var(--paper);
        border: 2px solid var(--line);
        padding: 8px 10px;
        width: 100%;
      }

      button { cursor: pointer; text-transform: uppercase; letter-spacing: 0.08em; font-weight: 650; }

      input:focus-visible, button:focus-visible {
        outline: 2px solid var(--line);
        outline-offset: 2px;
      }

      .form-error { color: var(--line); font-weight: 650; }

      @media (max-width: 720px) {
        .map, .stack { grid-template-columns: 1fr; }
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
          ${laterFrames()}
        </div>
      </div>
    </main>
  </body>
</html>
`;
}
