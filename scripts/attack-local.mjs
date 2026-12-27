// Tries to cheat the LOCAL site (started with `node scripts/dev-fake-fapshi.mjs start`):
// getting papers without paying, reading someone else's purchases, entering the
// admin area, paying twice. Every check says what must NOT be possible.
// Uses temporary accounts (numbers starting with 20000) and deletes them at the end.
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID, createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { PDFDocument } from "pdf-lib";
import bcrypt from "bcryptjs";

const SITE = "http://localhost:3000";
const HOOK = "/api/payments/fapshi/webhook";
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
const failures = [];
const check = (name, ok, detail = "") => { if (ok) passed++; else { failures.push(name); console.log("FAIL", name, "|", String(detail).slice(0, 300)); } };

const IP = `10.${Date.now() % 250}.${(Date.now() >> 8) % 250}.2`;
const PASSWORD = randomUUID();
const created = [];
const JSON_HEADERS = { "Content-Type": "application/json", origin: SITE, "x-forwarded-for": IP };
const raw = async (path, { method = "GET", headers = {}, body } = {}) => {
  const r = await fetch(SITE + path, { method, headers, body, redirect: "manual" });
  const bytes = Buffer.from(await r.arrayBuffer());
  const text = bytes.toString("latin1");
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, headers: r.headers, bytes, text, json };
};
const cookieOf = (r) => r.headers.getSetCookie().find((c) => c.startsWith("kaolo_session="))?.split(";")[0];
async function student(n, free = false) {
  const phone = `2000${String(Date.now()).slice(-3)}${String(n).padStart(2, "0")}`;
  const r = await raw("/api/auth/signup", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ phone, password: PASSWORD }) });
  const cookie = cookieOf(r);
  if (!cookie) throw new Error(`signup ${r.status} ${r.text}`);
  const { id } = must(await db.from("users").select("id").eq("phone_number", phone).single());
  created.push(id);
  if (!free) must(await db.from("users").update({ free_quiz: false }).eq("id", id));
  return { id, phone, cookie, call: (path, body) => raw(path, { method: body === undefined ? "GET" : "POST", headers: { ...JSON_HEADERS, cookie }, body: body === undefined ? undefined : JSON.stringify(body) }) };
}
const act = async (url, outcome) => (await fetch(url.replace("/checkout/", "/act/") + `?outcome=${outcome}`, { method: "POST" })).ok;
const year = (level, y) => ({ type: "bundle", level, year: y });
const rowsOf = async (s, table = "purchases") => must(await db.from(table).select("*").eq("user_id", s.id).order("created_at"));

