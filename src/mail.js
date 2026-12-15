import { randomBytes } from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import tls from "node:tls";

export const SANDBOX_MAIL_ACCOUNT = "mail_inktrap_sandbox";
export const SANDBOX_MAIL_KEY = "mk_test_inktrap_sandbox";
export const BOUNCE_ADDRESS = "bounce@example.com";
export const RECEIPT_FROM = "receipts@theinktrap.net";

const EHLO_HOST = "theinktrap.net";
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function sendSandboxMail({
  secretKey = SANDBOX_MAIL_KEY,
  to,
  subject,
  text,
} = {}) {
  if (secretKey !== SANDBOX_MAIL_KEY) {
    throw new Error("The sandbox mail key is mk_test_inktrap_sandbox. Live keys are refused.");
  }
  const fields = mailFields({ to, subject, text });
  return {
    id: `msg_sandbox_${randomBytes(8).toString("hex")}`,
    status: "sent",
    account: SANDBOX_MAIL_ACCOUNT,
    to: fields.address,
  };
}

// Shop and staff receipt mail goes to the address on the form.
// Tests stay on the sandbox. A running server delivers the message.
export async function sendMail(options = {}) {
  if (process.env.MAIL_MODE === "sandbox" || (process.env.MAIL_MODE !== "live" && process.env.NODE_TEST_CONTEXT)) {
    return sendSandboxMail(options);
  }
  return deliverMail(options);
}

export async function deliverMail({ to, subject, text, mxHost, port } = {}) {
  const fields = mailFields({ to, subject, text });
  const id = `msg_${randomBytes(8).toString("hex")}`;
  const raw = formatMessage({
    id,
    to: fields.address,
    subject: fields.subject,
    text: fields.text,
  });
  const targets = await deliveryTargets(fields.address, mxHost, port);
  let lastError;
  for (const target of targets) {
    try {
      await smtpSend({ ...target, raw, from: RECEIPT_FROM, to: fields.address });
      return { id, status: "sent", account: "smtp", to: fields.address };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("The mail provider could not send that receipt.");
}

function mailFields({ to, subject, text }) {
  const address = String(to ?? "").trim();
  if (!EMAIL.test(address)) {
    throw new Error("Please enter a valid email.");
  }
  if (address.toLowerCase() === BOUNCE_ADDRESS) {
    throw new Error("The mail provider refused that address.");
  }
  const message = String(subject ?? "").trim();
  const body = String(text ?? "").trim();
  if (!message || !body || /[\r\n]/.test(message)) {
    throw new Error("The mail provider needs a subject and a message.");
  }
  return { address, subject: message, text: body };
}

async function deliveryTargets(address, mxHost, port) {
  if (mxHost) {
    return [{ host: mxHost, port: port ?? 25, timeout: 10000 }];
  }
  if (process.env.SMTP_HOST) {
    return [
      {
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || port || 25),
        timeout: 10000,
      },
    ];
  }
  const domain = address.split("@")[1];
  const hosts = await mxHosts(domain);
  return hosts.map((host) => ({ host, port: 25, timeout: 10000 }));
}

async function mxHosts(domain) {
  let records = [];
  try {
    records = await dns.resolveMx(domain);
  } catch (error) {
    if (error.code !== "ENODATA" && error.code !== "ENOTFOUND") throw error;
  }
  const names = records
    .filter((record) => record.exchange && record.exchange !== ".")
    .sort((a, b) => a.priority - b.priority)
    .map((record) => record.exchange);
  return (names.length ? names : [domain]).slice(0, 2);
}

function formatMessage({ id, to, subject, text }) {
  const body = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => (line.startsWith(".") ? `.${line}` : line))
    .join("\r\n");
  return [
    `From: The Ink Trap <${RECEIPT_FROM}>`,
    `To: ${to}`,
    `Subject: ${subject}`,
    `Date: ${rfc5322Date(new Date())}`,
    `Message-ID: <${id}@theinktrap.net>`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    body,
    "",
  ].join("\r\n");
}

function rfc5322Date(date) {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pad = (value) => String(value).padStart(2, "0");
  return `${days[date.getUTCDay()]}, ${pad(date.getUTCDate())} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} +0000`;
}

