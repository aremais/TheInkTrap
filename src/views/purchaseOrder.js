function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function renderPurchaseOrderPage(order) {
  const rows = order.lines.length
    ? order.lines
        .map(
          (line) => `<tr>
            <td>${escapeHtml(line.sku)}</td>
            <td>${escapeHtml(line.title)}</td>
            <td>${escapeHtml(line.author)}</td>
            <td>${escapeHtml(line.quantity)}</td>
          </tr>`,
        )
        .join("")
    : `<tr><td colspan="4">No titles on this order.</td></tr>`;
  const contact = [order.supplier_contact, order.supplier_email, order.supplier_phone, order.supplier_address]
    .filter(Boolean)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Purchase order ${escapeHtml(order.id)} — The Ink Trap</title>
    <style>
      body { margin: 24px; color: #1c130e; font: 16px/1.4 "Segoe UI", Candara, sans-serif; }
      h1 { font-size: 1.6rem; margin: 0 0 4px; }
      h2 { font-size: 1.1rem; margin: 18px 0 6px; }
      p { margin: 0 0 4px; }
      table { width: 100%; border-collapse: collapse; margin-top: 8px; }
      th, td { text-align: left; border-bottom: 1px solid #1c130e; padding: 6px 8px 6px 0; }
      .tools { margin: 16px 0; }
      button { font: inherit; padding: 8px 12px; }
      @media print { .tools { display: none; } }
    </style>
  </head>
  <body>
    <p class="tools"><button type="button" onclick="print()">Print</button></p>
    <h1>The Ink Trap</h1>
    <p>Purchase order ${escapeHtml(order.id)}</p>
    <p>Status: ${escapeHtml(order.status)}</p>
    <h2>${escapeHtml(order.supplier_name)}</h2>
    ${contact}
    <table>
      <thead>
        <tr><th>SKU</th><th>Title</th><th>Author</th><th>Quantity</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  </body>
</html>`;
}
