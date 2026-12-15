import { taxOn } from "../sales.js";
import { STORE } from "../store.js";

const TONES = [
  { bg: "#10281a", fg: "#d6ff4a", ink: "#d6ff4a", motif: "blot" },
  { bg: "#7a1020", fg: "#f4efe6", ink: "#1a0508", motif: "bars" },
  { bg: "#e6c94a", fg: "#1a0f2e", ink: "#5b2dff", motif: "rings", blend: "multiply" },
  { bg: "#1d3d5c", fg: "#f4efe6", ink: "#ff8aa0", motif: "slash" },
  { bg: "#2a2118", fg: "#f4efe6", ink: "#7fd0c8", motif: "wave", blend: "screen" },
  { bg: "#3b1024", fg: "#ffe27a", ink: "#ff2f86", motif: "split" },
  { bg: "#10243a", fg: "#e8ff47", ink: "#14f1e0", motif: "grid" },
  { bg: "#1a1030", fg: "#f3ecdf", ink: "#e8ff47", motif: "halftone" },
];

const GRADES = [
  { name: "Fine", bg: "#ff2f86", fg: "#fff8fb" },
  { name: "Very Good", bg: "#ffd0dc", fg: "#120a1c" },
  { name: "Good", bg: "#14f1e0", fg: "#120a1c" },
  { name: "Fair", bg: "#e8ff47", fg: "#120a1c" },
  { name: "Poor", bg: "#6d5cff", fg: "#f6f3ff" },
];

const PHRASES = [
  "Gothic",
  "Romance",
  "Sea stories",
  "Epics",
  "Mind",
  "Wonder",
  "Nature",
  "No clean exits",
  "Ink still wet",
  "Read it wet",
  "Binder Lane",
  "Used copies",
];

const SORTS = [
  { id: "shelf", label: "Shelf order" },
  { id: "price-asc", label: "Price, low" },
  { id: "price-desc", label: "Price, high" },
  { id: "title", label: "Title" },
];

const PICKUP_CHOICES = ["Today", "Tomorrow", "This week"];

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

function pad(count) {
  return String(count).padStart(2, "0");
}

function toneFor(sku) {
  let hash = 0;
  for (const char of String(sku)) hash = (hash * 33 + char.charCodeAt(0)) >>> 0;
  return TONES[hash % TONES.length];
}

function bookHref(book) {
  return `/books/${encodeURIComponent(book.sku)}`;
}

function shelfHref({ q = "", grade = "", sort = "" } = {}) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (grade) params.set("grade", grade);
  if (sort && sort !== "shelf") params.set("sort", sort);
  const query = params.toString();
  return query ? `/books?${query}` : "/books";
}

function mark() {
  return `<svg class="mark" viewBox="0 0 64 64" aria-hidden="true">
      <path fill="currentColor" d="M32 3C18 19 7 31 7 45a25 25 0 0 0 50 0C57 31 46 19 32 3z"></path>
      <path fill="#120a1c" d="M32 29l12 18H20z"></path>
    </svg>`;
}

function wordmark() {
  return `<a class="wordmark" href="/">
      ${mark()}
      <span class="wordmark-text">
        <span class="echo" aria-hidden="true">The Ink Trap</span>
        <span>The Ink Trap</span>
      </span>
    </a>`;
}

function searchForm(query) {
  return `<form class="header-search" action="/books" method="get" role="search">
      <input name="q" type="search" placeholder="Search" aria-label="Search the shelf" value="${escapeHtml(query)}" maxlength="80" />
      <button type="submit">Go</button>
    </form>`;
}

function navLinks(current) {
  const items = [
    ["shelf", "/books", "The Shelf"],
    ["press", "/press", "The Press"],
    ["desk", "/staff", "The Desk"],
  ];
  return items
    .map(([id, href, label]) => {
      const active = id === current ? ` class="active" aria-current="page"` : "";
      return `<a href="${href}"${active}>${label}</a>`;
    })
    .join("");
}

