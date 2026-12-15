function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function addressBlock(title, text) {
  if (!text) return "";
  const lines = String(text)
    .split("\n")
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
  return `<p>${escapeHtml(title)}</p>${lines}`;
}

function money(cents) {
  const amount = Number(cents) || 0;
  const dollars = Math.trunc(amount / 100);
  const rest = String(Math.abs(amount % 100)).padStart(2, "0");
  return `$${dollars}.${rest}`;
}

export function renderReceiptPage(receipt) {
  const store = String(receipt.store_lines)
    .split("\n")
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
  const rows = receipt.lines
    .map(
      (line) => `<tr>
        <td>${escapeHtml(line.sku)}</td>
        <td>${escapeHtml(line.title)}</td>
        <td>${escapeHtml(line.quantity)}</td>
        <td>${escapeHtml(money(line.unit_price_cents))}</td>
        <td>${escapeHtml(money(line.line_total_cents))}</td>
      </tr>`,
    )
    .join("");
  const payment =
    receipt.payment_method === "cash"
      ? `<p>Payment: Cash</p>
         <p>Tendered: ${escapeHtml(money(receipt.tendered_cents))}</p>
         <p>Change: ${escapeHtml(money(receipt.change_due_cents))}</p>`
      : `<p>Payment: Card ending ${escapeHtml(receipt.card_last4)}</p>`;
  const shipping = Number(receipt.shipping_cents) || 0;
  const merchandise = shipping ? receipt.subtotal_cents - shipping : receipt.subtotal_cents;
  const shippingRow = shipping
    ? `<p>Shipping (${escapeHtml(receipt.shipping_method)}): ${escapeHtml(money(shipping))}</p>`
    : "";
  const shipTo = addressBlock("Ship to", receipt.ship_to);
  const billTo = addressBlock("Billed to", receipt.bill_to);

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Receipt ${escapeHtml(receipt.id)} — The Ink Trap</title>
    <style>
      body { margin: 24px; color: #1c130e; font: 16px/1.4 "Segoe UI", Candara, sans-serif; max-width: 640px; }
      h1 { font-size: 1.6rem; margin: 0 0 4px; }
      p { margin: 0 0 4px; }
      table { width: 100%; border-collapse: collapse; margin-top: 12px; }
      th, td { text-align: left; border-bottom: 1px solid #1c130e; padding: 6px 8px 6px 0; }
      .totals { margin-top: 12px; }
      .tools { margin: 16px 0; }
      button { font: inherit; padding: 8px 12px; }
      @media print { .tools { display: none; } }
    </style>
  </head>
  <body>
    <p class="tools"><button type="button" onclick="print()">Print</button></p>
    <h1>${escapeHtml(receipt.store_name)}</h1>
    ${store}
    <p>Receipt ${escapeHtml(receipt.id)}</p>
    <p>Sale ${escapeHtml(receipt.sale_id)}</p>
    <p>${escapeHtml(receipt.completed_at)}</p>
    <p>Sold by ${escapeHtml(receipt.staff_name)}</p>
    <table>
      <thead>
        <tr><th>SKU</th><th>Title</th><th>Qty</th><th>Price</th><th>Line</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="totals">
      <p>Subtotal: ${escapeHtml(money(merchandise))}</p>
      ${shippingRow}
      <p>Tax: ${escapeHtml(money(receipt.tax_cents))}</p>
      <p>Total: ${escapeHtml(money(receipt.total_cents))}</p>
      ${payment}
      ${shipTo}
      ${billTo}
    </div>
  </body>
</html>`;
}
