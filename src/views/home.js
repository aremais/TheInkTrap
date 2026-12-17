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
       <label>Add stock <input name="add_stock" id="book-stock" type="number" inputmode="numeric" min="0" step="1" placeholder="0" /></label>
       <p id="stock-on-hand" class="quiet" hidden></p>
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

function locked(title, note) {
  return frame(title, `<p>${escapeHtml(note)}</p><p class="mark">Sign in to open</p>`);
}

function searchScreen(staff) {
  if (!staff) return locked("Search", "Title, author, or SKU. Stock on each hit.");
  return frame(
    "Search",
    `<p>Title, author, or SKU. A partial word matches. Each hit shows the stock on hand.</p>
     <form id="search-form" class="tool-form">
       <div class="search-row">
         <label>Find a book
           <input id="search-q" name="q" placeholder="Title, author, or SKU" maxlength="80" />
         </label>
         <button type="submit">Search</button>
       </div>
     </form>
     <p id="search-msg" class="form-error" role="status"></p>
     <div id="search-hits" class="catalog-list"></div>`,
    { live: true, wide: true },
  );
}

function importScreen(staff) {
  if (!staff) return locked("Import", "CSV template, then validate and save. Manager only.");
  return frame(
    "Import",
    `<p>Download the template or the logbook sample, then upload the CSV. Valid rows are saved. Rejected rows stay out of the catalog and are written to an error report.</p>
     <div class="import-actions">
       <a class="button" href="/api/import/template">Download template</a>
       <a class="button" href="/api/import/sample">Download logbook sample</a>
     </div>
     <form id="import-form" class="tool-form">
       <label>CSV file <input id="import-file" name="file" type="file" accept=".csv,text/csv" required /></label>
       <button type="submit">Validate and save</button>
     </form>
     <p id="import-msg" class="form-error" role="status"></p>
     <div id="import-errors"></div>`,
    { live: true, wide: true },
  );
}

function saleScreen(staff) {
  if (!staff) return locked("Sale", "Lines, tax, and total.");
  return frame(
    "Sale",
    `<p>Add a line by SKU or from Search. The cart shows each line, 6% tax, and the total. Change price needs a manager password.</p>
     <form id="sku-form" class="tool-form">
       <div class="search-row">
         <label>SKU <input id="sale-sku" name="sku" placeholder="IT-1001" maxlength="40" /></label>
         <button type="submit">Add</button>
       </div>
     </form>
     <p id="sale-msg" class="form-error" role="status"></p>
     <div id="sale-lines" class="catalog-list"><p>Loading the open sale...</p></div>
     <dialog id="price-dialog" class="desk-dialog">
       <form id="price-form" class="tool-form" method="dialog">
         <h3>Change price</h3>
         <p id="price-dialog-title" class="quiet"></p>
         <input type="hidden" id="price-line-id" />
         <label>New price ($) <input id="price-new" name="price" inputmode="decimal" required /></label>
         <div id="price-manager-fields" class="grid-2"${staff.role === "manager" ? " hidden" : ""}>
           <label>Manager username <input id="price-username" name="username" autocomplete="username" maxlength="80"${staff.role === "manager" ? "" : " required"} /></label>
           <label>Manager password <input id="price-password" name="password" type="password" autocomplete="current-password" maxlength="200"${staff.role === "manager" ? "" : " required"} /></label>
         </div>
         <p id="price-dialog-msg" class="form-error" role="status"></p>
         <div class="search-row">
           <button type="submit">Save price</button>
           <button type="button" class="mini-btn" id="price-dialog-cancel">Cancel</button>
         </div>
       </form>
     </dialog>`,
    { live: true, wide: true },
  );
}

function cardMonthOptions() {
  const current = String(new Date().getMonth() + 1).padStart(2, "0");
  return Array.from({ length: 12 }, (_, index) => {
    const value = String(index + 1).padStart(2, "0");
    return `<option value="${value}"${value === current ? " selected" : ""}>${value}</option>`;
  }).join("");
}

function cardYearOptions() {
  const start = new Date().getFullYear();
  return Array.from({ length: 12 }, (_, index) => {
    const value = String(start + index);
    return `<option value="${value}"${index === 0 ? " selected" : ""}>${value}</option>`;
  }).join("");
}

function paymentScreen(staff) {
  if (!staff) return locked("Payment", "Cash with change due, or card.");
  return frame(
    "Payment",
    `<p>Choose how the customer is paying, then enter that tender.</p>
     <div id="pay-chooser" class="pay-chooser" role="group" aria-label="Payment method">
       <button type="button" class="pay-choice" data-pay-method="cash">Cash</button>
       <button type="button" class="pay-choice" data-pay-method="card">Credit / Debit</button>
       <button type="button" class="pay-choice" data-pay-method="gift">Gift Card</button>
     </div>
     <div id="pay-panel-cash" class="pay-panel" hidden>
       <p class="quiet"><button type="button" class="mini-btn" data-pay-back>Change method</button></p>
       <form id="cash-form" class="tool-form">
         <div class="search-row">
           <label>Cash tendered ($) <input id="cash-tendered" inputmode="decimal" placeholder="20.00" /></label>
           <button type="submit">Take cash</button>
         </div>
       </form>
     </div>
     <div id="pay-panel-card" class="pay-panel" hidden>
       <p class="quiet"><button type="button" class="mini-btn" data-pay-back>Change method</button></p>
       <form id="card-form" class="tool-form">
         <div class="grid-2">
           <label>Full name <input id="card-name" autocomplete="cc-name" maxlength="80" required /></label>
           <label>Card number <input id="card-number" inputmode="numeric" autocomplete="cc-number" maxlength="23" placeholder="4242 4242 4242 4242" required /></label>
           <label>Expiration month
             <select id="card-exp-month" autocomplete="cc-exp-month" required>${cardMonthOptions()}</select>
           </label>
           <label>Expiration year
             <select id="card-exp-year" autocomplete="cc-exp-year" required>${cardYearOptions()}</select>
           </label>
           <label>CVV <input id="card-cvc" inputmode="numeric" autocomplete="cc-csc" maxlength="3" required /></label>
         </div>
         <button type="submit">Charge card</button>
         <p class="quiet">Sandbox Visa: 4242 4242 4242 4242. Any future expiration and any 3-digit CVV. The card number and CVV are not stored.</p>
       </form>
     </div>
     <div id="pay-panel-gift" class="pay-panel" hidden>
       <p class="quiet"><button type="button" class="mini-btn" data-pay-back>Change method</button></p>
       <form id="gift-form" class="tool-form">
         <label>Gift card number <input id="gift-number" inputmode="numeric" maxlength="24" placeholder="Gift card number" required /></label>
         <button type="submit">Apply gift card</button>
         <p class="quiet">Gift cards are not accepted on this register yet.</p>
       </form>
     </div>
     <p id="pay-msg" class="form-error" role="status"></p>`,
    { live: true, wide: true },
  );
}

