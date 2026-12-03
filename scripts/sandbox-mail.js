import { sendSandboxMail } from "../src/mail.js";

try {
  const message = sendSandboxMail({
    to: "reader@example.com",
    subject: "The Ink Trap receipt",
    text: "Receipt 1\nTotal $10.60",
  });
  console.log(
    `Test mail succeeded: ${message.id} ${message.status} to ${message.to} account ${message.account}`,
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