function shell({ heading, main, current = "", query = "" }) {
  const title = heading === "The Ink Trap" ? "The Ink Trap" : `${heading} — The Ink Trap`;
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="The Ink Trap is a loud little bookshop on Binder Lane. Used copies, held at the counter." />
    <meta name="theme-color" content="#120a1c" />
    <meta name="robots" content="noindex" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,200..800&amp;family=Fraunces:ital,opsz,wght@0,9..144,500..700;1,9..144,500..700&amp;family=IBM+Plex+Mono:wght@400;500&amp;display=swap" rel="stylesheet" />
    <link rel="stylesheet" href="/shop.css" />
  </head>
  <body>
    <div class="grain" aria-hidden="true"></div>
    <a class="skip" href="#main">Skip to content</a>
    <div class="site">
      <input class="nav-toggle" id="nav-toggle" type="checkbox" aria-labelledby="menu-label" />
      <header class="site-header">
        ${wordmark()}
        <nav class="desk-nav" aria-label="Shop">${navLinks(current)}</nav>
        <div class="header-tools">
          ${searchForm(query)}
          <a class="trap-link" href="/staff"><span>The Desk</span></a>
          <label id="menu-label" class="menu-btn" for="nav-toggle">Menu</label>
        </div>
      </header>
      <div class="nav-panel" id="mobile-nav">
        <label class="nav-close" for="nav-toggle" aria-hidden="true">Close</label>
        <nav aria-label="Shop">
          <a href="/">Home</a>
          ${navLinks(current)}
        </nav>
        ${searchForm(query)}
      </div>
      <main id="main">
        <div class="page">${main}</div>
      </main>
      ${footer()}
    </div>
  </body>
</html>`;
}

function footer() {
  const address = STORE.lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");
  return `<footer class="site-footer">
      <div class="wrap footer-grid">
        <div>
          ${wordmark()}
          <p class="footer-note">A used-book shop. The same shelf the desk sells from. Buy a copy here, or hold one for the counter.</p>
        </div>
        <div>
          <p class="kicker">The door</p>
          ${address}
        </div>
        <nav class="footer-nav" aria-label="Footer">
          <p class="kicker">Move</p>
          <a href="/books">The Shelf</a>
          <a href="/press">The Press</a>
          <a href="/staff">The Desk</a>
        </nav>
      </div>
      <p class="footer-giant" aria-hidden="true">The Ink Trap</p>
    </footer>`;
}

function motifSvg(tone, id) {
  const ink = tone.ink;
  const blend = tone.blend || "normal";
  const common = `class="motif" viewBox="0 0 300 450" preserveAspectRatio="xMidYMid slice" style="mix-blend-mode:${blend}"`;
  if (tone.motif === "blot") {
    return `<svg ${common}><ellipse cx="100" cy="140" rx="150" ry="130" fill="${ink}"></ellipse><ellipse cx="210" cy="300" rx="150" ry="130" fill="${ink}" opacity="0.78"></ellipse><circle cx="62" cy="330" r="54" fill="${ink}" opacity="0.85"></circle></svg>`;
  }
  if (tone.motif === "slash") {
    return `<svg ${common}><polygon points="-40,70 230,-30 380,90 110,210" fill="${ink}"></polygon><polygon points="-30,300 250,150 390,250 90,450" fill="${ink}" opacity="0.88"></polygon></svg>`;
  }
  if (tone.motif === "rings") {
    return `<svg ${common}><circle cx="156" cy="190" r="150" fill="none" stroke="${ink}" stroke-width="30"></circle><circle cx="176" cy="214" r="92" fill="none" stroke="${ink}" stroke-width="16"></circle><circle cx="112" cy="150" r="34" fill="${ink}"></circle></svg>`;
  }
  if (tone.motif === "bars") {
    return `<svg ${common}><rect x="0" y="0" width="34" height="450" fill="${ink}"></rect><rect x="64" y="0" width="16" height="450" fill="${ink}"></rect><rect x="112" y="0" width="78" height="450" fill="${ink}"></rect><rect x="214" y="0" width="12" height="450" fill="${ink}"></rect><rect x="252" y="0" width="48" height="450" fill="${ink}" opacity="0.75"></rect></svg>`;
  }
  if (tone.motif === "wave") {
    return `<svg ${common}><path d="M0 250 C70 180 120 190 160 250 S250 330 320 230 L320 470 L0 470 Z" fill="${ink}"></path><path d="M-10 168 C70 110 130 130 190 186 S280 230 330 140" fill="none" stroke="${ink}" stroke-width="22"></path></svg>`;
  }
  if (tone.motif === "grid") {
    return `<svg ${common}><defs><pattern id="${id}-grid" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M28 0 H0 V28" fill="none" stroke="${ink}" stroke-width="1.6"></path></pattern></defs><rect width="300" height="450" fill="url(#${id}-grid)"></rect><circle cx="196" cy="156" r="42" fill="none" stroke="${ink}" stroke-width="8"></circle><path d="M178 138 L214 174 M214 138 L178 174" stroke="${ink}" stroke-width="7"></path></svg>`;
  }
  if (tone.motif === "split") {
    return `<svg ${common}><rect x="150" y="0" width="150" height="450" fill="${ink}"></rect></svg>`;
  }
  return `<svg ${common}><defs><pattern id="${id}-dots" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="2.6" fill="${ink}"></circle></pattern><radialGradient id="${id}-fade" cx="50%" cy="38%" r="65%"><stop offset="0%" stop-color="white"></stop><stop offset="72%" stop-color="white"></stop><stop offset="100%" stop-color="black"></stop></radialGradient><mask id="${id}-mask"><rect width="300" height="450" fill="url(#${id}-fade)"></rect></mask></defs><rect width="300" height="450" fill="url(#${id}-dots)" mask="url(#${id}-mask)"></rect></svg>`;
}