async function outside() {
  const id = randomUUID();
  const doors = [["GET", "/api/purchases"], ["POST", "/api/purchases/initiate"], ["GET", `/api/purchases/${id}/status`], ["GET", `/api/viewer/${id}`], ["POST", "/api/academy/sessions"], ["POST", `/api/academy/sessions/${id}/answer`], ["POST", `/api/academy/sessions/${id}/complete`], ["POST", "/api/academy/subscriptions"], ["GET", `/api/academy/subscriptions/${id}/status`], ["POST", "/api/presence"]];
  const adminDoors = [["GET", "/api/admin/documents"], ["POST", "/api/admin/documents"], ["PATCH", `/api/admin/documents/${id}`], ["DELETE", `/api/admin/documents/${id}`], ["GET", "/api/admin/overview"], ["GET", "/api/admin/stats"], ["POST", "/api/admin/students"], ["POST", "/api/admin/passwords"]];
  const s = await student(1);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const claims = { sub: s.id, phone: s.phone, username: "x", role: "admin", exp: Math.floor(Date.now() / 1000) + 9999 };
  const signed = (secret) => { const t = `${b64({ alg: "HS256" })}.${b64(claims)}`; return `${t}.${createHmac("sha256", secret).update(t).digest("base64url")}`; };
  const real = s.cookie.split("=")[1].split(".");
  const forged = { nothing: "", "no signature": `${b64({ alg: "none" })}.${b64(claims)}.`, "empty key": signed("\0"), "guessed key": signed("secret"), "own token as admin": s.cookie.split("=")[1], "own token changed": `${real[0]}.${b64(claims)}.${real[2]}` };
  for (const [name, token] of Object.entries(forged)) {
    const got = await Promise.all(adminDoors.map(([method, path]) => raw(path, { method, headers: { ...JSON_HEADERS, cookie: `kaolo_admin_session=${token}; ${s.cookie}` }, body: method === "GET" || method === "DELETE" ? undefined : "{}" })));
    check(`admin doors closed: ${name}`, got.every((r) => r.status === 401), got.map((r) => r.status));
    const pages = await Promise.all(["", "/students", "/documents", "/stats", "/passwords"].map((p) => raw(`/admin${p}`, { headers: { cookie: `kaolo_admin_session=${token}` } })));
    check(`admin pages closed: ${name}`, pages.every((r) => r.status === 307), pages.map((r) => r.status));
    if (name === "own token as admin") continue;
    const mine = await Promise.all(doors.map(([method, path]) => raw(path, { method, headers: { ...JSON_HEADERS, cookie: `kaolo_session=${token}` }, body: method === "GET" ? undefined : "{}" })));
    check(`student doors closed: ${name}`, mine.every((r) => r.status === 401), mine.map((r) => r.status));
  }
  // The header that once let requests skip the whole middleware of Next.js.
  const skip = await raw("/admin", { headers: { "x-middleware-subrequest": "src/middleware:src/middleware:src/middleware:src/middleware:src/middleware" } });
  check("middleware cannot be skipped", skip.status === 307 && !/students/i.test(skip.text), skip.status);

  // Another site trying to sign the student in to someone else's account.
  const good = JSON.stringify({ phone: s.phone, password: PASSWORD });
  const tries = [{ origin: "https://evil.example", "Content-Type": "text/plain" }, { origin: "null", "Content-Type": "text/plain" }, { "Content-Type": "application/json" }];
  for (const path of ["/api/auth/login", "/api/auth/signup"]) for (const headers of tries) {
    const r = await raw(path, { method: "POST", headers: { "x-forwarded-for": IP, ...headers }, body: good });
    check(`${path} refused from ${headers.origin ?? "nowhere"}`, r.status === 400 && !cookieOf(r), r.status);
  }
  const form = await raw("/api/auth/login", { method: "POST", headers: { origin: "https://evil.example", "x-forwarded-for": IP, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ phone: s.phone, password: PASSWORD }).toString() });
  check("login form refused from another site", !cookieOf(form), form.status);
  check("normal login still works", Boolean(cookieOf(await raw("/api/auth/login", { method: "POST", headers: JSON_HEADERS, body: good }))));
  const huge = await raw("/api/auth/login", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ phone: s.phone, password: "x".repeat(500_000) }) });
  check("giant password refused", huge.status === 400, huge.status);
  for (const next of ["//evil.example", "https://evil.example", "/\\evil.example", "/%09/evil.example", "javascript:alert(1)"]) {
    const r = await raw(`/login?next=${encodeURIComponent(next)}`, { headers: { cookie: s.cookie } });
    check(`no jump to another site: ${next}`, new URL(r.headers.get("location") ?? SITE, SITE).host === "localhost:3000", r.headers.get("location"));
  }
  const xss = await raw(`/login?next=${encodeURIComponent('/"><script>alert(1)</script>')}&error=${encodeURIComponent("<script>alert(1)</script>")}`);
  check("no script injected in the login page", !xss.text.includes("<script>alert(1)"));
  const h = (await raw("/")).headers;
  check("protective headers", h.get("x-frame-options") === "DENY" && /frame-ancestors 'none'/.test(h.get("content-security-policy")) && h.get("x-content-type-options") === "nosniff" && !h.get("x-powered-by"));

  const secrets = ["SUPABASE_SERVICE_ROLE_KEY", "SESSION_SECRET", "ADMIN_PASSWORD"].map((k) => env[k]).filter(Boolean);
  const files = readdirSync(".next/static", { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => readFileSync(`${f.parentPath}/${f.name}`, "latin1"));
  check("no secret in what browsers download", files.length > 10 && !files.some((f) => secrets.some((k) => f.includes(k))), files.length);
  if (env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    for (const t of ["users", "admins", "purchases", "documents", "academy_questions", "academy_question_options", "academy_subscriptions"]) {
      const { data, error } = await anon.from(t).select("*").limit(1);
      check(`database closed to the public: ${t}`, Boolean(error) || data.length === 0, JSON.stringify(data)?.length);
    }
    check("PDF store closed to the public", !((await anon.storage.from("documents").list("")).data ?? []).length);
  }
}

