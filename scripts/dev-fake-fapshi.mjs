// Runs the site locally against a FAKE Fapshi server, so the whole payment
// flow can be tried without real money: `node scripts/dev-fake-fapshi.mjs`.
// Add `start` to test the production build (after `npm run build`).
// The fake payment page has one button per outcome. Written from
// https://docs.fapshi.com (links, 6 status questions a minute, one webhook).
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const PORT = 4010;
const SITE = "http://localhost:3000";
const WEBHOOK_SECRET = "local-fake-secret";
const payments = new Map();

async function sendWebhook(p) {
  const res = await fetch(`${SITE}/api/payments/fapshi/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-wh-secret": WEBHOOK_SECRET },
    body: JSON.stringify(p.public),
  }).catch((e) => ({ status: e.message }));
  console.log(`[fake-fapshi] webhook ${p.public.status} -> ${res.status}`);
}

/** pay | refuse | lost (paid, webhook never arrives) | under (less money than asked) */
async function act(p, outcome) {
  if (["SUCCESSFUL", "EXPIRED"].includes(p.public.status)) return false;
  p.public.status = outcome === "refuse" ? "FAILED" : "SUCCESSFUL";
  if (outcome === "under") p.public.amount -= 1;
  if (outcome !== "lost") {
    await sendWebhook(p);
    await sendWebhook(p); // resent by hand from the dashboard
  }
  return true;
}

createServer(async (req, res) => {
  const json = (code, data) => {
    res.writeHead(code, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const [, action, id] = url.pathname.split("/");
  const p = payments.get(id);

  if (action === "checkout" && p) {
    const button = (o, label) => `<p><button style="font-size:20px;padding:12px" onclick="fetch('/act/${id}?outcome=${o}',{method:'POST'}).then(()=>location.href='${p.public.redirectUrl}')">${label}</button></p>`;
    res.writeHead(200, { "Content-Type": "text/html" });
    return res.end(`<meta name="viewport" content="width=device-width"><h1>FAKE payment page</h1><p>${p.public.amount} FCFA</p>${button("pay", "Pay")}${button("lost", "Pay, webhook lost")}${button("refuse", "Refuse")}`);
  }
  if (action === "act" && p) return json((await act(p, url.searchParams.get("outcome"))) ? 200 : 400, p.public);

  if (req.headers.apiuser !== "fake-user" || req.headers.apikey !== "fake-key") return json(403, { message: "Invalid API credentials" });
  if (req.method === "POST" && action === "initiate-pay") {
    const { amount, externalId, userId, redirectUrl } = JSON.parse(raw);
    if (!Number.isInteger(amount) || amount < 100 || ![externalId, userId].every((x) => /^[\w-]{1,100}$/.test(x)) || !URL.canParse(redirectUrl)) return json(400, { message: "invalid request" });
    const transId = randomBytes(4).toString("hex");
    payments.set(transId, { public: { transId, status: "CREATED", transType: "Collection", amount, externalId, userId, redirectUrl }, asked: [] });
    return json(200, { message: "Request successful", link: `http://127.0.0.1:${PORT}/checkout/${transId}`, transId });
  }
  if (req.method === "POST" && action === "expire-pay") {
    const target = payments.get(JSON.parse(raw).transId);
    if (!target || ["SUCCESSFUL", "EXPIRED"].includes(target.public.status)) return json(400, { message: "Link already expired" });
    target.public.status = "EXPIRED";
    return json(200, target.public);
  }
  if (action === "payment-status" && p) {
    p.asked = p.asked.filter((t) => Date.now() - t < 60_000);
    if (p.asked.length >= 6) return json(429, { message: "Too many requests" });
    p.asked.push(Date.now());
    return json(200, p.public);
  }
  return json(404, { message: "not found" });
}).listen(PORT, "127.0.0.1", () => {
  // Variables set here win over .env.local, so the real Fapshi is unreachable.
  spawn(process.argv[2] === "start" ? "npm run start" : "npm run dev", {
    shell: true,
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    stdio: "inherit",
    env: {
      ...process.env,
      VERCEL_ENV: "",
      FAPSHI_BASE_URL: `http://127.0.0.1:${PORT}`,
      FAPSHI_API_USER: "fake-user",
      FAPSHI_API_KEY: "fake-key",
      FAPSHI_WEBHOOK_SECRET: WEBHOOK_SECRET,
    },
  }).on("exit", (code) => process.exit(code ?? 0));
});