function cover(book) {
  const tone = toneFor(book.sku);
  const letter = escapeHtml(String(book.title || "·").trim().charAt(0) || "·");
  const badge =
    book.stock_count <= 0
      ? `<span class="badge">Out of stock</span>`
      : book.stock_count === 1
        ? `<span class="badge">One copy</span>`
        : "";
  const id = String(book.sku).replace(/[^a-z0-9_-]/gi, "");
  return `<div class="cover" style="background:${tone.bg};color:${tone.fg}" aria-hidden="true">
      ${motifSvg(tone, id)}
      <span class="cover-letter">${letter}</span>
      ${badge}
      <span class="spine"></span>
      <span class="cover-foot"><span>${escapeHtml(book.condition_grade)}</span><strong>${escapeHtml(book.title)}</strong></span>
    </div>`;
}

function card(book) {
  const href = bookHref(book);
  return `<article class="book-card">
      <a class="cover-link" href="${href}" aria-label="${escapeHtml(book.title)}">${cover(book)}</a>
      <div class="book-card-body">
        <p class="genre-label">${escapeHtml(book.condition_grade)}</p>
        <h3><a href="${href}">${escapeHtml(book.title)}</a></h3>
        <p class="author">${escapeHtml(book.author)}</p>
        <div class="card-row">
          <span class="price">${escapeHtml(money(book.price_cents))}</span>
          <a class="btn btn-small btn-yellow" href="${href}">See it</a>
        </div>
      </div>
    </article>`;
}

function marquee() {
  const group = PHRASES.map((phrase) => `<span>${escapeHtml(phrase)}</span>`).join("");
  return `<div class="marquee" aria-hidden="true">
      <div class="marquee-track">
        <div class="marquee-group">${group}</div>
        <div class="marquee-group">${group}</div>
      </div>
    </div>`;
}