async function payments() {
  const [s, thief] = [await student(2), await student(3)];
  const paper = must(await db.from("documents").select("id").eq("level", "O_LEVEL").eq("year", 2024).eq("type", "QUESTIONS").limit(1))[0];
  const opens = async (who) => (await who.call(`/api/viewer/${paper.id}`)).headers.get("x-kaolo-preview") === "false";
  const buy = (who, y = 2024) => who.call("/api/purchases/initiate", year("O_LEVEL", y));

  const cheap = await buy(thief);
  const ref = cheap.json.checkoutUrl.split("/").pop();
  const hook = (secret, body) => raw(HOOK, { method: "POST", headers: { "Content-Type": "application/json", ...(secret === null ? {} : { "x-wh-secret": secret }) }, body: JSON.stringify(body) });
  const lie = { transId: ref, status: "SUCCESSFUL", amount: 500, externalId: cheap.json.purchaseId };
  check("false payment notice without secret", (await hook(null, lie)).status === 401);
  check("false payment notice with a wrong secret", (await hook("guess", lie)).status === 401);
  await hook("local-fake-secret", lie); // even with the right secret, the notice itself is not believed
  check("a notice alone never unlocks", (await rowsOf(thief))[0].payment_status === "pending" && !(await opens(thief)));
  check("strange payment number refused", (await hook("local-fake-secret", { transId: "../initiate-pay" })).status === 400);
  await act(cheap.json.checkoutUrl, "under");
  await raw(`/pay/purchase/${cheap.json.purchaseId}?status=SUCCESSFUL`, { headers: { cookie: thief.cookie } });
  await thief.call(`/api/purchases/${cheap.json.purchaseId}/status`);
  check("499 FCFA instead of 500 unlocks nothing", (await rowsOf(thief))[0].payment_status === "pending" && !(await opens(thief)));
  const odd = await Promise.all([{ ...year("O_LEVEL", 2023), user_id: s.id, userId: s.id, payment_status: "confirmed" }, year("O_LEVEL", -1), year("X", 2024), year("O_LEVEL", 1e30), [], "x"].map((b) => thief.call("/api/purchases/initiate", b)));
  check("strange orders: nothing for free", odd[0].json.confirmed === false && odd[0].json.amountFcfa === 500 && odd.slice(1).every((r) => r.status === 400 || r.status === 404), odd.map((r) => r.status));
  check("an order is only for oneself", (await rowsOf(s)).length === 0);

  // Paid, notice lost, and the student taps "buy" again.
  const five = await Promise.all([1, 2, 3, 4, 5].map(() => buy(s)));
  const links = five.filter((r) => r.status === 200);
  check("five taps at once: one payment page", links.length === 1, five.map((r) => r.status));
  await act(links[0].json.checkoutUrl, "lost");
  await sleep(4500);
  const again = await buy(s);
  check("already paid, notice lost: not charged again", again.status === 409, again.text);
  check("already paid, notice lost: delivered", await opens(s));
  check("delivered to the buyer only", !(await opens(thief)));
  check("one payment only", (await rowsOf(s)).filter((r) => r.payment_status === "confirmed").length === 1);
  for (const path of [`/api/purchases/${links[0].json.purchaseId}/status`]) check("someone else's purchase is invisible", (await thief.call(path)).status === 404);
  check("someone else's purchase is not listed", !(await thief.call("/api/purchases")).text.includes(links[0].json.purchaseId) && !(await thief.call("/purchases")).text.includes("O Level 2024"));

  // An old page left open must not be payable once a new one exists.
  const old = await buy(s, 2022);
  await sleep(4500);
  const fresh = await buy(s, 2022);
  check("a new payment page closes the old one", fresh.status === 200 && !(await act(old.json.checkoutUrl, "pay")), fresh.text);
  // Paid with a lost notice, then straight to the year page.
  await act(fresh.json.checkoutUrl, "lost");
  check("notice lost: the year page delivers", /All these papers are yours/.test((await s.call("/level/O_LEVEL/year/2022")).text));

  const shown = await thief.call(`/api/viewer/${paper.id}`);
  const full = await s.call(`/api/viewer/${paper.id}`);
  const pages = async (r) => (await PDFDocument.load(r.bytes, { ignoreEncryption: true })).getPageCount();
  check("without paying: one page really leaves the server", shown.status === 403 || (await pages(shown)) === 1, shown.status);
  const { file_path } = must(await db.from("documents").select("file_path").eq("id", paper.id).single());
  const stored = Buffer.from(await must(await db.storage.from("documents").download(file_path)).arrayBuffer());
  check("after paying: exactly the original PDF", full.bytes.equals(stored), `${full.bytes.length}/${stored.length}`);
  check("a paper is never kept by a shared cache", /no-store/.test(full.headers.get("cache-control")));
  const weird = await Promise.all(["'", "1 or 1=1", "%2e%2e%2f", "------------------------------------"].map((x) => thief.call(`/api/viewer/${encodeURIComponent(x)}`)));
  check("strange paper numbers open nothing", weird.every((r) => r.status === 404), weird.map((r) => r.status));
}

