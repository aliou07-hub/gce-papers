// Runs the site locally against a FAKE KPAY server, so the whole payment flow
// can be tried without real money: `node scripts/dev-fake-kpay.mjs`.
// Add `start` to test the production build (after `npm run build`).
//
//   number ending in 0  -> the customer refuses (FAILED)
//   number ending in 1  -> paid, but the webhook never arrives (status polling must deliver)
//   any other number    -> paid, signed webhook sent (twice, like a retry)
import { spawn } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const KPAY_PORT = 4010;
const SITE = "http://localhost:3000";
const WEBHOOK_SECRET = "local-fake-secret";
const APPROVAL_DELAY_MS = 6000;
const payments = new Map();

async function sendWebhook(p) {
  const completed = p.status === "COMPLETED";
  const body = JSON.stringify({
    event: completed ? "payment.completed" : "payment.failed",
    status: p.status,
    externalId: p.externalId,
    amount: p.amount,
  });
  const signature = createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex");
  const res = await fetch(`${SITE}/api/payments/kpay/callback`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-kpay-signature": signature },
    body,
  });
  console.log(`[fake-kpay] webhook ${p.status} -> HTTP ${res.status}`);
}

createServer(async (req, res) => {
  const json = (code, data) => {
    res.writeHead(code, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };
  if (req.method === "POST" && req.url === "/api/v1/payments/init") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const { amount, phoneNumber, externalId, provider } = JSON.parse(raw);
    const p = { id: randomUUID(), amount, externalId, status: "PENDING" };
    payments.set(p.id, p);
    console.log(`[fake-kpay] init ${amount} FCFA ${provider}`);
    setTimeout(async () => {
      p.status = phoneNumber.endsWith("0") ? "FAILED" : "COMPLETED";
      if (phoneNumber.endsWith("1")) return;
      try {
        await sendWebhook(p);
        await sendWebhook(p);
      } catch (e) {
        console.error("[fake-kpay] webhook error", e.message);
      }
    }, APPROVAL_DELAY_MS);
    return json(200, { id: p.id });
  }
  const p = payments.get(req.url.split("/").pop());
  return p ? json(200, p) : json(404, { error: "not found" });
}).listen(KPAY_PORT, "127.0.0.1", () => {
  // Variables set here win over .env.local, so the real KPAY is unreachable.
  spawn(process.argv[2] === "start" ? "npm run start" : "npm run dev", {
    shell: true,
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    stdio: "inherit",
    env: {
      ...process.env,
      KPAY_BASE_URL: `http://127.0.0.1:${KPAY_PORT}`,
      KPAY_API_KEY: "fake",
      KPAY_SECRET_KEY: "fake",
      KPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
    },
  }).on("exit", (code) => process.exit(code ?? 0));
});