export function renderShopHome(featured, books) {
  const lead = featured[0];
  const rest = featured.slice(1);
  const featuredSkus = new Set(featured.map((book) => book.sku));
  const fresh = books.filter((book) => !featuredSkus.has(book.sku) && book.stock_count > 0).slice(0, 8);
  const fan = featured.slice(0, 3);
  const copies = books.reduce((sum, book) => sum + Number(book.stock_count || 0), 0);
  const departments = GRADES.map((grade) => {
    const count = books.filter((book) => book.condition_grade === grade.name).length;
    return `<a class="dept" href="${shelfHref({ grade: grade.name })}" style="background:${grade.bg};color:${grade.fg}">
        <span class="dept-count">${pad(count)}</span>
        <span class="dept-name">${escapeHtml(grade.name)}</span>
      </a>`;
  }).join("");

  const staff = lead
    ? `<section class="band band-paper">
        <div class="wrap">
          <div class="section-head">
            <div>
              <p class="kicker">01 — On the table</p>
              <h2>Pressed into your hands.</h2>
            </div>
            <a class="text-link" href="/books">The whole shelf</a>
          </div>
          <div class="staff-lead">
            <a class="cover-link lead-cover" href="${bookHref(lead)}" aria-label="${escapeHtml(lead.title)}">${cover(lead)}</a>
            <div class="staff-copy">
              <p class="genre-label">${escapeHtml(lead.condition_grade)}</p>
              <h3>${escapeHtml(lead.title)}</h3>
              <p class="author">${escapeHtml(lead.author)}</p>
              <p class="staff-note">${escapeHtml(lead.edition)}. ${escapeHtml(stockLabel(lead.stock_count))}.</p>
              ${lead.condition_notes ? `<p class="blurb">${escapeHtml(lead.condition_notes)}</p>` : ""}
              <div class="card-row lead-row">
                <span class="price price-lg">${escapeHtml(money(lead.price_cents))}</span>
                <a class="btn btn-yellow" href="${bookHref(lead)}">See it</a>
              </div>
            </div>
          </div>
          <div class="staff-grid">${rest.map(card).join("")}</div>
        </div>
      </section>`
    : "";

  const freshBand = fresh.length
    ? `<section class="band">
        <div class="wrap">
          <div class="section-head">
            <div>
              <p class="kicker">02 — Still on the table</p>
              <h2>More of the shelf.</h2>
            </div>
          </div>
          <div class="fresh-row">${fresh.map(card).join("")}</div>
        </div>
      </section>`
    : "";

  return shell({
    heading: "The Ink Trap",
    main: `<div class="wrap">
        <section class="hero">
          <div class="hero-copy">
            <p class="kicker"><span class="dot"></span> ${escapeHtml(STORE.lines[0])} · Hudson</p>
            <h1>
              <span>One</span>
              <span>chapter.</span>
              <span class="then">Then you're</span>
              <span class="caught">caught.</span>
            </h1>
            <p class="dek">A loud little bookshop for used copies with weather in them, and anything else that stains.</p>
            <div class="hero-actions">
              <a class="btn btn-yellow" href="/books">Enter the shelf</a>
              <a class="btn btn-ghost" href="/press">Why the name</a>
            </div>
            <dl class="hero-stats">
              <div><dt>Editions</dt><dd>${pad(books.length)}</dd></div>
              <div><dt>Copies</dt><dd>${pad(copies)}</dd></div>
              <div><dt>Clean exits</dt><dd>00</dd></div>
            </dl>
          </div>
          <div class="hero-stage">
            <svg class="splash" viewBox="0 0 600 720" aria-hidden="true">
              <path fill="#ff2f86" d="M310 30C180 40 70 150 90 300c20 160-40 230 40 320 90 100 250 70 330-20 100-110 140-250 60-380C450 90 400 20 310 30z"></path>
              <path fill="#14f1e0" opacity="0.9" d="M340 70C210 90 100 210 130 340c28 140-20 220 70 300 100 90 240 40 310-60 80-120 90-270 10-380-60-80-110-150-180-130z"></path>
              <path fill="#e8ff47" opacity="0.9" d="M250 180c70-90 180-70 210 20 30 90-20 150-90 170-80 20-180-40-120-190z"></path>
            </svg>
            <div class="fan">
              ${fan
                .map(
                  (book, index) => `<a class="fan-book fan-${index + 1}" href="${bookHref(book)}" aria-label="${escapeHtml(book.title)}">${cover(book)}</a>`,
                )
                .join("")}
            </div>
            <p class="sticker">Used<br />books<br />here</p>
          </div>
        </section>
      </div>
      ${marquee()}
      ${staff}
      ${freshBand}
      <section class="band band-paper">
        <div class="wrap">
          <div class="section-head">
            <div>
              <p class="kicker">03 — Condition</p>
              <h2>Pick a stain.</h2>
            </div>
          </div>
          <div class="dept-grid">${departments}</div>
        </div>
      </section>
      <section class="quote-band">
        <div class="wrap">
          <blockquote>An ink trap keeps the letter sharp. This shop is for getting caught in one.</blockquote>
          <p class="quote-by">— painted on the shop wall</p>
        </div>
      </section>
      <section class="band">
        <div class="wrap">
          <div class="news-card">
            <div>
              <p class="kicker">04 — The counter</p>
              <h2>The next stain is on the shelf.</h2>
              <p class="blurb">There is no mailing list behind the counter. Hold the copy you want, and it waits under your name.</p>
            </div>
            <a class="btn btn-ink" href="/books">Enter the shelf</a>
          </div>
        </div>
      </section>`,
  });
}