function stockScreen(staff) {
  if (!staff) return locked("Stock", "A completed sale reduces the count.");
  return frame(
    "Stock",
    `<p>A completed sale reduces the count in the same save. A sale at zero stock is refused.</p>
     <div id="stock-lines" class="catalog-list"><p>No completed sale yet.</p></div>`,
    { live: true, wide: true },
  );
}

function supplierScreen(staff) {
  if (!staff) return locked("Suppliers", "Publisher, manufacturer, and supplier contacts.");
  return frame(
    "Suppliers",
    `<p>Add and edit a publisher, a manufacturer, or a supplier. Search finds a name, a contact, an email, or a phone. A supplier that already has a purchase order cannot be deleted.</p>
     <p id="supplier-msg" class="form-error" role="status"></p>
     <form id="supplier-form" class="catalog-form">
       <input type="hidden" id="supplier-id" />
       <div class="grid-2">
         <label>Kind
           <select name="kind" id="supplier-kind" required>
             <option value="publisher">Publisher</option>
             <option value="manufacturer">Manufacturer</option>
             <option value="supplier" selected>Supplier</option>
           </select>
         </label>
         <label>Name <input name="name" id="supplier-name" required maxlength="120" /></label>
         <label>Contact <input name="contact_name" id="supplier-contact" maxlength="120" /></label>
         <label>Email <input name="email" id="supplier-email" type="email" maxlength="120" /></label>
         <label>Phone <input name="phone" id="supplier-phone" maxlength="40" /></label>
         <label>Address <input name="address" id="supplier-address" maxlength="240" /></label>
       </div>
       <label>Notes <input name="notes" id="supplier-notes" maxlength="500" /></label>
       <div class="grid-2">
         <button type="submit" id="supplier-submit">Add supplier</button>
         <button type="button" id="supplier-cancel" hidden>Cancel edit</button>
       </div>
     </form>
     <form id="supplier-search" class="tool-form">
       <div class="search-row">
         <label>Find a supplier
           <input id="supplier-q" placeholder="Name, contact, email, or phone" maxlength="80" />
         </label>
         <button type="submit">Search</button>
       </div>
     </form>
     <div id="supplier-list" class="catalog-list"><p>Loading suppliers...</p></div>`,
    { live: true, wide: true },
  );
}

function purchaseOrderScreen(staff) {
  if (!staff) return locked("Purchase orders", "Choose a supplier, add titles, and print or email the order.");
  return frame(
    "Purchase orders",
    `<p>Choose a supplier and add titles. Low stock lists copies with one or none on hand. Status is Draft, Sent, Partially Received, Received, or Cancelled. Print the order, or email it to the supplier.</p>
     <p id="po-msg" class="form-error" role="status"></p>
     <form id="po-start" class="tool-form">
       <div class="search-row">
         <label>Supplier <select id="po-supplier" required></select></label>
         <button type="submit">Start order</button>
       </div>
     </form>
     <div id="po-orders" class="catalog-list"></div>
     <div id="po-detail" hidden>
       <p id="po-heading"></p>
       <form id="po-status-form" class="tool-form">
         <div class="search-row">
           <label>Status
             <select id="po-status">
               <option>Draft</option>
               <option>Sent</option>
               <option>Partially Received</option>
               <option>Received</option>
               <option>Cancelled</option>
             </select>
           </label>
           <button type="submit">Update status</button>
         </div>
       </form>
       <form id="po-line-form" class="tool-form">
         <div class="search-row">
           <label>SKU <input id="po-sku" placeholder="IT-1050" maxlength="40" /></label>
           <label>Qty <input id="po-qty" inputmode="numeric" value="1" maxlength="3" /></label>
           <button type="submit">Add line</button>
         </div>
       </form>
       <p class="quiet"><a id="po-print" href="/staff" target="_blank">Print</a></p>
       <button type="button" id="po-email">Email order</button>
       <div id="po-lines" class="catalog-list"></div>
     </div>
     <p class="quiet">Low stock</p>
     <div id="po-suggestions" class="catalog-list"><p>Loading low stock...</p></div>`,
    { live: true, wide: true },
  );
}

function receivingScreen(staff) {
  if (!staff) return locked("Receiving", "Enter what arrived, then confirm the receipt.");
  return frame(
    "Receiving",
    `<p>Select a purchase order and enter the quantity that arrived on each line. Confirm receipt adds those quantities to stock, flags shortages and overages, and sets the status to Partially Received or Received.</p>
     <p id="recv-msg" class="form-error" role="status"></p>
     <form id="recv-form" class="tool-form">
       <label>Purchase order <select id="recv-order"><option value="">Loading orders...</option></select></label>
       <div id="recv-lines" class="catalog-list"><p>No purchase orders yet.</p></div>
       <button type="submit" id="recv-confirm" hidden>Confirm receipt</button>
     </form>
     <div id="recv-flags"></div>`,
    { live: true, wide: true },
  );
}

