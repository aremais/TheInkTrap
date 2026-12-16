import { quoteCart } from "../cart.js";
import { COUNTRIES, SHIPPING_METHODS } from "../checkout.js";
import {
  HOLD_PICKUP_DAYS,
  addDaysYmd,
  formatPickupPhrase,
  localYmd,
} from "../holds.js";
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

function cartLink(count, current) {
  const copies = Number(count) || 0;
  const currentAttr = current === "cart" ? ` aria-current="page"` : "";
  return `<a class="cart-link" href="/cart"${currentAttr}>
      <span>Cart</span>
      <span class="trap-count">${pad(copies)}</span>
    </a>`;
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

function shell({ heading, main, current = "", query = "", cartCount = 0 }) {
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
          ${cartLink(cartCount, current)}
          <a class="trap-link" href="/staff"><span>The Desk</span></a>
          <label id="menu-label" class="menu-btn" for="nav-toggle">Menu</label>
        </div>
      </header>
      <div class="nav-panel" id="mobile-nav">
        <label class="nav-close" for="nav-toggle" aria-hidden="true">Close</label>
        <nav aria-label="Shop">
          <a href="/">Home</a>
          <a href="/cart"${current === "cart" ? ` class="active" aria-current="page"` : ""}>Cart</a>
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
          <a href="/cart">Cart</a>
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

export function renderShopHome(featured, books, cartCount = 0) {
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
    cartCount,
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
  const cartCount = Number(filters.cartCount) || 0;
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
    cartCount,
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

function addForm(book) {
  if (book.stock_count <= 0) return "";
  const max = Math.min(book.stock_count, 99);
  return `<form class="offer" method="post" action="/cart">
      <h2>Add to cart</h2>
      <p class="offer-total">${escapeHtml(money(book.price_cents))}</p>
      <input type="hidden" name="sku" value="${escapeHtml(book.sku)}" />
      <label class="field">Copies
        <input name="quantity" type="number" min="1" max="${max}" value="1" required />
      </label>
      <button class="btn btn-yellow" type="submit">Add to cart</button>
      <p class="fine">Tax and shipping are added at checkout.</p>
    </form>`;
}

function holdForm(book, values = {}) {
  if (book.stock_count <= 0) return "";
  const today = localYmd();
  const minDate = addDaysYmd(today, 1);
  const maxDate = addDaysYmd(today, HOLD_PICKUP_DAYS);
  const later =
    values.pickup_when === "later" ||
    (/^\d{4}-\d{2}-\d{2}$/.test(values.pickup || "") && values.pickup !== "Today");
  const when = later ? "later" : "today";
  const dateValue =
    later && /^\d{4}-\d{2}-\d{2}$/.test(values.pickup_date || values.pickup || "")
      ? values.pickup_date || values.pickup
      : minDate;
  return `<form class="hold" method="post" action="/holds" id="hold-form">
      <h2>Hold this copy</h2>
      <input type="hidden" name="sku" value="${escapeHtml(book.sku)}" />
      <label class="field">Name
        <input name="name" required maxlength="80" value="${escapeHtml(values.name || "")}" />
      </label>
      <label class="field">Email
        <input name="email" type="email" required maxlength="120" value="${escapeHtml(values.email || "")}" />
      </label>
      <fieldset class="hold-pickup">
        <legend>Pickup</legend>
        <div class="choice-row" role="radiogroup" aria-label="Pickup day">
          <label><input type="radio" name="pickup_when" value="today"${when === "today" ? " checked" : ""} /><span>Today</span></label>
          <label><input type="radio" name="pickup_when" value="later"${when === "later" ? " checked" : ""} /><span>Later date</span></label>
        </div>
        <label class="field" id="hold-date-field"${when === "later" ? "" : " hidden"}>
          Date
          <input name="pickup_date" type="date" id="hold-pickup-date" min="${escapeHtml(minDate)}" max="${escapeHtml(maxDate)}" value="${escapeHtml(dateValue)}"${when === "later" ? " required" : ""} />
        </label>
      </fieldset>
      <button class="btn btn-ink" type="submit">Reserve this copy</button>
    </form>
    ${holdPickupScript()}`;
}

function holdPickupScript() {
  return `<script>
      (function () {
        const form = document.getElementById("hold-form");
        if (!form) return;
        const dateField = document.getElementById("hold-date-field");
        const dateInput = document.getElementById("hold-pickup-date");
        function sync() {
          const later = form.querySelector('input[name="pickup_when"][value="later"]').checked;
          dateField.hidden = !later;
          dateInput.required = later;
          if (!later) dateInput.value = dateInput.min;
        }
        form.querySelectorAll('input[name="pickup_when"]').forEach((input) => {
          input.addEventListener("change", sync);
        });
        sync();
      })();
    </script>`;
}

export function renderBook(book, { error = "", values = {}, related = [], action = "hold", cartCount = 0 } = {}) {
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
    cartCount,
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
          ${addForm(book)}
          ${holdForm(book, action === "hold" ? values : {})}
          <p class="fine">Used copy from the shop shelf. Add it to the cart, then checkout takes the buyer, the shipping address, and the card. A hold keeps one copy until pickup, and the desk takes payment then.</p>
        </div>
      </article>
      ${neighbors}`,
  });
}

export function renderCart({ items = [], notices = [], error = "", cartCount = 0 } = {}) {
  const alerts = [error, ...notices].filter(Boolean);
  const alert = alerts.map((note) => `<p class="form-error" role="alert">${escapeHtml(note)}</p>`).join("");
  if (!items.length) {
    return shell({
      heading: "Cart",
      current: "cart",
      cartCount,
      main: `<div class="wrap page-pad not-found">
          <p class="kicker">Cart</p>
          <h1>The cart is empty.</h1>
          ${alert}
          <a class="btn btn-yellow" href="/books">Back to the shelf</a>
        </div>`,
    });
  }
  const quote = quoteCart(items, 0);
  return shell({
    heading: "Cart",
    current: "cart",
    cartCount,
    main: `<div class="wrap page-pad">
        <header class="page-head">
          <p class="kicker">Cart</p>
          <h1>In the trap.</h1>
        </header>
        ${alert}
        <div class="checkout">
          <div class="checkout-main">
            <div class="checkout-block">
              <ul class="lines">${cartLines(items, { editable: true })}</ul>
            </div>
          </div>
          <aside class="checkout-side">
            <h2>Books</h2>
            <p class="summary-total"><span>Subtotal</span><span>${escapeHtml(money(quote.subtotal))}</span></p>
            <p class="fine">Tax is 6% of the books. Shipping is chosen at checkout.</p>
            <a class="btn btn-yellow" href="/checkout">Checkout</a>
          </aside>
        </div>
      </div>`,
  });
}

export function renderCheckout({ items = [], error = "", values = {}, cartCount = 0 } = {}) {
  if (!items.length) {
    return shell({
      heading: "Checkout",
      current: "cart",
      cartCount,
      main: `<div class="checkout-wrap">
          <p class="kicker">Checkout</p>
          <h1>The cart is empty.</h1>
          ${error ? `<p class="checkout-error" role="alert">${escapeHtml(error)}</p>` : ""}
          <a class="btn btn-yellow" href="/books">Back to the shelf</a>
        </div>`,
    });
  }

  const methodId = SHIPPING_METHODS.some((method) => method.id === values.shipping_method)
    ? values.shipping_method
    : "media";
  const method = SHIPPING_METHODS.find((item) => item.id === methodId);
  const quote = quoteCart(items, method.cents);
  const same = values.ship_same !== false;
  const choices = SHIPPING_METHODS.map(
    (item) => `<label>
        <input type="radio" name="shipping_method" value="${item.id}"${item.id === methodId ? " checked" : ""} required />
        <span>${escapeHtml(item.label)} · ${escapeHtml(money(item.cents))}</span>
      </label>`,
  ).join("");
  const alert = error ? `<p class="checkout-error" role="alert">${escapeHtml(error)}</p>` : "";

  return shell({
    heading: "Checkout",
    current: "cart",
    cartCount,
    main: `<div class="checkout-wrap">
        <p class="kicker">Checkout</p>
        <h1>Pay and ship it.</h1>
        ${alert}
        <form class="checkout" method="post" action="/checkout" autocomplete="on">
          <div class="checkout-main">
            <fieldset class="checkout-block">
              <legend>Buyer</legend>
              <div class="address-grid">
                ${textField("Name", "name", values.name, { span: true, autocomplete: "name" })}
                ${textField("Email", "email", values.email, { type: "email", autocomplete: "email", max: 120 })}
                ${textField("Phone", "phone", values.phone, { type: "tel", required: false, autocomplete: "tel", max: 20 })}
              </div>
            </fieldset>
            <fieldset class="checkout-block">
              <legend>Your address</legend>
              <div class="address-grid">
                ${textField("Street", "bill_line1", values.bill_line1, { span: true, autocomplete: "billing address-line1" })}
                ${textField("Apartment, suite", "bill_line2", values.bill_line2, { span: true, required: false, autocomplete: "billing address-line2" })}
                ${textField("City", "bill_city", values.bill_city, { autocomplete: "billing address-level2" })}
                ${textField("State / region", "bill_region", values.bill_region, { max: 40, autocomplete: "billing address-level1" })}
                ${textField("Postal code", "bill_postal", values.bill_postal, { max: 12, autocomplete: "billing postal-code" })}
                ${countryField("bill_country", values.bill_country, "billing country-name")}
              </div>
            </fieldset>
            <fieldset class="checkout-block">
              <legend>Shipping</legend>
              <label class="same-ship">
                <input type="checkbox" name="ship_same" value="1"${same ? " checked" : ""} />
                Same as above address
              </label>
              <div class="address-grid" id="ship-address">
                ${textField("Street", "ship_line1", values.ship_line1, { span: true, required: false, autocomplete: "shipping address-line1" })}
                ${textField("Apartment, suite", "ship_line2", values.ship_line2, { span: true, required: false, autocomplete: "shipping address-line2" })}
                ${textField("City", "ship_city", values.ship_city, { required: false, autocomplete: "shipping address-level2" })}
                ${textField("State / region", "ship_region", values.ship_region, { max: 40, required: false, autocomplete: "shipping address-level1" })}
                ${textField("Postal code", "ship_postal", values.ship_postal, { max: 12, required: false, autocomplete: "shipping postal-code" })}
                ${countryField("ship_country", values.ship_country || values.bill_country, "shipping country-name")}
              </div>
              <div class="choice-row" role="radiogroup" aria-label="Shipping method">${choices}</div>
              <p class="fine">Media Mail is the slow book rate. Ground is faster. Tax is 6% of the books, not the postage.</p>
            </fieldset>
            <fieldset class="checkout-block">
              <legend>Card</legend>
              <div class="address-grid">
                ${textField("Name on card", "card_name", values.card_name, { span: true, autocomplete: "cc-name" })}
                <label class="field span-2">Card number
                  <input name="card_number" inputmode="numeric" autocomplete="cc-number" required maxlength="24" placeholder="4242 4242 4242 4242" />
                </label>
                <label class="field">Month
                  <select name="exp_month" autocomplete="cc-exp-month" required>${monthOptions(values.exp_month)}</select>
                </label>
                <label class="field">Year
                  <select name="exp_year" autocomplete="cc-exp-year" required>${yearOptions(values.exp_year)}</select>
                </label>
                <label class="field">Security code
                  <input name="cvc" inputmode="numeric" autocomplete="cc-csc" required maxlength="3" />
                </label>
              </div>
              <p class="fine">The sandbox Visa test card is 4242 4242 4242 4242. Any future expiration and any 3-digit code will do. The card number and the security code are not stored.</p>
            </fieldset>
            <button class="btn btn-yellow" type="submit">Place order</button>
          </div>
          <aside class="checkout-side">
            <h2>Your order</h2>
            <ul class="lines">${cartLines(items)}</ul>
            ${tally(quote)}
          </aside>
        </form>
        ${shippingScript(quote.subtotal, quote.tax)}
        ${sameAddressScript()}
      </div>`,
  });
}

export function renderPurchaseConfirmation({
  name,
  email,
  lines = [],
  subtotal_cents,
  shipping_cents,
  shipping_label,
  tax_cents,
  total_cents,
  card_last4,
  ship_lines = [],
  bill_lines = [],
  mailed,
  cartCount = 0,
}) {
  const mailLine = mailed
    ? `A receipt was sent to ${email}.`
    : "The receipt email could not be sent. This sale still stands.";
  const sameAddress = ship_lines.join("\n") === bill_lines.join("\n");
  return shell({
    heading: "Sale confirmed",
    cartCount,
    main: `<div class="receipt-wrap">
        <p class="kicker">Paid</p>
        <article class="receipt">
          <h1>Sold to ${escapeHtml(name)}</h1>
          <ul class="lines">${soldLines(lines)}</ul>
          ${tally({
            subtotal: subtotal_cents,
            shipping: shipping_cents,
            tax: tax_cents,
            total: total_cents,
          })}
          <p>Charged ${escapeHtml(money(total_cents))} to the card ending ${escapeHtml(card_last4)}.</p>
          <p>Ships by ${escapeHtml(shipping_label)}.</p>
          <p class="kicker">Ships to</p>
          ${addressLines(ship_lines)}
          ${sameAddress ? "" : `<p class="kicker">Billed to</p>${addressLines(bill_lines)}`}
          <p>${escapeHtml(mailLine)}</p>
          <a class="btn btn-ink" href="/books">Back to the shelf</a>
        </article>
      </div>`,
  });
}

function textField(label, name, value, { type = "text", required = true, max = 80, autocomplete = "", span = false } = {}) {
  const classes = span ? "field span-2" : "field";
  const req = required ? " required" : "";
  const auto = autocomplete ? ` autocomplete="${escapeHtml(autocomplete)}"` : "";
  return `<label class="${classes}">${escapeHtml(label)}
        <input name="${escapeHtml(name)}" type="${type}" maxlength="${max}" value="${escapeHtml(value ?? "")}"${req}${auto} />
      </label>`;
}

function countryField(name, selected, autocomplete) {
  const current = COUNTRIES.includes(selected) ? selected : "United States";
  const options = COUNTRIES.map(
    (country) =>
      `<option value="${escapeHtml(country)}"${country === current ? " selected" : ""}>${escapeHtml(country)}</option>`,
  ).join("");
  return `<label class="field span-2">Country
      <select name="${escapeHtml(name)}" autocomplete="${escapeHtml(autocomplete)}" required>${options}</select>
    </label>`;
}

function monthOptions(selected) {
  const current = /^(0[1-9]|1[0-2])$/.test(selected || "")
    ? selected
    : String(new Date().getMonth() + 1).padStart(2, "0");
  return Array.from({ length: 12 }, (_, index) => {
    const value = String(index + 1).padStart(2, "0");
    return `<option value="${value}"${value === current ? " selected" : ""}>${value}</option>`;
  }).join("");
}

function yearOptions(selected) {
  const start = new Date().getFullYear();
  const year = Number(selected);
  const current = year >= start && year <= start + 11 ? String(year) : String(start);
  return Array.from({ length: 12 }, (_, index) => {
    const value = String(start + index);
    return `<option value="${value}"${value === current ? " selected" : ""}>${value}</option>`;
  }).join("");
}

function addressLines(lines) {
  return lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");
}

function tally(quote) {
  return `<dl class="tally">
      <div><dt>Subtotal</dt><dd>${escapeHtml(money(quote.subtotal))}</dd></div>
      <div><dt>Shipping</dt><dd id="ship-amt">${escapeHtml(money(quote.shipping))}</dd></div>
      <div><dt>Tax</dt><dd>${escapeHtml(money(quote.tax))}</dd></div>
      <div><dt>Total</dt><dd id="total-amt">${escapeHtml(money(quote.total))}</dd></div>
    </dl>`;
}

function sameAddressScript() {
  return `<script>
    (function () {
      const box = document.querySelector('input[name="ship_same"]');
      const grid = document.getElementById("ship-address");
      const pairs = [
        ["bill_line1", "ship_line1"],
        ["bill_line2", "ship_line2"],
        ["bill_city", "ship_city"],
        ["bill_region", "ship_region"],
        ["bill_postal", "ship_postal"],
        ["bill_country", "ship_country"],
      ];
      if (!box || !grid) return;
      const fields = pairs.map(([from, to]) => ({
        source: document.querySelector('[name="' + from + '"]'),
        target: document.querySelector('[name="' + to + '"]'),
      }));
      function copy() {
        fields.forEach(({ source, target }) => {
          if (source && target) target.value = source.value;
        });
      }
      function lock(on) {
        grid.classList.toggle("is-locked", on);
        fields.forEach(({ target }) => {
          if (!target) return;
          if (target.tagName === "SELECT") target.disabled = on;
          else target.readOnly = on;
        });
      }
      function apply() {
        if (box.checked) copy();
        lock(box.checked);
      }
      box.addEventListener("change", apply);
      fields.forEach(({ source }) => {
        if (!source) return;
        source.addEventListener("input", () => {
          if (box.checked) copy();
        });
        source.addEventListener("change", () => {
          if (box.checked) copy();
        });
      });
      apply();
    }());
  </script>`;
}

function shippingScript(subtotal, tax) {
  const rates = Object.fromEntries(SHIPPING_METHODS.map((method) => [method.id, method.cents]));
  return `<script>
    (function () {
      const rates = ${JSON.stringify(rates)};
      const merchandise = ${Number(subtotal) || 0};
      const tax = ${Number(tax) || 0};
      const money = (cents) => "$" + Math.trunc(Math.abs(cents) / 100) + "." + String(Math.abs(cents) % 100).padStart(2, "0");
      const ship = document.getElementById("ship-amt");
      const total = document.getElementById("total-amt");
      function paint() {
        const picked = document.querySelector('input[name="shipping_method"]:checked');
        const cents = rates[picked ? picked.value : "media"] ?? 0;
        if (ship) ship.textContent = money(cents);
        if (total) total.textContent = money(merchandise + tax + cents);
      }
      document.querySelectorAll('input[name="shipping_method"]').forEach((input) => {
        input.addEventListener("change", paint);
      });
      paint();
    }());
  </script>`;
}

function cartLines(items, { editable = false } = {}) {
  return items
    .map((item) => {
      const controls = editable
        ? `<form method="post" action="/cart">
            <input type="hidden" name="sku" value="${escapeHtml(item.sku)}" />
            <label class="line-qty">Copies
              <input name="quantity" inputmode="numeric" value="${escapeHtml(item.quantity)}" maxlength="2" />
            </label>
            <button class="btn btn-small btn-ink" name="intent" value="set" type="submit">Update</button>
            <button class="text-button" name="intent" value="remove" type="submit">Remove</button>
          </form>`
        : `<p class="fine">${escapeHtml(item.quantity)} × ${escapeHtml(money(item.price_cents))}</p>`;
      return `<li class="line">
        <a class="line-cover" href="${bookHref(item)}">${cover(item)}</a>
        <div class="line-main">
          <h3><a href="${bookHref(item)}">${escapeHtml(item.title)}</a></h3>
          <p class="author">${escapeHtml(item.author)}</p>
          ${controls}
        </div>
        <div class="line-side">
          <span class="price">${escapeHtml(money(item.line_total_cents))}</span>
        </div>
      </li>`;
    })
    .join("");
}

function soldLines(lines) {
  return lines
    .map(
      (item) => `<li class="line line-plain">
        <div class="line-main">
          <h3>${escapeHtml(item.title)}</h3>
          <p class="author">${escapeHtml(item.author)}</p>
        </div>
        <div class="line-side">
          <span class="price">${escapeHtml(money(item.line_total_cents))}</span>
          <span class="fine">${escapeHtml(item.quantity)} × ${escapeHtml(money(item.price_cents))}</span>
        </div>
      </li>`,
    )
    .join("");
}

export function renderHoldConfirmation({ name, email, pickup, book, mailed, cartCount = 0 }) {
  const mailLine = mailed
    ? `A confirmation was sent to ${email}.`
    : "The confirmation email could not be sent. This copy is still held.";
  return shell({
    heading: "Hold confirmed",
    cartCount,
    main: `<div class="receipt-wrap">
        <p class="kicker">Order confirmed</p>
        <article class="receipt">
          <h1>Held for ${escapeHtml(name)}</h1>
          <p class="blurb-lg">${escapeHtml(book.title)} is reserved for pickup ${escapeHtml(formatPickupPhrase(pickup))}.</p>
          <p>${escapeHtml(mailLine)}</p>
          <a class="btn btn-ink" href="${bookHref(book)}">Back to the book</a>
        </article>
      </div>`,
  });
}

export function renderPress({ cartCount = 0 } = {}) {
  return shell({
    heading: "The Press",
    current: "press",
    cartCount,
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

export function renderMissing({ cartCount = 0 } = {}) {
  return shell({
    heading: "Lost in the margin",
    cartCount,
    main: `<div class="wrap page-pad not-found">
        <p class="kicker">Missing edition</p>
        <h1>That one isn't on the table.</h1>
        <p>That copy is not on the shelf.</p>
        <a class="btn btn-yellow" href="/books">Return to the shelf</a>
      </div>`,
  });
}

export function renderUnavailable({ cartCount = 0 } = {}) {
  return shell({
    heading: "The Ink Trap",
    cartCount,
    main: `<div class="wrap page-pad not-found">
        <p class="kicker">The shelf</p>
        <h1>The Ink Trap</h1>
        <p class="lede">Database unavailable. The shop cannot read the shelf.</p>
      </div>`,
  });
}
