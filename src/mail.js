import { randomBytes } from "node:crypto";

export const SANDBOX_MAIL_ACCOUNT = "mail_inktrap_sandbox";
export const SANDBOX_MAIL_KEY = "mk_test_inktrap_sandbox";
export const BOUNCE_ADDRESS = "bounce@example.com";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function sendSandboxMail({
  secretKey = SANDBOX_MAIL_KEY,
  to,
  subject,
  text,
} = {}) {
  if (secretKey !== SANDBOX_MAIL_KEY) {
    throw new Error("The sandbox mail key is mk_test_inktrap_sandbox. Live keys are refused.");
  }
  const address = String(to ?? "").trim();
  if (!EMAIL.test(address)) {
    throw new Error("Please enter a valid email.");
  }
  if (address.toLowerCase() === BOUNCE_ADDRESS) {
    throw new Error("The mail provider refused that address.");
  }
  const message = String(subject ?? "").trim();
  const body = String(text ?? "").trim();
  if (!message || !body) {
    throw new Error("The mail provider needs a subject and a message.");
  }
  return {
    id: `msg_sandbox_${randomBytes(8).toString("hex")}`,
    status: "sent",
    account: SANDBOX_MAIL_ACCOUNT,
    to: address,
  };
}
