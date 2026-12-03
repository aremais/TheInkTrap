import assert from "node:assert/strict";
import test from "node:test";
import { BOUNCE_ADDRESS, SANDBOX_MAIL_ACCOUNT, SANDBOX_MAIL_KEY, sendSandboxMail } from "../src/mail.js";

test("the sandbox mail provider accepts a receipt", () => {
  const message = sendSandboxMail({
    to: "reader@example.com",
    subject: "The Ink Trap receipt 1",
    text: "Total $10.60",
  });
  assert.equal(message.status, "sent");
  assert.equal(message.account, SANDBOX_MAIL_ACCOUNT);
  assert.equal(message.to, "reader@example.com");
  assert.match(message.id, /^msg_sandbox_[0-9a-f]{16}$/);
});

test("a live mail key and a refused address stay unsent", () => {
  assert.throws(() => sendSandboxMail({ secretKey: "mk_live_example", to: "reader@example.com", subject: "Receipt", text: "Total" }), /Live keys are refused/);
  assert.throws(
    () => sendSandboxMail({ secretKey: SANDBOX_MAIL_KEY, to: BOUNCE_ADDRESS, subject: "Receipt", text: "Total" }),
    /refused that address/,
  );
  assert.throws(() => sendSandboxMail({ to: "not-an-email", subject: "Receipt", text: "Total" }), /valid email/);
});