async function academy() {
  const [s, thief, free] = [await student(4), await student(5), await student(6, true)];
  const plan = (who, level) => who.call("/api/academy/subscriptions", { level, plan: "month1", price: 1, amount: 1 });
  // Two plans paid at the very same instant (written directly: the site closes the first page).
  const first = await plan(s, "O_LEVEL");
  await act(first.json.checkoutUrl, "refuse"); // attempt under way, then paid below
  const second = await plan(s, "O_LEVEL");
  if (second.status === 200) {
    const two = [first, second].map((r) => act(r.json.checkoutUrl, "pay"));
    await Promise.all(two);
  }
  const paid = (await rowsOf(s, "academy_subscriptions")).filter((r) => r.payment_status === "confirmed");
  check("plan paid: open", paid.length >= 1 && paid.every((r) => r.amount_fcfa === 1500), JSON.stringify(paid));
  check("someone else's plan is invisible", (await thief.call(`/api/academy/subscriptions/${second.json?.subscriptionId}/status`)).status === 404);

  const subs = must(await db.from("academy_subjects").select("id, level").eq("is_published", true));
  const o = subs.filter((x) => x.level === "O_LEVEL");
  const mine = await s.call("/api/academy/sessions", { subjectId: o[0].id });
  check("paid quiz starts", mine.status === 200, mine.text);
  const { question_ids: ids } = must(await db.from("academy_sessions").select("question_ids").eq("id", mine.json.sessionId).single());
  const option = must(await db.from("academy_question_options").select("id").eq("question_id", ids[0]).limit(1))[0].id;
  const answer = { questionId: ids[0], answer: { kind: "option", optionId: option } };
  const stolen = await Promise.all([thief.call(`/api/academy/sessions/${mine.json.sessionId}/answer`, answer), thief.call(`/api/academy/sessions/${mine.json.sessionId}/complete`, {}), thief.call("/api/academy/sessions", { subjectId: o[0].id }), thief.call("/api/academy/sessions", { subjectId: o[0].id, retryFromSessionId: mine.json.sessionId })]);
  check("someone else's quiz cannot be used", stolen.every((r) => r.status === 403 || r.status === 404), stolen.map((r) => r.status));
  check("someone else's quiz page shows nothing", !(await thief.call(`/academy/session/${mine.json.sessionId}`)).text.includes(ids[1]));
  const twice = await Promise.all([1, 2, 3, 4].map(() => s.call(`/api/academy/sessions/${mine.json.sessionId}/answer`, answer)));
  const { count } = await db.from("academy_attempts").select("id", { count: "exact", head: true }).eq("session_id", mine.json.sessionId).eq("question_id", ids[0]);
  check("four answers at once count once", count === 1, `${count} ${twice.map((r) => r.status)}`);
  const other = subs.find((x) => x.level === "A_LEVEL");
  check("O Level plan does not open A Level", (await s.call("/api/academy/sessions", { subjectId: other.id })).status === 403);

  const starts = await Promise.all(o.slice(0, 12).map((x) => free.call("/api/academy/sessions", { subjectId: x.id })));
  const got = must(await db.from("academy_sessions").select("id").eq("user_id", free.id).eq("is_free", true)).length;
  check("twelve free quizzes asked at once: five at most", got >= 1 && got <= 5, `${got} ${starts.map((r) => r.status)}`);
}