function receiptScreen(staff) {
  if (!staff) return locked("Receipts", "Print or email the sale receipt.");
  return frame(
    "Receipts",
    `<p>A completed sale keeps a receipt with the store, the lines, tax, the total, and the payment. Print it, or email it to the address you enter. The saved receipt can be printed again.</p>
     <p id="receipt-msg" class="form-error" role="status"></p>
     <div id="receipt-list" class="catalog-list"><p>No receipts yet.</p></div>`,
    { live: true, wide: true },
  );
}

function endOfDayScreen(staff) {
  if (!staff) return locked("End of day", "Daily sales totals. Manager only.");
  return frame(
    "End of day",
    `<p>Choose a date. The totals count completed sales: how many, the revenue, and the cash versus card split.</p>
     <form id="eod-form" class="tool-form">
       <div class="search-row">
         <label>Date <input id="eod-date" type="date" required /></label>
         <button type="submit">Show day</button>
       </div>
     </form>
     <p id="eod-msg" class="form-error" role="status"></p>
     <div id="eod-totals" class="catalog-list"></div>
     <p><a id="eod-csv" href="/api/end-of-day/export">Download CSV</a></p>`,
    { live: true, wide: true },
  );
}

function pickupScreen(staff) {
  if (!staff) {
    return frame(
      "Pickup",
      `<p>Customer holds: a name, an email, and a pickup choice. The queue marks an order ready, then opens it on the register.</p><p class="mark">Sign in to open</p>`,
    );
  }
  return frame(
    "Pickup",
    `<p>Holds from the shop. Mark an order ready, then open it on the register when the customer picks it up. A failed email stays on the order.</p>
     <p id="pickup-msg" class="form-error" role="status"></p>
     <div id="pickup-list" class="catalog-list"><p>No holds yet.</p></div>`,
    { live: true, wide: true },
  );
}

function cashierFrames(staff) {
  return [
    searchScreen(staff),
    saleScreen(staff),
    paymentScreen(staff),
    pickupScreen(staff),
    receiptScreen(staff),
    stockScreen(staff),
  ].join("");
}

function managerFrames(staff) {
  return [
    catalogScreen(staff),
    searchScreen(staff),
    importScreen(staff),
    saleScreen(staff),
    paymentScreen(staff),
    pickupScreen(staff),
    receiptScreen(staff),
    stockScreen(staff),
    supplierScreen(staff),
    purchaseOrderScreen(staff),
    receivingScreen(staff),
    endOfDayScreen(staff),
  ].join("");
}

function laterFrames(staff) {
  if (!staff) return "";
  if (staff.role === "manager") return managerFrames(staff);
  return cashierFrames(staff);
}