async function smtpSend({ host, port, timeout, raw, from, to }) {
  const ip = await resolveIp(host);
  const socket = net.connect({ host: ip, port });
  socket.setTimeout(timeout);
  const onTimeout = () => socket.destroy(new Error("The mail provider took too long."));
  socket.on("timeout", onTimeout);
  const reader = new SmtpReader(socket);
  let active = socket;
  try {
    expectCode(await reader.readReply(), [220]);
    let current = reader;
    let hello = await command(current, active, `EHLO ${EHLO_HOST}`);
    expectCode(hello, [250]);
    if (offersStartTls(hello)) {
      expectCode(await command(current, active, "STARTTLS"), [220]);
      current.detach();
      active = await startTls(socket, host);
      active.setTimeout(timeout);
      active.on("timeout", () => active.destroy(new Error("The mail provider took too long.")));
      current = new SmtpReader(active);
      hello = await command(current, active, `EHLO ${EHLO_HOST}`);
      expectCode(hello, [250]);
    }
    expectCode(await command(current, active, `MAIL FROM:<${from}>`), [250]);
    expectCode(await command(current, active, `RCPT TO:<${to}>`), [250, 251]);
    expectCode(await command(current, active, "DATA"), [354]);
    active.write(raw.endsWith("\r\n") ? raw : `${raw}\r\n`);
    expectCode(await command(current, active, "."), [250]);
    await command(current, active, "QUIT").catch(() => {});
  } finally {
    socket.destroy();
    if (active !== socket) active.destroy();
  }
}

function offersStartTls(reply) {
  return reply.lines.some((line) => /\bSTARTTLS\b/i.test(line));
}

function command(reader, socket, line) {
  socket.write(`${line}\r\n`);
  return reader.readReply();
}

function expectCode(reply, codes) {
  if (codes.includes(reply.code)) return;
  const detail = String(reply.lines.at(-1) ?? "").slice(4, 140);
  throw new Error(`The mail provider refused the receipt (${reply.code}${detail ? ` ${detail}` : ""}).`);
}

function startTls(socket, servername) {
  return new Promise((resolve, reject) => {
    const secure = tls.connect({
      socket,
      servername: net.isIP(servername) ? undefined : servername,
    });
    secure.once("secureConnect", () => resolve(secure));
    secure.once("error", reject);
  });
}

async function resolveIp(host) {
  if (net.isIP(host)) return host;
  try {
    return (await dns.lookup(host, { family: 4 })).address;
  } catch {
    return (await dns.lookup(host, { family: 6 })).address;
  }
}

class SmtpReader {
  constructor(socket) {
    this.socket = socket;
    this.buf = "";
    this.pending = null;
    this.failed = null;
    this.onData = (chunk) => {
      this.buf += chunk;
      this.drain();
    };
    this.onError = (error) => this.fail(error);
    this.onClose = () => this.fail(new Error("The mail server closed the connection."));
    socket.setEncoding("utf8");
    socket.on("data", this.onData);
    socket.on("error", this.onError);
    socket.on("close", this.onClose);
  }

  detach() {
    this.socket.off("data", this.onData);
    this.socket.off("error", this.onError);
    this.socket.off("close", this.onClose);
  }

  readReply() {
    if (this.failed) return Promise.reject(this.failed);
    const ready = this.take();
    if (ready) return Promise.resolve(ready);
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
    });
  }

  fail(error) {
    if (this.failed) return;
    this.failed = error;
    if (this.pending) {
      this.pending.reject(error);
      this.pending = null;
    }
  }

  drain() {
    if (!this.pending) return;
    const ready = this.take();
    if (!ready) return;
    this.pending.resolve(ready);
    this.pending = null;
  }

  take() {
    const parts = this.buf.split("\n");
    if (parts.length < 2) return null;
    const complete = parts.slice(0, -1).map((line) => line.replace(/\r$/, ""));
    let end = -1;
    for (let i = 0; i < complete.length; i += 1) {
      if (/^\d{3} /.test(complete[i])) {
        end = i;
        break;
      }
    }
    if (end < 0) return null;
    let cut = 0;
    for (let i = 0; i <= end; i += 1) cut += parts[i].length + 1;
    this.buf = this.buf.slice(cut);
    const lines = complete.slice(0, end + 1);
    return { code: Number(lines.at(-1).slice(0, 3)), lines };
  }
}