/** Two confirmations hitting the server at the same instant, both pending with a payment. */
async function sameInstant() {
  const s = await student(7);
  const open = async () => (await s.call("/api/academy/subscriptions", { level: "A_LEVEL", plan: "month1" })).json;
  const a = await open();
  await act(a.checkoutUrl, "lost");
  // Hide the first one for a moment so that the site does not settle it when the second opens.
  must(await db.from("academy_subscriptions").update({ payment_status: "failed" }).eq("id", a.subscriptionId));
  const b = await open();
  await act(b.checkoutUrl, "lost");
  must(await db.from("academy_subscriptions").update({ payment_status: "pending" }).eq("id", a.subscriptionId));
  const hook = (x) => raw(HOOK, { method: "POST", headers: { "Content-Type": "application/json", "x-wh-secret": "local-fake-secret" }, body: JSON.stringify({ transId: x.checkoutUrl.split("/").pop() }) });
  const got = await Promise.all([hook(a), hook(b), hook(a), hook(b)]);
  const rows = (await rowsOf(s, "academy_subscriptions")).sort((x, y) => String(x.starts_at).localeCompare(String(y.starts_at)));
  check("two plans confirmed at the same instant: no day lost", rows.length === 2 && rows.every((r) => r.payment_status === "confirmed") && rows[1].starts_at === rows[0].ends_at, got.map((r) => r.status) + JSON.stringify(rows.map((r) => [r.payment_status, r.starts_at, r.ends_at])));
}

async function signedOut() {
  const [s, gone] = [await student(8), await student(9)];
  const before = await s.call("/api/purchases");
  await gone.call("/api/purchases");
  must(await db.from("users").update({ password_hash: await bcrypt.hash("new-password-1", 10) }).eq("id", s.id));
  must(await db.from("users").delete().eq("id", gone.id));
  const login = await raw("/api/auth/login", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ phone: s.phone, password: "new-password-1" }) });
  const fresh = cookieOf(login);
  check("new password: the owner is in at once", before.status === 200 && (await raw("/api/purchases", { headers: { cookie: fresh } })).status === 200, login.status);
  await sleep(62_000);
  check("new password: the old phone is out", (await s.call("/api/purchases")).status === 401);
  check("deleted account: out", (await gone.call("/api/purchases")).status === 401);
  const space = await s.call("/space");
  check("old phone is sent to log in again", /signed-out/.test((space.headers.get("location") ?? "") + space.text), space.status);
  const out = await s.call("/signed-out");
  check("old phone can log in again", out.headers.get("location")?.endsWith("/login") && /kaolo_session=;/.test(out.headers.getSetCookie().join()), out.headers.get("location"));
  check("the owner stays in", (await raw("/signed-out", { headers: { cookie: fresh } })).headers.get("location")?.endsWith("/space"));
}

try {
  for (const r of await Promise.allSettled([outside(), payments(), academy(), sameInstant(), signedOut()])) if (r.status === "rejected") { failures.push(String(r.reason)); console.log("FAIL", r.reason); }
} finally {
  if (created.length) {
    must(await db.from("purchases").delete().in("user_id", created));
    must(await db.from("users").delete().in("id", created));
    console.log(`temporary accounts left: ${must(await db.from("users").select("id").in("id", created)).length}`);
  }
}
console.log(`${passed} attacks held, ${failures.length} failed`);
process.exitCode = failures.length ? 1 : 0;