export function renderCatalog(books, q = "", notice = "", filters = {}) {
  const grade = GRADES.some((item) => item.name === filters.grade) ? filters.grade : "";
  const sort = SORTS.some((item) => item.id === filters.sort) ? filters.sort : "shelf";
  const heading = q ? `Results for ${q}` : "Every book in the trap.";
  const chips = [`<a class="chip${grade ? "" : " active"}" href="${shelfHref({ q, sort })}">All</a>`]
    .concat(
      GRADES.map(
        (item) =>
          `<a class="chip${item.name === grade ? " active" : ""}" href="${shelfHref({ q, grade: item.name, sort })}">${escapeHtml(item.name)}</a>`,
      ),
    )
    .join("");
  const options = SORTS.map(
    (item) => `<option value="${item.id}"${item.id === sort ? " selected" : ""}>${escapeHtml(item.label)}</option>`,
  ).join("");
  const where = [
    q ? `for “${escapeHtml(q)}”` : "",
    grade ? `in ${escapeHtml(grade)}` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const list = books.length
    ? `<div class="book-grid">${books.map(card).join("")}</div>`
    : `<div class="empty">
        <h2>${escapeHtml(notice || "Nothing by that name is in the trap.")}</h2>
        <a class="btn btn-yellow" href="/books">Clear the search</a>
      </div>`;

  return shell({
    heading: q ? `Results for ${q}` : "The Shelf",
    current: "shelf",
    query: q,
    main: `<div class="wrap page-pad">
        <header class="page-head">
          <p class="kicker">The Shelf</p>
          <h1>${escapeHtml(heading)}</h1>
          <p class="lede">Used copies from the shop catalog. The price starts from the paperback, then follows the condition of this one.</p>
        </header>
        <form class="filters" method="get" action="/books">
          ${grade ? `<input type="hidden" name="grade" value="${escapeHtml(grade)}" />` : ""}
          <label class="search-field">
            <span class="sr">Search titles, authors, and SKUs</span>
            <input type="search" name="q" value="${escapeHtml(q)}" placeholder="Title, author, or SKU" maxlength="80" />
          </label>
          <label class="sort">
            <span class="sr">Sort the shelf</span>
            <select name="sort">${options}</select>
          </label>
          <button class="btn btn-small btn-yellow shelf-submit" type="submit">Search</button>
          <div class="chips" role="group" aria-label="Condition">${chips}</div>
        </form>
        <p class="results-meta">${books.length} ${books.length === 1 ? "edition" : "editions"}${where ? ` ${where}` : ""}</p>
        ${list}
      </div>`,
  });
}

function buyForm(book, values = {}) {
  if (book.stock_count <= 0) return "";
  const total = book.price_cents + taxOn(book.price_cents);
  return `<form class="offer" method="post" action="/orders">
      <h2>Buy this copy</h2>
      <p class="offer-total">${escapeHtml(money(total))} with tax</p>
      <input type="hidden" name="sku" value="${escapeHtml(book.sku)}" />
      <label class="field">Name
        <input name="name" required maxlength="80" value="${escapeHtml(values.name || "")}" />
      </label>
      <label class="field">Email
        <input name="email" type="email" required maxlength="120" value="${escapeHtml(values.email || "")}" />
      </label>
      <label class="field">Card
        <input name="card_number" inputmode="numeric" autocomplete="off" required maxlength="24" />
      </label>
      <button class="btn btn-yellow" type="submit">Buy this copy</button>
      <p class="fine">The sandbox Visa test card is 4242 4242 4242 4242. The number is not stored.</p>
    </form>`;
}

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
      <button class="btn btn-ink" type="submit">Reserve this copy</button>
    </form>`;
}

export function renderBook(book, { error = "", values = {}, related = [], action = "hold" } = {}) {
  const notes = book.condition_notes ? `<blockquote class="pull">${escapeHtml(book.condition_notes)}</blockquote>` : "";
  const alert = error ? `<p class="form-error" role="alert">${escapeHtml(error)}</p>` : "";
  const neighbors = related.length
    ? `<section class="wrap related">
        <div class="section-head">
          <div>
            <p class="kicker">Still nearby</p>
            <h2>If this one got you.</h2>
          </div>
        </div>
        <div class="book-grid">${related.map(card).join("")}</div>
      </section>`
    : "";

  return shell({
    heading: book.title,
    current: "shelf",
    main: `<article class="book-layout">
        <div class="book-stage">
          <div class="stage-cover">${cover(book)}</div>
        </div>
        <div class="book-info">
          <p class="kicker">${escapeHtml(book.sku)} · ${escapeHtml(book.condition_grade)}</p>
          <h1>${escapeHtml(book.title)}</h1>
          <p class="author author-lg">${escapeHtml(book.author)}</p>
          <p class="blurb blurb-lg">${escapeHtml(book.edition)}</p>
          ${notes}
          <dl class="specs">
            <div><dt>Edition</dt><dd>${escapeHtml(book.edition)}</dd></div>
            <div><dt>Condition</dt><dd>${escapeHtml(book.condition_grade)}</dd></div>
            <div><dt>SKU</dt><dd>${escapeHtml(book.sku)}</dd></div>
            <div><dt>On hand</dt><dd>${escapeHtml(stockLabel(book.stock_count))}</dd></div>
          </dl>
          <p class="book-price">${escapeHtml(money(book.price_cents))}</p>
          ${alert}
          ${buyForm(book, action === "buy" ? values : {})}
          ${holdForm(book, action === "hold" ? values : {})}
          <p class="fine">Used copy from the shop shelf. Buying it charges the card, emails the receipt to the address you enter, and takes it off the count. A hold keeps it until pickup, and the desk takes payment then.</p>
        </div>
      </article>
      ${neighbors}`,
  });
}

export function renderPurchaseConfirmation({ name, email, book, total_cents, card_last4, mailed }) {
  const mailLine = mailed
    ? `A receipt was sent to ${email}.`
    : "The receipt email could not be sent. This sale still stands.";
  return shell({
    heading: "Sale confirmed",
    main: `<div class="receipt-wrap">
        <p class="kicker">Paid</p>
        <article class="receipt">
          <h1>Sold to ${escapeHtml(name)}</h1>
          <p class="blurb-lg">${escapeHtml(book.title)} is paid for.</p>
          <p>Charged ${escapeHtml(money(total_cents))} to the card ending ${escapeHtml(card_last4)}.</p>
          <p>${escapeHtml(mailLine)}</p>
          <a class="btn btn-ink" href="/books">Back to the shelf</a>
        </article>
      </div>`,
  });
}

export function renderHoldConfirmation({ name, email, pickup, book, mailed }) {
  const mailLine = mailed
    ? `A confirmation was sent to ${email}.`
    : "The confirmation email could not be sent. This copy is still held.";
  return shell({
    heading: "Hold confirmed",
    main: `<div class="receipt-wrap">
        <p class="kicker">Order confirmed</p>
        <article class="receipt">
          <h1>Held for ${escapeHtml(name)}</h1>
          <p class="blurb-lg">${escapeHtml(book.title)} is reserved for pickup ${escapeHtml(String(pickup).toLowerCase())}.</p>
          <p>${escapeHtml(mailLine)}</p>
          <a class="btn btn-ink" href="${bookHref(book)}">Back to the book</a>
        </article>
      </div>`,
  });
}

export function renderPress() {
  return shell({
    heading: "The Press",
    current: "press",
    main: `<div class="wrap page-pad press">
        <p class="kicker">The Press</p>
        <h1>Named for a cut in the letter.</h1>
        <div class="press-grid">
          <div class="press-copy">
            <p>In metal type, an ink trap is a notch cut into a tight corner. Ink wants to pool there and round the letter off. The notch gives the extra ink somewhere to sit, so the corner prints sharp.</p>
            <p>We stole that for a shop. The books are the ink. The week is full of tight corners. This room is the notch.</p>
            <p>The copies on the shelf are used. The covers on this site were set in the shop. Buy a copy here, or hold one for the counter.</p>
            <a class="btn btn-yellow" href="/books">Go get caught</a>
          </div>
          <figure class="trap-diagram">
            <svg viewBox="0 0 640 300" role="img" aria-label="Two letter corners. The left floods with ink. The right is cut with a trap.">
              <rect width="640" height="300" fill="#f4efe6"></rect>
              <path fill="#120a1c" d="M48 36h150v78c8 8 18 14 18 28 0 18-20 22-28 40-10 22-8 70-8 92H48V36z"></path>
              <circle cx="196" cy="128" r="34" fill="#120a1c"></circle>
              <path fill="#ff2f86" d="M168 150c22 8 48 6 62-12 6 24-8 48-36 54-30 6-52-16-26-42z" opacity="0.95"></path>
              <path fill="#120a1c" d="M360 36h196v214h-78v-92l-58-58h-60V36z"></path>
              <path fill="#e8ff47" d="M420 100l58 58h-58z"></path>
              <text x="48" y="282" fill="#120a1c" font-family="IBM Plex Mono, monospace" font-size="14">pools</text>
              <text x="360" y="282" fill="#120a1c" font-family="IBM Plex Mono, monospace" font-size="14">the trap</text>
            </svg>
            <figcaption>Left, the ink floods the corner. Right, a cut gives it somewhere to go, and the letter stays sharp.</figcaption>
          </figure>
        </div>
        <aside class="visit-card">
          <div>
            <p class="kicker">Find the door</p>
            <h2>${escapeHtml(STORE.lines[0])}</h2>
            <p>${escapeHtml(STORE.lines[1])}. ${escapeHtml(STORE.lines[2])}.</p>
          </div>
          <div class="alley" aria-hidden="true">
            <span>Bindery</span>
            <strong>You are here</strong>
            <span>Canal</span>
          </div>
        </aside>
      </div>`,
  });
}

export function renderMissing() {
  return shell({
    heading: "Lost in the margin",
    main: `<div class="wrap page-pad not-found">
        <p class="kicker">Missing edition</p>
        <h1>That one isn't on the table.</h1>
        <p>That copy is not on the shelf.</p>
        <a class="btn btn-yellow" href="/books">Return to the shelf</a>
      </div>`,
  });
}

export function renderUnavailable() {
  return shell({
    heading: "The Ink Trap",
    main: `<div class="wrap page-pad not-found">
        <p class="kicker">The shelf</p>
        <h1>The Ink Trap</h1>
        <p class="lede">Database unavailable. The shop cannot read the shelf.</p>
      </div>`,
  });
}
