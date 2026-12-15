import assert from "node:assert/strict";
import net from "node:net";
import test from "node:test";
import { deliverMail, RECEIPT_FROM } from "../src/mail.js";

function listenSmtp() {
  const lines = [];
  let message = "";
  const server = net.createServer((socket) => {
    socket.write("220 localhost ESMTP\r\n");
    let buf = "";
    let dataMode = false;
    socket.on("data", (chunk) => {
      const text = chunk.toString();
      if (dataMode) {
        message += text;
        if (message.endsWith("\r\n.\r\n")) {
          dataMode = false;
          socket.write("250 Queued\r\n");
        }
        return;
      }
      buf += text;
      let idx;
      while ((idx = buf.indexOf("\r\n")) !== -1) {
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        lines.push(line);
        const upper = line.toUpperCase();
        if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
          socket.write("250-localhost\r\n250 HELP\r\n");
        } else if (upper === "DATA") {
          dataMode = true;
          message = "";
          socket.write("354 Go ahead\r\n");
        } else if (upper === "QUIT") {
          socket.write("221 Bye\r\n");
          socket.end();
        } else {
          socket.write("250 OK\r\n");
        }
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({
        server,
        port: server.address().port,
        lines: () => lines,
        message: () => message,
      });
    });
  });
}

test("a receipt is handed to the address entered", async () => {
  const smtp = await listenSmtp();
  try {
    const sent = await deliverMail({
      to: "michael.storch3@student.ctuonline.edu",
      subject: "The Ink Trap receipt 2",
      text: "Dracula\nTotal: $8.48\nPayment: Card ending 4242",
      mxHost: "127.0.0.1",
      port: smtp.port,
    });
    assert.equal(sent.status, "sent");
    assert.equal(sent.to, "michael.storch3@student.ctuonline.edu");
    assert.equal(sent.account, "smtp");
    assert.match(sent.id, /^msg_[0-9a-f]{16}$/);
    const dialogue = smtp.lines().join("\n");
    assert.match(dialogue, new RegExp(`MAIL FROM:<${RECEIPT_FROM}>`));
    assert.match(dialogue, /RCPT TO:<michael\.storch3@student\.ctuonline\.edu>/);
    const body = smtp.message();
    assert.match(body, /Subject: The Ink Trap receipt 2/);
    assert.match(body, /To: michael\.storch3@student\.ctuonline\.edu/);
    assert.match(body, /Dracula/);
    assert.match(body, /Total: \$8\.48/);
    assert.match(body, /Card ending 4242/);
  } finally {
    smtp.server.close();
  }
});

test("a refused receipt address is not delivered", async () => {
  await assert.rejects(
    () => deliverMail({ to: "bounce@example.com", subject: "Receipt", text: "Total", mxHost: "127.0.0.1", port: 1 }),
    /refused that address/,
  );
});