function staffScript(staff) {
  return `<script>
      const staffRole = ${JSON.stringify(staff?.role || "")};
      const isManager = staffRole === "manager";
      const form = document.getElementById("catalog-form");
      const listEl = document.getElementById("catalog-list");
      const msgEl = document.getElementById("catalog-msg");
      const submitBtn = document.getElementById("catalog-submit");
      const cancelBtn = document.getElementById("catalog-cancel");
      const searchForm = document.getElementById("search-form");
      const searchMsg = document.getElementById("search-msg");
      const searchHits = document.getElementById("search-hits");
      const saleMsg = document.getElementById("sale-msg");
      const saleLines = document.getElementById("sale-lines");
      const skuForm = document.getElementById("sku-form");
      const cashForm = document.getElementById("cash-form");
      const cardForm = document.getElementById("card-form");
      const payMsg = document.getElementById("pay-msg");
      const stockLines = document.getElementById("stock-lines");
      const importForm = document.getElementById("import-form");

      function esc(value) {
        return String(value == null ? "" : value)
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;")
          .replaceAll('"', "&quot;");
      }

      function money(cents) {
        return "$" + (Number(cents) / 100).toFixed(2);
      }

      async function loadBooks() {
        if (!form) return;
        const res = await fetch("/api/books");
        if (!res.ok) return;
        const books = await res.json();
        listEl.innerHTML = books.map((b) =>
          '<div class="book-row"><div><strong>' + esc(b.title) + "</strong> — " + esc(b.author) +
          "<br/><small>" + esc(b.sku) + " · " + esc(b.edition) + " · " + esc(b.condition_grade) +
          " · " + money(b.price_cents) + " · Stock: " + esc(b.stock_count ?? 0) +
          '</small></div><div class="book-actions"><button type="button" class="mini-btn" data-edit="' +
          esc(b.id) + '">Edit</button><button type="button" class="mini-btn" data-del="' +
          esc(b.id) + '">Delete</button></div></div>'
        ).join("");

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
            document.getElementById("book-stock").value = "";
            const onHand = document.getElementById("stock-on-hand");
            const copies = Number(book.stock_count || 0);
            onHand.hidden = false;
            onHand.textContent = copies + " on hand. The number above is added to that count.";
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

      if (form) {
        function resetForm() {
          form.reset();
          document.getElementById("book-id").value = "";
          document.getElementById("stock-on-hand").hidden = true;
          document.getElementById("stock-on-hand").textContent = "";
          submitBtn.textContent = "Add Book";
          cancelBtn.hidden = true;
        }

        cancelBtn.addEventListener("click", resetForm);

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
      }

      const priceDialog = document.getElementById("price-dialog");
      const priceForm = document.getElementById("price-form");
      const priceDialogMsg = document.getElementById("price-dialog-msg");

      function closePriceDialog() {
        if (priceDialog.open) priceDialog.close();
        priceDialogMsg.textContent = "";
        priceForm.reset();
        document.getElementById("price-line-id").value = "";
      }

      function renderSale(sale) {
        const lines = sale.lines || [];
        if (!lines.length) {
          saleLines.innerHTML = "<p>No books on this sale yet.</p>";
          return;
        }
        saleLines.innerHTML = lines.map((line) =>
          '<div class="book-row" data-sale-line="' + esc(line.id) + '"><div><strong>' + esc(line.title) + "</strong><br/><small>" +
          esc(line.sku) + " · Qty " + esc(line.quantity) + " · " + money(line.unit_price_cents) +
          " each · " + money(line.line_total_cents) +
          '</small></div><div class="book-actions"><button type="button" class="mini-btn" data-price-edit="' +
          esc(line.id) + '" data-title="' + esc(line.title) + '" data-price="' +
          esc((Number(line.unit_price_cents) / 100).toFixed(2)) +
          '">Change price</button></div></div>'
        ).join("") +
          '<p class="quiet">Subtotal ' + money(sale.subtotal_cents) +
          " · Tax " + esc(sale.tax_percent) + "% " + money(sale.tax_cents) +
          " · Total " + money(sale.total_cents) + "</p>";
      }

      function renderStock(sale) {
        const lines = sale && sale.status === "completed" ? sale.lines || [] : [];
        if (!lines.length) {
          stockLines.innerHTML = "<p>No completed sale yet.</p>";
          return;
        }
        stockLines.innerHTML = lines.map((line) =>
          "<p><strong>" + esc(line.title) + "</strong> now has " + esc(line.stock_count) + " on hand.</p>"
        ).join("");
      }

      async function addSku(sku, msgEl) {
        const res = await fetch("/api/sales/open/items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sku: sku }),
        });
        const data = await res.json();
        if (!res.ok) {
          msgEl.textContent = data.error || "Could not add that book.";
          return;
        }
        msgEl.textContent = "Added " + sku + " to the sale.";
        if (msgEl !== saleMsg) saleMsg.textContent = "";
        renderSale(data);
      }

      async function loadSale() {
        const res = await fetch("/api/sales/open");
        if (!res.ok) return;
        renderSale(await res.json());
      }

      searchForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const q = document.getElementById("search-q").value.trim();
        if (!q) {
          searchMsg.textContent = "Enter a title, author, or SKU.";
          searchHits.innerHTML = "";
          return;
        }
        const res = await fetch("/api/search?q=" + encodeURIComponent(q));
        const books = await res.json();
        if (!res.ok) {
          searchMsg.textContent = books.error || "Search failed.";
          return;
        }
        searchMsg.textContent = books.length ? books.length + " found." : "No book matches that.";
        searchHits.innerHTML = books.map((book) => {
          const add = book.stock_count > 0
            ? '<button type="button" class="mini-btn" data-add="' + esc(book.sku) + '">Add to sale</button>'
            : '<span class="mark">Out of stock</span>';
          return '<div class="book-row"><div><strong>' + esc(book.title) + "</strong> — " + esc(book.author) +
            "<br/><small>" + esc(book.sku) + " · Stock: " + esc(book.stock_count) + " · " +
            money(book.price_cents) + '</small></div><div class="book-actions">' + add + "</div></div>";
        }).join("");
      });

      searchHits.addEventListener("click", (event) => {
        const btn = event.target.closest("[data-add]");
        if (!btn) return;
        addSku(btn.dataset.add, searchMsg);
      });

      skuForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const input = document.getElementById("sale-sku");
        const sku = input.value.trim();
        if (!sku) {
          saleMsg.textContent = "Enter a SKU.";
          return;
        }
        addSku(sku, saleMsg);
        input.value = "";
      });

      saleLines.addEventListener("click", (event) => {
        const edit = event.target.closest("[data-price-edit]");
        if (!edit) return;
        document.getElementById("price-line-id").value = edit.dataset.priceEdit;
        document.getElementById("price-dialog-title").textContent = edit.dataset.title || "";
        document.getElementById("price-new").value = edit.dataset.price || "";
        document.getElementById("price-username").value = "";
        document.getElementById("price-password").value = "";
        priceDialogMsg.textContent = "";
        priceDialog.showModal();
        document.getElementById("price-new").focus();
      });

      document.getElementById("price-dialog-cancel").addEventListener("click", () => {
        closePriceDialog();
      });

      priceDialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        closePriceDialog();
      });

      priceForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const lineId = document.getElementById("price-line-id").value;
        const payload = {
          price: document.getElementById("price-new").value,
        };
        if (!isManager) {
          payload.username = document.getElementById("price-username").value;
          payload.password = document.getElementById("price-password").value;
        }
        const res = await fetch("/api/sales/open/items/" + lineId, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          priceDialogMsg.textContent = data.error || "Could not change that price.";
          return;
        }
        closePriceDialog();
        saleMsg.textContent = data.message || "Price updated.";
        renderSale(data);
      });

      const payChooser = document.getElementById("pay-chooser");
      const payPanels = {
        cash: document.getElementById("pay-panel-cash"),
        card: document.getElementById("pay-panel-card"),
        gift: document.getElementById("pay-panel-gift"),
      };

      function showPayMethod(method) {
        payChooser.hidden = Boolean(method);
        Object.entries(payPanels).forEach(([key, panel]) => {
          if (!panel) return;
          panel.hidden = key !== method;
        });
        if (!method) payMsg.textContent = "";
      }

      payChooser.addEventListener("click", (event) => {
        const btn = event.target.closest("[data-pay-method]");
        if (!btn) return;
        showPayMethod(btn.dataset.payMethod);
      });

      document.querySelectorAll("[data-pay-back]").forEach((btn) => {
        btn.addEventListener("click", () => showPayMethod(null));
      });

      async function takePayment(body) {
        const res = await fetch("/api/sales/open/pay", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) {
          payMsg.textContent = data.error || "Payment failed.";
          return;
        }
        if (data.payment_method === "cash") {
          payMsg.innerHTML = "Sale saved. Change due " + money(data.change_due_cents) + '. <a href="/staff/receipts/' + esc(data.receipt_id) + '" target="_blank">Print receipt</a>.';
        } else {
          payMsg.innerHTML = "Sale saved. Card ending " + esc(data.card_last4) + '. <a href="/staff/receipts/' + esc(data.receipt_id) + '" target="_blank">Print receipt</a>.';
        }
        document.getElementById("cash-tendered").value = "";
        document.getElementById("card-name").value = "";
        document.getElementById("card-number").value = "";
        document.getElementById("card-cvc").value = "";
        const giftNumber = document.getElementById("gift-number");
        if (giftNumber) giftNumber.value = "";
        showPayMethod(null);
        renderStock(data);
        loadSale();
        loadBooks();
        loadReceipts();
      }

      cashForm.addEventListener("submit", (event) => {
        event.preventDefault();
        takePayment({
          method: "cash",
          tendered: document.getElementById("cash-tendered").value,
        });
      });

      cardForm.addEventListener("submit", (event) => {
        event.preventDefault();
        takePayment({
          method: "card",
          card_name: document.getElementById("card-name").value,
          card_number: document.getElementById("card-number").value,
          exp_month: document.getElementById("card-exp-month").value,
          exp_year: document.getElementById("card-exp-year").value,
          cvc: document.getElementById("card-cvc").value,
        });
      });

      const giftForm = document.getElementById("gift-form");
      if (giftForm) {
        giftForm.addEventListener("submit", (event) => {
          event.preventDefault();
          payMsg.textContent = "Gift cards are not accepted on this register yet.";
        });
      }

      if (importForm) {
        importForm.addEventListener("submit", async (event) => {
          event.preventDefault();
          const input = document.getElementById("import-file");
          const body = new FormData();
          body.append("file", input.files[0]);
          const res = await fetch("/api/import", { method: "POST", body });
          const data = await res.json();
          const errorsEl = document.getElementById("import-errors");
          if (!res.ok) {
            document.getElementById("import-msg").textContent = data.error || "Import failed.";
            errorsEl.innerHTML = "";
            return;
          }
          const saved = data.imported === 1 ? "1 book" : data.imported + " books";
          const skipped = data.skipped
            ? " " + data.skipped + (data.skipped === 1 ? " row is" : " rows are") + " in the error report."
            : "";
          document.getElementById("import-msg").textContent = "Saved " + saved + "." + skipped;
          const rows = (data.errors || []).map((item) =>
            "<p>Row " + esc(item.row) + " (" + esc(item.sku || "no SKU") + "): " + esc(item.error) + "</p>"
          ).join("");
          const download = data.errors && data.errors.length
            ? '<p><button type="button" id="import-report">Download error report</button></p>'
            : "";
          errorsEl.innerHTML = download + rows;
          const reportBtn = document.getElementById("import-report");
          if (reportBtn) {
            reportBtn.addEventListener("click", () => {
              const blob = new Blob([data.report], { type: "text/csv" });
              const link = document.createElement("a");
              link.href = URL.createObjectURL(blob);
              link.download = "import-errors.csv";
              link.click();
              URL.revokeObjectURL(link.href);
            });
          }
          if (data.imported) loadBooks();
        });
      }

      const supplierForm = document.getElementById("supplier-form");
      const supplierList = document.getElementById("supplier-list");
      const supplierMsg = document.getElementById("supplier-msg");
      const supplierSubmit = document.getElementById("supplier-submit");
      const supplierCancel = document.getElementById("supplier-cancel");
      const poMsg = document.getElementById("po-msg");
      const poOrders = document.getElementById("po-orders");
      const poDetail = document.getElementById("po-detail");
      const poLines = document.getElementById("po-lines");
      const poSuggestions = document.getElementById("po-suggestions");
      const poSupplier = document.getElementById("po-supplier");
      const poLineForm = document.getElementById("po-line-form");
      const recvMsg = document.getElementById("recv-msg");
      const recvForm = document.getElementById("recv-form");
      const recvSelect = document.getElementById("recv-order");
      const recvLines = document.getElementById("recv-lines");
      const recvConfirm = document.getElementById("recv-confirm");
      const recvFlags = document.getElementById("recv-flags");
      let currentOrder = null;

      if (supplierForm) {
      function kindLabel(kind) {
        if (kind === "publisher") return "Publisher";
        if (kind === "manufacturer") return "Manufacturer";
        return "Supplier";
      }

      function resetSupplierForm() {
        supplierForm.reset();
        document.getElementById("supplier-id").value = "";
        supplierSubmit.textContent = "Add supplier";
        supplierCancel.hidden = true;
      }

      async function loadSuppliers() {
        const q = document.getElementById("supplier-q").value.trim();
        const res = await fetch("/api/suppliers" + (q ? "?q=" + encodeURIComponent(q) : ""));
        if (!res.ok) return;
        const rows = await res.json();
        if (!rows.length) {
          supplierList.innerHTML = "<p>" + (q ? "No supplier matches that." : "No suppliers yet.") + "</p>";
          return;
        }
        supplierList.innerHTML = rows.map((row) =>
          '<div class="book-row"><div><strong>' + esc(row.name) + "</strong> — " + esc(kindLabel(row.kind)) +
          "<br/><small>" + esc(row.contact_name || "No contact") +
          (row.email ? " · " + esc(row.email) : "") +
          (row.phone ? " · " + esc(row.phone) : "") +
          (row.address ? "<br/>" + esc(row.address) : "") +
          '</small></div><div class="book-actions"><button type="button" class="mini-btn" data-supplier-edit="' +
          esc(row.id) + '">Edit</button><button type="button" class="mini-btn" data-supplier-del="' +
          esc(row.id) + '">Delete</button></div></div>'
        ).join("");

        supplierList.querySelectorAll("[data-supplier-edit]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const row = rows.find((item) => String(item.id) === btn.dataset.supplierEdit);
            if (!row) return;
            document.getElementById("supplier-id").value = row.id;
            document.getElementById("supplier-kind").value = row.kind;
            document.getElementById("supplier-name").value = row.name;
            document.getElementById("supplier-contact").value = row.contact_name || "";
            document.getElementById("supplier-email").value = row.email || "";
            document.getElementById("supplier-phone").value = row.phone || "";
            document.getElementById("supplier-address").value = row.address || "";
            document.getElementById("supplier-notes").value = row.notes || "";
            supplierSubmit.textContent = "Save changes";
            supplierCancel.hidden = false;
            supplierMsg.textContent = "Editing " + row.name;
          });
        });

        supplierList.querySelectorAll("[data-supplier-del]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const res = await fetch("/api/suppliers/" + btn.dataset.supplierDel, { method: "DELETE" });
            const data = await res.json();
            supplierMsg.textContent = data.message || data.error || "";
            if (res.ok) {
              loadSuppliers();
              loadPoSuppliers();
            }
          });
        });
      }

      supplierCancel.addEventListener("click", resetSupplierForm);

      supplierForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const id = document.getElementById("supplier-id").value;
        const payload = Object.fromEntries(new FormData(supplierForm).entries());
        const res = await fetch(id ? "/api/suppliers/" + id : "/api/suppliers", {
          method: id ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        supplierMsg.textContent = data.message || data.error || "";
        if (res.ok) {
          resetSupplierForm();
          loadSuppliers();
          loadPoSuppliers();
        }
      });

      document.getElementById("supplier-search").addEventListener("submit", (event) => {
        event.preventDefault();
        loadSuppliers();
      });


      function stockWords(count) {
        if (count <= 0) return "out of stock";
        if (count === 1) return "1 on hand";
        return count + " on hand";
      }

      async function loadPoSuppliers() {
        const res = await fetch("/api/suppliers");
        if (!res.ok) return;
        const rows = await res.json();
        poSupplier.innerHTML = rows.length
          ? rows.map((row) => '<option value="' + esc(row.id) + '">' + esc(row.name) + "</option>").join("")
          : '<option value="">Add a supplier first</option>';
      }

      async function loadSuggestions() {
        const res = await fetch("/api/purchase-orders/suggestions");
        if (!res.ok) return;
        const books = await res.json();
        if (!books.length) {
          poSuggestions.innerHTML = "<p>No title is down to one copy or none.</p>";
          return;
        }
        poSuggestions.innerHTML = books.map((book) =>
          '<div class="book-row"><div><strong>' + esc(book.title) + "</strong> — " + esc(book.author) +
          "<br/><small>" + esc(book.sku) + " · " + esc(stockWords(book.stock_count)) +
          '</small></div><div class="book-actions"><button type="button" class="mini-btn" data-po-suggest="' +
          esc(book.sku) + '">Add</button></div></div>'
        ).join("");
      }

      function showOrder(order) {
        currentOrder = order;
        poDetail.hidden = false;
        document.getElementById("po-heading").textContent = "Order " + order.id + " · " + order.supplier_name;
        document.getElementById("po-status").value = order.status;
        document.getElementById("po-print").href = "/staff/purchase-orders/" + order.id;
        const draft = order.status === "Draft";
        poLineForm.hidden = !draft;
        const lines = order.lines || [];
        poLines.innerHTML = lines.length
          ? lines.map((line) =>
              '<div class="book-row"><div><strong>' + esc(line.title) + "</strong><br/><small>" +
              esc(line.sku) + " · Qty " + esc(line.quantity) + " · Received " + esc(line.received_quantity) + "</small></div>" +
              (draft
                ? '<div class="book-actions"><button type="button" class="mini-btn" data-po-remove="' + esc(line.id) + '">Remove</button></div>'
                : "") +
              "</div>"
            ).join("")
          : "<p>No titles on this order.</p>";
      }

      async function openOrder(id) {
        const res = await fetch("/api/purchase-orders/" + id);
        const data = await res.json();
        if (!res.ok) {
          poMsg.textContent = data.error || "Could not open that order.";
          return;
        }
        showOrder(data);
      }

      async function loadOrders() {
        const res = await fetch("/api/purchase-orders");
        if (!res.ok) return;
        const orders = await res.json();
        if (!orders.length) {
          poOrders.innerHTML = "<p>No purchase orders yet.</p>";
        } else {
          poOrders.innerHTML = orders.map((order) =>
            '<div class="book-row"><div><strong>Order ' + esc(order.id) + "</strong> — " + esc(order.supplier_name) +
            "<br/><small>" + esc(order.status) + " · " + esc(order.line_count) + " lines</small></div>" +
            '<div class="book-actions"><button type="button" class="mini-btn" data-po-open="' + esc(order.id) + '">Open</button></div></div>'
          ).join("");
        }
        loadReceiptOrders(orders);
      }

      async function addPoLine(sku, quantity) {
        if (!currentOrder) {
          poMsg.textContent = "Start an order before adding a title.";
          return;
        }
        const res = await fetch("/api/purchase-orders/" + currentOrder.id + "/items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sku: sku, quantity: quantity }),
        });
        const data = await res.json();
        poMsg.textContent = data.message || data.error || "";
        if (res.ok) {
          showOrder(data.order);
          loadOrders();
        }
      }

      document.getElementById("po-start").addEventListener("submit", async (event) => {
        event.preventDefault();
        const res = await fetch("/api/purchase-orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ supplier_id: poSupplier.value }),
        });
        const data = await res.json();
        poMsg.textContent = data.message || data.error || "";
        if (res.ok) {
          loadOrders();
          openOrder(data.id);
        }
      });

      document.getElementById("po-status-form").addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!currentOrder) return;
        const res = await fetch("/api/purchase-orders/" + currentOrder.id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: document.getElementById("po-status").value }),
        });
        const data = await res.json();
        poMsg.textContent = data.message || data.error || "";
        if (res.ok) {
          openOrder(currentOrder.id);
          loadOrders();
        }
      });

      poLineForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const sku = document.getElementById("po-sku").value.trim();
        if (!sku) {
          poMsg.textContent = "Enter a SKU.";
          return;
        }
        addPoLine(sku, document.getElementById("po-qty").value);
        document.getElementById("po-sku").value = "";
      });

      document.getElementById("po-email").addEventListener("click", async () => {
        if (!currentOrder) return;
        const res = await fetch("/api/purchase-orders/" + currentOrder.id + "/email", { method: "POST" });
        const data = await res.json();
        poMsg.textContent = data.message || data.error || "";
      });

      poOrders.addEventListener("click", (event) => {
        const btn = event.target.closest("[data-po-open]");
        if (!btn) return;
        openOrder(btn.dataset.poOpen);
      });

      poLines.addEventListener("click", async (event) => {
        const btn = event.target.closest("[data-po-remove]");
        if (!btn || !currentOrder) return;
        const res = await fetch("/api/purchase-orders/" + currentOrder.id + "/items/" + btn.dataset.poRemove, {
          method: "DELETE",
        });
        const data = await res.json();
        poMsg.textContent = data.message || data.error || "";
        if (res.ok) {
          showOrder(data.order);
          loadOrders();
        }
      });

      poSuggestions.addEventListener("click", (event) => {
        const btn = event.target.closest("[data-po-suggest]");
        if (!btn) return;
        addPoLine(btn.dataset.poSuggest, 1);
      });

      function receiptInputsBlank() {
        return Array.from(recvLines.querySelectorAll("[data-recv-line]")).every((input) => input.value.trim() === "");
      }

      function showReceipt(order) {
        const lines = order.lines || [];
        const cancelled = order.status === "Cancelled";
        recvConfirm.hidden = cancelled || lines.length === 0;
        if (cancelled) {
          recvLines.innerHTML = "<p>A cancelled order cannot be received.</p>";
          return;
        }
        if (!lines.length) {
          recvLines.innerHTML = "<p>This order has no titles.</p>";
          return;
        }
        recvLines.innerHTML = lines.map((line) =>
          '<div class="book-row"><div><strong>' + esc(line.title) + "</strong><br/><small>" +
          esc(line.sku) + " · Ordered " + esc(line.quantity) + " · Received " + esc(line.received_quantity) +
          " · " + esc(line.stock_count) + ' on hand</small></div><label>Received <input data-recv-line="' +
          esc(line.id) + '" inputmode="numeric" maxlength="3" /></label></div>'
        ).join("");
      }

      async function openReceipt(id) {
        const res = await fetch("/api/purchase-orders/" + id);
        const data = await res.json();
        if (!res.ok) {
          recvMsg.textContent = data.error || "Could not open that order.";
          return;
        }
        recvSelect.value = String(data.id);
        showReceipt(data);
      }

      function loadReceiptOrders(orders) {
        const current = recvSelect.value;
        if (!orders.length) {
          recvSelect.innerHTML = '<option value="">Start a purchase order first</option>';
          recvLines.innerHTML = "<p>No purchase orders yet.</p>";
          recvConfirm.hidden = true;
          return;
        }
        recvSelect.innerHTML = orders.map((order) =>
          '<option value="' + esc(order.id) + '">Order ' + esc(order.id) + " — " + esc(order.supplier_name) +
          " — " + esc(order.status) + "</option>"
        ).join("");
        const keep = Array.from(recvSelect.options).some((option) => option.value === current);
        if (keep) {
          recvSelect.value = current;
          if (receiptInputsBlank()) openReceipt(current);
          return;
        }
        openReceipt(orders[0].id);
      }

      recvSelect.addEventListener("change", () => {
        recvFlags.innerHTML = "";
        if (recvSelect.value) openReceipt(recvSelect.value);
      });

      recvForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        recvFlags.innerHTML = "";
        if (!recvSelect.value) {
          recvMsg.textContent = "Select a purchase order.";
          return;
        }
        const lines = Array.from(recvLines.querySelectorAll("[data-recv-line]")).map((input) => ({
          id: Number(input.dataset.recvLine),
          received: input.value.trim() === "" ? 0 : Number(input.value),
        }));
        const res = await fetch("/api/purchase-orders/" + recvSelect.value + "/receipt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lines: lines }),
        });
        const data = await res.json();
        recvMsg.textContent = data.message || data.error || "";
        if (!res.ok) return;
        const notes = [];
        (data.shortages || []).forEach((line) => {
          notes.push("<p>Shortage: " + esc(line.title) + " is short " + esc(line.short) + ". Ordered " + esc(line.ordered) + ", received " + esc(line.received) + ".</p>");
        });
        (data.overages || []).forEach((line) => {
          notes.push("<p>Overage: " + esc(line.title) + " is over by " + esc(line.extra) + ". Ordered " + esc(line.ordered) + ", received " + esc(line.received) + ".</p>");
        });
        if (!notes.length) notes.push("<p>No shortages or overages.</p>");
        recvFlags.innerHTML = notes.join("");
        if (currentOrder && String(currentOrder.id) === String(data.order.id)) showOrder(data.order);
        await openReceipt(data.order.id);
        loadOrders();
        loadBooks();
        loadSuggestions();
      });

      loadSuppliers();
      loadPoSuppliers();
      loadOrders();
      loadSuggestions();
      }

      const receiptMsg = document.getElementById("receipt-msg");
      const receiptList = document.getElementById("receipt-list");

      async function loadReceipts() {
        const res = await fetch("/api/receipts");
        if (!res.ok) return;
        const receipts = await res.json();
        if (!receipts.length) {
          receiptList.innerHTML = "<p>No receipts yet.</p>";
          return;
        }
        receiptList.innerHTML = receipts.map((receipt) => {
          const payment = receipt.payment_method === "card"
            ? "Card ending " + esc(receipt.card_last4)
            : "Cash";
          const emailed = receipt.emailed_to ? "<br/><small>Emailed to " + esc(receipt.emailed_to) + "</small>" : "";
          return '<div class="book-row"><div><strong>Receipt ' + esc(receipt.id) + "</strong> — " + payment +
            "<br/><small>" + money(receipt.total_cents) + " · " + esc(receipt.completed_at) + "</small>" + emailed +
            '</div><a href="/staff/receipts/' + esc(receipt.id) + '" target="_blank">Print</a></div>' +
            '<form class="receipt-email tool-form" data-receipt-id="' + esc(receipt.id) + '">' +
            '<div class="search-row"><label>Email <input type="email" maxlength="120" required /></label>' +
            '<button type="submit">Email receipt</button></div></form>';
        }).join("");
      }

      receiptList.addEventListener("submit", async (event) => {
        const form = event.target.closest(".receipt-email");
        if (!form) return;
        event.preventDefault();
        const email = form.querySelector("input").value.trim();
        const res = await fetch("/api/receipts/" + form.dataset.receiptId + "/email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email }),
        });
        const data = await res.json();
        receiptMsg.textContent = data.message || data.error || "";
        if (res.ok) {
          form.querySelector("input").value = "";
          loadReceipts();
        }
      });

      const eodForm = document.getElementById("eod-form");
      if (eodForm) {
        const eodDate = document.getElementById("eod-date");
        const eodMsg = document.getElementById("eod-msg");
        const eodTotals = document.getElementById("eod-totals");
        const eodCsv = document.getElementById("eod-csv");
        const now = new Date();
        eodDate.value = now.getFullYear() + "-" +
          String(now.getMonth() + 1).padStart(2, "0") + "-" +
          String(now.getDate()).padStart(2, "0");

        function saleWord(count) {
          return count === 1 ? "1 sale" : count + " sales";
        }

        function showDay(report) {
          eodCsv.href = "/api/end-of-day/export?date=" + encodeURIComponent(report.date);
          eodMsg.textContent = report.sale_count === 0 ? "No completed sales on this date." : "";
          eodTotals.innerHTML =
            "<p><strong>" + esc(saleWord(report.sale_count)) + "</strong></p>" +
            "<p>Revenue " + money(report.revenue_cents) + "</p>" +
            "<p>Cash: " + esc(saleWord(report.cash_count)) + ", " + money(report.cash_cents) + "</p>" +
            "<p>Card: " + esc(saleWord(report.card_count)) + ", " + money(report.card_cents) + "</p>";
        }

        async function loadDay() {
          const res = await fetch("/api/end-of-day?date=" + encodeURIComponent(eodDate.value));
          const data = await res.json();
          if (!res.ok) {
            eodMsg.textContent = data.error || "Could not load that day.";
            eodTotals.innerHTML = "";
            return;
          }
          showDay(data);
        }

        eodForm.addEventListener("submit", (event) => {
          event.preventDefault();
          loadDay();
        });
        loadDay();
      }

      async function loadHolds() {
        const res = await fetch("/api/holds");
        if (!res.ok) return;
        const holds = await res.json();
        const box = document.getElementById("pickup-list");
        if (!holds.length) {
          box.innerHTML = "<p>No holds yet.</p>";
          return;
        }
        box.innerHTML = holds.map((hold) => {
          let action = '<span class="quiet">Sale ' + esc(hold.sale_id) + "</span>";
          if (hold.status === "Confirmed") {
            action = '<button type="button" class="mini-btn" data-hold-ready="' + esc(hold.id) + '">Mark ready</button>';
          } else if (hold.status === "Ready") {
            action = '<button type="button" class="mini-btn" data-hold-pickup="' + esc(hold.id) + '">Open at register</button>';
          }
          const notes = (hold.emails || []).map((email) => {
            const label = email.kind === "Order Confirmed" ? "Order confirmed" : "Ready for pickup";
            return email.status === "sent" ? label + " sent" : label + " failed";
          }).join(" · ");
          return '<div class="book-row"><div><strong>' + esc(hold.title) + "</strong> — " + esc(hold.customer_name) +
            "<br/><small>" + esc(hold.sku) + " · " + esc(hold.email) + " · Pickup " + esc(hold.pickup) +
            " · " + esc(hold.status) + (notes ? " · " + esc(notes) : "") +
            '</small></div><div class="book-actions">' + action + "</div></div>";
        }).join("");
      }

      document.getElementById("pickup-list").addEventListener("click", async (event) => {
        const ready = event.target.closest("[data-hold-ready]");
        const pickup = event.target.closest("[data-hold-pickup]");
        const msg = document.getElementById("pickup-msg");
        if (ready) {
          const res = await fetch("/api/holds/" + ready.dataset.holdReady + "/ready", { method: "POST" });
          const data = await res.json();
          msg.textContent = data.message || data.error || "";
          if (res.ok) loadHolds();
          return;
        }
        if (!pickup) return;
        const res = await fetch("/api/holds/" + pickup.dataset.holdPickup + "/pickup", { method: "POST" });
        const data = await res.json();
        msg.textContent = data.message || data.error || "";
        if (res.ok) {
          renderSale(data.sale);
          saleMsg.textContent = data.message;
          loadHolds();
        }
      });

      loadBooks();
      loadSale();
      loadHolds();
      loadReceipts();
      fetch("/api/sales/latest").then(async (res) => {
        if (res.ok) renderStock(await res.json());
      });
    </script>`;
}

export function renderHome({ status, staff = null, error = "", username = "" }) {
  const connected = status.ok;
  const session = !connected
    ? "Database unavailable. The app process is up, and the database file did not respond."
    : staff
      ? `${escapeHtml(staff.name)}. Signed in as ${escapeHtml(staff.username)}.`
      : "Database connected. Staff sign-in only.";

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
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,800&family=Fraunces:opsz,wght@9..144,500;9..144,700&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet" />
    <link rel="stylesheet" href="/desk.css" />
  </head>
  <body>
    <main class="board">
      <header class="bar">
        <h1><a href="/">The Ink Trap</a></h1>
        <p class="note"><a href="/">The shop</a> · The Desk</p>
      </header>
      <div class="map${staff ? "" : " map-signin"}">
        ${signFrame}
        ${staff ? `<div class="stack">${laterFrames(staff)}</div>` : ""}
      </div>
    </main>
    ${staff ? staffScript(staff) : ""}
  </body>
</html>
`;
}