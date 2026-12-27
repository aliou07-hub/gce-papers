// End-to-end check of what a student does and pays for, against a local site
// started with `node scripts/dev-fake-fapshi.mjs` (fake Fapshi, no real money).
// Uses temporary accounts (numbers starting with 20000) and deletes them at the end.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const SITE = "http://localhost:3000";
const env = Object.fromEntries(
  readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")])
);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
const RUN_IP = `10.${Date.now() % 250}.${(Date.now() >> 8) % 250}.1`; // sign-ups are limited per address: one address per run
const failures = [];
const check = (name, ok, detail = "") => { if (ok) passed++; else { failures.push(name); console.log("FAIL", name, detail); } };

const PASSWORD = randomUUID();
const created = [];
let allSubjects = [];
async function student(n, extraCookie = "", freeQuiz = false) {
  const phone = `2000${String(Date.now()).slice(-3)}${String(n).padStart(2, "0")}`;
  const res = await fetch(`${SITE}/api/auth/signup`, {
    method: "POST", headers: { "Content-Type": "application/json", origin: SITE, "x-forwarded-for": RUN_IP, cookie: extraCookie },
    body: JSON.stringify({ phone, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`signup ${res.status} ${await res.text()}`);
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith("kaolo_session=")).split(";")[0];
  const id = must(await db.from("users").select("id").eq("phone_number", phone).single()).id;
  created.push(id);
  const { free_quiz } = must(await db.from("users").select("free_quiz").eq("id", id).single());
  check("a new account has the free quizzes", free_quiz === true);
  // Most checks are about what is closed without paying.
  if (!freeQuiz) must(await db.from("users").update({ free_quiz: false }).eq("id", id));
  const call = async (path, body, level) => {
    const r = await fetch(SITE + path, {
      method: body === undefined ? "GET" : "POST", redirect: "manual",
      headers: { cookie: level ? `${cookie}; gce_level=${level}` : cookie, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: r.status, headers: r.headers, text, json };
  };
  return { id, phone, cookie, call };
}
/** What the customer does on the (fake) payment page. False if the link is closed. */
const act = async (r, outcome) => (await fetch(r.json.checkoutUrl.replace("/checkout/", "/act/") + `?outcome=${outcome}`, { method: "POST" })).ok;
const settle = async (s, path) => {
  let status = "pending";
  for (const t = Date.now(); status === "pending" && Date.now() - t < 25000; ) { await sleep(1500); status = (await s.call(path)).json?.status; }
  return status;
};

const UUIDS = /[0-9a-f]{8}-[0-9a-f-]{27}/g;
/** Opens a level without going through a payment (payments are tested apart). */
async function grant(s, level) {
  must(await db.from("academy_subscriptions").insert({
    user_id: s.id, level, plan: "month1", amount_fcfa: 1, payment_status: "confirmed", momo_number: "699000000",
    starts_at: new Date(Date.now() - 60000).toISOString(), ends_at: new Date(Date.now() + 86400000).toISOString(),
  }));
}
/** Plays one series; the first question is answered wrong. Returns what was seen. */
async function playSeries(s, sub, name) {
  const start = await s.call("/api/academy/sessions", { subjectId: sub.id });
  check(`${name}: series starts`, start.status === 200, start.text.slice(0, 200));
  if (start.status !== 200) return null;
  const sid = start.json.sessionId;
  const { question_ids: ids } = must(await db.from("academy_sessions").select("question_ids").eq("id", sid).single());
  const options = must(await db.from("academy_question_options").select("id, question_id, is_correct").in("question_id", ids));
  const page = await s.call(`/academy/session/${sid}`);
  check(`${name}: page opens, answers not leaked`, page.status === 200 && !/is_correct|correctOptionId\\?":\\?"[0-9a-f]/.test(page.text));
  let marked = true;
  for (const [i, qid] of ids.entries()) {
    const mine = options.filter((o) => o.question_id === qid);
    const good = mine.find((o) => o.is_correct);
    const pick = i === 0 ? mine.find((o) => !o.is_correct) : good;
    const send = () => s.call(`/api/academy/sessions/${sid}/answer`, { questionId: qid, answer: { kind: "option", optionId: pick.id } });
    let r = await send();
    // More than 30 answers a minute: the site rightly slows this robot down. Wait like a student would.
    for (let wait = 0; r.status === 429 && wait < 14; wait++) { await sleep(5000); r = await send(); }
    if (!(r.status === 200 && r.json.correct === (i !== 0) && r.json.correctOptionId === good.id && r.json.explanation)) { marked = false; console.log(name, i, r.status, r.text.slice(0, 200)); }
  }
  check(`${name}: every answer marked properly`, marked);
  const done = await s.call(`/api/academy/sessions/${sid}/complete`, {});
  check(`${name}: score ${ids.length - 1}/${ids.length}`, done.status === 200 && done.json.correct === ids.length - 1, done.text.slice(0, 200));
  return { sid, ids, done: done.json };
}

async function quizzes(s, subjects) {
  const first = await s.call("/api/academy/sessions", { subjectId: subjects[0].id });
  check("nothing without paying", first.status === 403 && first.json.reason === "subscription_needed", first.text);
  await grant(s, "O_LEVEL");
  await grant(s, "A_LEVEL");
  for (const sub of subjects) {
    const played = await playSeries(s, sub, `${sub.level} ${sub.name}`);
    check(`${sub.level} ${sub.name}: 10 questions`, played?.ids.length === 10);
  }
  for (const level of new Set(subjects.map((x) => x.level))) {
    const space = await s.call("/space", undefined, level);
    check(`space ${level} shows last score`, space.status === 200 && /Last score 9\/10/.test(space.text.replaceAll("<!-- -->", "")));
    const list = new Set((await s.call("/academy", undefined, level)).text.match(UUIDS));
    const wrong = allSubjects.filter((x) => x.level !== level && list.has(x.id));
    const missing = allSubjects.filter((x) => x.level === level && !list.has(x.id));
    check(`academy ${level}: its subjects and only those`, wrong.length === 0 && missing.length === 0, JSON.stringify({ wrong, missing }));
  }
}

/** Five free quizzes per new account, in any subject; then nothing without paying. */
async function freeQuizzes(s, second) {
  const subs = allSubjects.filter((x) => x.level === "O_LEVEL").slice(0, 8);
  const [a, b] = subs;
  // The site lets a student open 20 quizzes in 10 minutes: this part opens exactly 20.
  const start = (who, sub) => who.call("/api/academy/sessions", { subjectId: sub.id });
  const rows = async () => must(await db.from("academy_sessions").select("id, subject_id, question_ids, is_free").eq("user_id", s.id));
  const text = async (path) => (await s.call(path, undefined, "O_LEVEL")).text.replaceAll("<!-- -->", "");
  check("free: offered on the pages", /5 free quizzes left/.test(await text("/space")) && /Start a free quiz/.test(await text(`/academy/subjects/${a.id}`)));
  const played = await playSeries(s, a, "free quiz");
  check("free: 5 questions played", played?.ids.length === 5);
  check("free: the end says 4 left", /4 free quizzes left/.test(await text(`/academy/session/${played.sid}`)));
  check("free: no retry of the mistakes", (await s.call("/api/academy/sessions", { subjectId: a.id, retryFromSessionId: played.sid })).status === 403);
  // The same subject again is allowed, and counts.
  const again = await start(s, a);
  check("free: same subject again, a new quiz", again.status === 200 && again.json.sessionId !== played.sid);
  // Seven other subjects at the same moment: only the three quizzes left are given.
  const rush = await Promise.all(subs.slice(1).map((x) => start(s, x)));
  const total = await rows();
  check("free: never more than 5, even all at once", rush.filter((r) => r.status === 200).length === 3 && rush.filter((r) => r.status === 403 && r.json.reason === "free_allowance_used").length === 4 && total.length === 5 && total.every((r) => r.is_free && r.question_ids.length <= 5), JSON.stringify(rush.map((r) => r.status)));
  check("free: one already started can be opened again", (await start(s, a)).json.sessionId === again.json.sessionId);
  must(await db.from("academy_sessions").update({ status: "completed" }).eq("user_id", s.id));
  for (const sub of subs) {
    const r = await start(s, sub);
    check(`free: all used, ${sub.name} needs a plan`, r.status === 403 && r.json.reason === "free_allowance_used", r.text);
  }
  check("free: the end shows the plans", /Your free quizzes are finished/.test(await text(`/academy/session/${played.sid}`)));
  // The database refuses too, whatever the site would ask.
  const row = (who, extra) => db.from("academy_sessions").insert({ user_id: who.id, subject_id: b.id, mode: "practice", question_ids: played.ids, is_free: true, ...extra });
  check("free: the database refuses a sixth", (await row(s, {})).error?.code === "42501");
  check("free: the database refuses more than 5 questions", (await row(second, { question_ids: [...played.ids, randomUUID()] })).error?.code === "23514");
  check("free: the database refuses a free retry", (await row(second, { mode: "review_mistakes" })).error?.code === "42501");
  // Second account on the same phone.
  const from = (cookie) => fetch(`${SITE}/api/academy/sessions`, { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify({ subjectId: a.id }) });
  check("free: not again for a second account on the same phone", (await from(`${second.cookie}; gce_free_quiz=${s.id}`)).status === 403);
  // Ten taps at once on one subject use one quiz.
  const taps = await Promise.all(Array.from({ length: 10 }, () => from(second.cookie)));
  const ids = await Promise.all(taps.map(async (r) => (await r.json()).sessionId));
  const opened = must(await db.from("academy_sessions").select("id, question_ids").eq("user_id", second.id));
  check("free: ten taps, one quiz of 5 questions", taps.every((r) => r.status === 200) && new Set(ids).size === 1 && opened.length === 1 && opened[0].question_ids.length === 5, JSON.stringify(taps.map((r) => r.status)));
  check("free: the phone is marked when it starts", taps.some((r) => r.headers.getSetCookie().some((c) => c.startsWith(`gce_free_quiz=${second.id}`) && /httponly/i.test(c))));
  await grant(s, "O_LEVEL");
  const paid = await start(s, b);
  check("free then paid: full series of 10", paid.status === 200 && must(await db.from("academy_sessions").select("question_ids").eq("id", paid.json.sessionId).single()).question_ids.length === 10);

  // Presence and the figures of the admin area.
  check("presence recorded", (await s.call("/api/presence", {})).status === 204 && (await fetch(`${SITE}/api/presence`, { method: "POST" })).status === 401);
  const list = async (filter) => must(await db.rpc("admin_students", { p_filter: filter, p_search: s.phone, p_limit: 50, p_offset: 0 }));
  const [me] = await list("online");
  check("admin list: online, plan, free quiz", me?.phone === s.phone && me.online && Boolean(me.plans?.O_LEVEL) && me.free_used === 5 && me.total === 1, JSON.stringify(me));
  check("admin list: filters", (await list("subscribed")).length === 1 && (await list("never")).length === 0 && (await list("expired")).length === 0 && (await list("all")).length === 1);
  const overview = must(await db.rpc("admin_overview"));
  check("admin figures", overview.online >= 1 && overview.subscribersO >= 1 && overview.freeUsed >= 6 && overview.latestPlans.some((p) => p.phone === s.phone && p.level === "O_LEVEL"), JSON.stringify(overview).slice(0, 300));
}

/** Series follow each other without repeating; result after 50; second round only at the very end. */
async function series(s, other) {
  const sub = allSubjects.find((x) => x.level === "O_LEVEL" && x.name === "ICT");
  await grant(s, "O_LEVEL");
  const pool = must(await db.from("academy_questions").select("id").eq("subject_id", sub.id).eq("review_status", "approved"));
  const seen = new Set();
  let answered = 0;
  let wrongInBlock = 0; // the first question of each series is answered wrong
  let repeated = 0;
  let secondRound = false;
  for (let n = 1; n <= 6; n++) {
    const played = await playSeries(s, sub, `series ${n}`);
    if (!played) return;
    if (seen.size >= pool.length) secondRound = true;
    else for (const id of played.ids) if (seen.has(id)) repeated++;
    played.ids.forEach((id) => seen.add(id));
    if (answered < 50) wrongInBlock++;
    const before = Math.floor(answered / 50);
    answered += played.ids.length;
    const expected = Math.floor(answered / 50) > before ? Math.floor(answered / 50) : null;
    check(`series ${n}: result announced only at 50`, played.done.progress.report === expected && played.done.progress.done === seen.size, JSON.stringify(played.done.progress));
  }
  // All at once, so that the result does not depend on the computer's speed.
  const burst = await Promise.all(Array.from({ length: 40 }, () => s.call(`/api/academy/sessions/${randomUUID()}/answer`, { questionId: randomUUID(), optionId: randomUUID() })));
  const blocked = burst.filter((r) => r.status === 429).length;
  check("answers are limited to 30 a minute", blocked >= 10, `${blocked} of 40 refused`);
  check("no question comes back before the subject is finished", repeated === 0, String(repeated));
  if (pool.length < 60) check("then a second round starts", secondRound);
  const path = `/academy/subjects/${sub.id}/report/1`;
  const report = await s.call(path);
  const text = report.text.replaceAll("<!-- -->", "");
  check(`50-question result: ${50 - wrongInBlock}/50 and the 50 answers`, report.status === 200 && text.includes(`aria-label="${50 - wrongInBlock} right answers out of 50"`) && (text.match(/Answer: /g) ?? []).length >= 50, `${report.status} ${(text.match(/right answers out of 50/) ?? []).length}`);
  check("unfinished result does not open", !(await s.call(`/academy/subjects/${sub.id}/report/2`)).text.includes("right answers out of 50"));
  check("result closed to someone who has not paid", !(await other.call(path)).text.includes("right answers out of 50"));
  must(await db.from("academy_subscriptions").update({ starts_at: new Date(Date.now() - 172800000).toISOString(), ends_at: new Date(Date.now() - 1000).toISOString() }).eq("user_id", s.id));
  check("result closed after the subscription", !(await s.call(path)).text.includes("right answers out of 50"));
}

/** Invitation: link, reward after a real payment only, credit used once. */
async function referral(a) {
  const code = must(await db.from("users").select("referral_code").eq("id", a.id).single()).referral_code;
  const page = await a.call("/invite");
  check("invite page shows the link", page.status === 200 && page.text.includes(`/r/${code}`));
  const link = await fetch(`${SITE}/r/${code}`, { redirect: "manual" });
  const refCookie = link.headers.getSetCookie()[0]?.split(";")[0] ?? "";
  check("link opens the sign-up page", link.status === 307 && link.headers.get("location").endsWith("/signup") && refCookie === `gce_ref=${code}`);
  const b = await student(30, refCookie);
  check("friend attached to the inviter", must(await db.from("users").select("referred_by").eq("id", b.id).single()).referred_by === a.id);
  const pay = async (who, body, outcome) => {
    const r = await who.call("/api/academy/subscriptions", body);
    await act(r, outcome);
    const status = await settle(who, `/api/academy/subscriptions/${r.json.subscriptionId}/status`);
    return { status, row: must(await db.from("academy_subscriptions").select("*").eq("id", r.json.subscriptionId).single()) };
  };
  const credit = async (who) => must(await db.rpc("academy_credit_balance", { p_user: who.id }));
  check("refused payment can be tried again", (await pay(b, { level: "A_LEVEL", plan: "month1" }, "refuse")).status === "retry");
  check("refused payment gives no reward", (await credit(a)) === 0);
  await pay(b, { level: "A_LEVEL", plan: "untilExam" }, "pay");
  check("10% of 9000 = 900 of credit, once (webhook sent twice)", (await credit(a)) === 900, String(await credit(a)));
  await pay(b, { level: "O_LEVEL", plan: "month1" }, "pay");
  check("only the first subscription is rewarded", (await credit(a)) === 900);
  const [x, y] = await Promise.all([
    a.call("/api/academy/subscriptions", { level: "O_LEVEL", plan: "month1"  }),
    a.call("/api/academy/subscriptions", { level: "A_LEVEL", plan: "month1" }),
  ]);
  const two = must(await db.from("academy_subscriptions").select("credit_fcfa, amount_fcfa").in("id", [x.json.subscriptionId, y.json.subscriptionId]));
  check("credit never used twice", two.reduce((n, r) => n + r.credit_fcfa, 0) <= 900, JSON.stringify(two));
  const used = await pay(a, { level: "O_LEVEL", plan: "month1" }, "pay");
  check("credit pays at most half: 750 of 1500", used.status === "confirmed" && used.row.credit_fcfa === 750 && used.row.amount_fcfa === 750, JSON.stringify(used.row));
  check("payment pages opened before are closed", !(await act(x, "pay")) && !(await act(y, "pay")));
  check("150 left", (await credit(a)) === 150);
}

/** Doors that must stay shut. */
async function doors(s) {
  for (const p of ["/api/admin/documents", "/api/admin/stats"]) check(`${p} closed to students`, (await s.call(p)).status === 401);
  const token = s.cookie.split("=")[1];
  const asAdmin = await fetch(`${SITE}/api/admin/stats`, { headers: { cookie: `kaolo_admin_session=${token}` } });
  check("a student cookie is not an admin cookie", asAdmin.status === 401);
  const forged = await fetch(`${SITE}/api/academy/sessions`, { method: "POST", headers: { cookie: s.cookie.slice(0, -4) + "abcd", "Content-Type": "application/json" }, body: "{}" });
  check("forged session refused", forged.status === 401);
  const hook = (secret, body) => fetch(`${SITE}/api/payments/fapshi/webhook`, { method: "POST", headers: { "Content-Type": "application/json", ...(secret ? { "x-wh-secret": secret } : {}) }, body: JSON.stringify(body) });
  check("payment message without the secret refused", (await hook(null, {})).status === 401 && (await hook("wrong", {})).status === 401);
  check("old KPAY address is gone", (await fetch(`${SITE}/api/payments/kpay/callback`, { method: "POST", body: "{}" })).status === 404);
  // Even with the secret, a lie about the status or the amount opens nothing.
  const order = () => s.call("/api/academy/subscriptions", { level: "O_LEVEL", plan: "month1" });
  const state = async (r) => must(await db.from("academy_subscriptions").select("payment_status").eq("id", r.json.subscriptionId).single()).payment_status;
  const lie = await order();
  await hook("local-fake-secret", { transId: lie.json.checkoutUrl.split("/").pop(), status: "SUCCESSFUL", amount: 1500, externalId: lie.json.subscriptionId });
  check("message claiming a payment that does not exist opens nothing", (await state(lie)) === "pending");
  const under = await order();
  await act(under, "under");
  check("too little money opens nothing", (await state(under)) === "pending");
  check("return page needs login", (await fetch(`${SITE}/pay/subscription/${under.json.subscriptionId}`, { redirect: "manual" })).status === 307);
  check("return page opens, whatever the address claims", (await s.call(`/pay/subscription/${under.json.subscriptionId}?status=successful`)).status === 200 && (await state(under)) === "pending");
  const home = await fetch(SITE);
  check("page cannot be framed", home.headers.get("x-frame-options") === "DENY" && home.headers.get("x-content-type-options") === "nosniff" && !home.headers.get("x-powered-by"));
  const anon = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (anon) {
    for (const t of ["users", "purchases", "documents", "academy_questions", "academy_question_options", "academy_referral_rewards"]) {
      const r = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${t}?select=*&limit=1`, { headers: { apikey: anon, authorization: `Bearer ${anon}` } });
      check(`database table ${t} closed to the public key`, r.status !== 200 || (await r.text()) === "[]");
    }
  } else console.log("(no public database key in .env.local: direct table access not tried)");
  // Logging in: script, plain form (slow network), repeated sign-up.
  const post = (path, body, headers = {}) => fetch(`${SITE}/api/auth/${path}`, { method: "POST", redirect: "manual", headers, body });
  const form = (password) => new URLSearchParams({ phone: s.phone, password });
  const page = { origin: SITE, referer: `${SITE}/login?next=%2Facademy` };
  const good = await post("login", form(PASSWORD), page);
  check("plain form logs in and opens the page asked for", good.status === 303 && good.headers.get("location") === "/academy" && good.headers.getSetCookie().some((c) => c.startsWith("kaolo_session=")));
  const bad = await post("login", form("wrong-one"), page);
  check("plain form, wrong password: back to the form", bad.status === 303 && bad.headers.get("location") === "/login?next=%2Facademy&error=401" && !bad.headers.getSetCookie().length);
  check("form on another site cannot log in", !(await post("login", form(PASSWORD), { origin: "https://evil.example" })).headers.getSetCookie().length);
  const json = { origin: SITE, "Content-Type": "application/json", "x-forwarded-for": RUN_IP };
  const again = async (password) => (await post("signup", JSON.stringify({ phone: s.phone, password }), json)).status;
  check("signing up twice with the same password lets the owner in, another password does not", (await again(PASSWORD)) === 200 && (await again("wrong-one")) === 409);
  for (const [from, to] of [["/", "/space"], ["/login?next=/level", "/level"], ["/login?next=//evil.example", "/space"]]) {
    const r = await fetch(SITE + from, { redirect: "manual", headers: { cookie: s.cookie } });
    check(`signed in, ${from} goes to ${to}`, r.status === 307 && new URL(r.headers.get("location"), SITE).href === SITE + to);
  }
  // Forgotten password: the admin side is checked in src/app/api/admin/passwords/route.test.ts.
  for (const cookie of ["", s.cookie, `kaolo_admin_session=${token}`]) {
    const r = await fetch(`${SITE}/api/admin/passwords`, { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify({ phone: s.phone, action: "reset" }) });
    check("only the admin can reset a password", r.status === 401);
  }
  check("admin lists closed to students", (await fetch(`${SITE}/api/admin/overview`, { headers: { cookie: s.cookie } })).status === 401 && (await fetch(`${SITE}/api/admin/students`, { method: "POST", headers: { cookie: s.cookie, "Content-Type": "application/json" }, body: JSON.stringify({ filter: "all", search: "", page: 0 }) })).status === 401);
  const adminPage = await fetch(`${SITE}/admin/passwords`, { redirect: "manual", headers: { cookie: s.cookie } });
  check("password page closed to students", adminPage.status === 307 && adminPage.headers.get("location").endsWith("/admin/login"));
  check("forgotten password page opens", (await (await fetch(`${SITE}/forgot`)).text()).includes("https://wa.me/237676203454"));
  const statuses = [];
  for (let i = 0; i < 10; i++) statuses.push((await fetch(`${SITE}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", origin: SITE }, body: JSON.stringify({ phone: s.phone, password: "wrong-one" }) })).status);
  check("password guessing is blocked", statuses[0] === 401 && statuses.slice(-4).every((x) => x === 429) && statuses.every((x) => x === 401 || x === 429), statuses.join());
}

async function shop(s, other) {
  const docs = must(await db.from("documents").select("id, level, year, subject, type, price_fcfa").eq("level", "O_LEVEL").eq("year", 2025));
  const pairs = docs.filter((d) => d.type === "QUESTIONS").map((q) => ({ q, m: docs.find((d) => d.type === "MARKING_SCHEME" && d.subject === q.subject) })).filter((p) => p.m);
  const preview = async (who, id) => {
    let r = await who.call(`/api/viewer/${id}`);
    // Like the real viewer: one more try when the download was cut.
    if (r.status >= 500) { console.log("download cut, second try", id); await sleep(900); r = await who.call(`/api/viewer/${id}`); }
    return r.status === 200 ? r.headers.get("x-kaolo-preview") : `HTTP ${r.status}`; };
  const buy = async (label, body, outcome, expected) => {
    const r = await s.call("/api/purchases/initiate", body);
    check(`${label}: payment page opened`, r.status === 200 && Boolean(r.json.checkoutUrl), r.text);
    await act(r, outcome);
    check(`${label}: ${expected}`, (await settle(s, `/api/purchases/${r.json.purchaseId}/status`)) === expected);
    check(`${label}: private to buyer`, (await other.call(`/api/purchases/${r.json.purchaseId}/status`)).status === 404);
    return r.json;
  };
  const yearDocs = async (level, year) => must(await db.from("documents").select("id, type, subject").eq("level", level).eq("year", year));
  const year = (level, y) => ({ type: "bundle", level, year: y });
  const all = async (who, docs) => { const out = []; for (let i = 0; i < docs.length; i += 4) out.push(...(await Promise.all(docs.slice(i, i + 4).map((d) => preview(who, d.id))))); return out; };
  const page = async (who, level, y) => (await who.call(`/level/${level}/year/${y}`)).text.replaceAll("<!-- -->", "");
  /** Every question paper is offered open on the page, three really open, and no marking scheme does. */
  const onlyQuestions = async (level, y, docs) => {
    const label = `${level} ${y}`;
    const questions = docs.filter((d) => d.type === "QUESTIONS");
    const schemes = docs.filter((d) => d.type !== "QUESTIONS");
    const html = await page(s, level, y);
    check(`${label}: all ${questions.length} question papers open on the page`, questions.every((d) => html.includes(`/viewer/${d.id}`)) && html.split("Open the paper").length - 1 >= questions.length && !/See the first page|marking scheme/i.test(html));
    const got = await all(s, [questions[0], questions[questions.length >> 1], questions.at(-1)]);
    check(`${label}: the papers really open`, got.every((x) => x === "false"), got.join());
    const refused = await all(s, schemes);
    check(`${label}: none of the ${schemes.length} marking schemes opens`, schemes.length > 0 && refused.every((x) => x === "HTTP 403"), refused.join());
  };
  const [a] = pairs;
  const before = await s.call(`/api/viewer/${a.q.id}`);
  check("before paying: first page at most", before.status === 403 || before.headers.get("x-kaolo-preview-pages") === "1", before.headers.get("x-kaolo-preview-pages"));
  check("before paying: nothing of the scheme", (await preview(s, a.m.id)) === "HTTP 403");
  const shown = await page(s, "O_LEVEL", 2025);
  check("year page: one price, no scheme", /500 FCFA/.test(shown) && /See the first page/.test(shown) && !/marking scheme/i.test(shown) && !/[^,]\b(200|250|400) FCFA/.test(shown));
  const years = (await s.call("/level/O_LEVEL/year")).text;
  check("years: 2021 to 2025, not 2026", [2021, 2022, 2023, 2024, 2025].every((y) => years.includes(`/year/${y}"`)) && !years.includes('/year/2026"'));
  check("2026 cannot be bought", (await s.call("/api/purchases/initiate", year("O_LEVEL", 2026))).status === 404);
  check("a single paper cannot be bought", (await s.call("/api/purchases/initiate", { type: "subject", level: "O_LEVEL", year: 2025, subject: a.q.subject, option: "both" })).status === 400);
  const [o25, a21, o24, a22] = await Promise.all([yearDocs("O_LEVEL", 2025), yearDocs("A_LEVEL", 2021), yearDocs("O_LEVEL", 2024), yearDocs("A_LEVEL", 2022)]);
  await Promise.all([
    (async () => {
      const r = await buy("O Level 2025", { ...year("O_LEVEL", 2025), amountFcfa: 1, price: 1 }, "pay", "confirmed");
      check("O Level 2025: 500 FCFA", r.amountFcfa === 500);
      await onlyQuestions("O_LEVEL", 2025, o25);
      check("O Level 2025: locked for others", (await preview(other, a.q.id)) !== "false");
      check("O Level 2025: not paid twice", (await s.call("/api/purchases/initiate", year("O_LEVEL", 2025))).status === 409);
      check("O Level 2025: page says it is yours", /All these papers are yours/.test(await page(s, "O_LEVEL", 2025)));
    })(),
    (async () => {
      const r = await buy("A Level 2021, webhook lost", year("A_LEVEL", 2021), "lost", "confirmed");
      check("A Level 2021: 500 FCFA", r.amountFcfa === 500);
      await onlyQuestions("A_LEVEL", 2021, a21);
      const o21 = await yearDocs("O_LEVEL", 2021);
      const got = await all(s, [o21.find((d) => d.type === "QUESTIONS"), o21.find((d) => d.type !== "QUESTIONS")]);
      check("A Level 2021: nothing of O Level 2021 opens", got[0] !== "false" && got[1] === "HTTP 403" && !/Open the paper/.test(await page(s, "O_LEVEL", 2021)), got.join());
    })(),
    (async () => {
      await buy("refused payment", year("O_LEVEL", 2024), "refuse", "retry");
      check("refused: stays locked", (await all(s, o24.slice(0, 3))).every((x) => x !== "false") && !/Open the paper/.test(await page(s, "O_LEVEL", 2024)));
    })(),
    (async () => {
      const again = await s.call("/api/purchases/initiate", year("A_LEVEL", 2022));
      await act(again, "refuse");
      check("refused then paid on the same page: delivered", (await act(again, "pay")) && (await settle(s, `/api/purchases/${again.json.purchaseId}/status`)) === "confirmed");
      await onlyQuestions("A_LEVEL", 2022, a22);
    })(),
    (async () => {
      // Bought before the change: everything paid for stays open.
      const old = pairs[1];
      must(await db.from("purchases").insert([
        { user_id: other.id, document_id: old.q.id, second_document_id: old.m.id, subject: old.q.subject, amount_paid_fcfa: 400, payment_status: "confirmed", momo_number: "", created_at: "2026-10-01T10:00:00Z" },
        { user_id: other.id, bundle_level: "O_LEVEL", bundle_year: 2023, amount_paid_fcfa: 400, payment_status: "confirmed", momo_number: "", created_at: "2026-10-01T10:00:00Z" },
      ]));
      const o23 = await yearDocs("O_LEVEL", 2023);
      const got = await all(other, [old.q, old.m, o23.find((d) => d.type === "QUESTIONS"), o23.find((d) => d.type !== "QUESTIONS")]);
      check("old purchases: paper, scheme and year stay open", got.every((x) => x === "false"), got.join());
      const html = await page(other, "O_LEVEL", 2023);
      check("old purchases: the page still shows every file", o23.every((d) => html.includes(`/viewer/${d.id}`)));
    })(),
  ]);
  // Page closed right after paying: "My papers" alone must deliver.
  const closed = await s.call("/api/purchases/initiate", year("O_LEVEL", 2022));
  await act(closed, "lost");
  const mine = await s.call("/purchases");
  check("page closed: delivered in My papers", closed.status === 200 && mine.text.includes("/level/O_LEVEL/year/2022"));
  const home = await s.call("/space", undefined, "O_LEVEL");
  check("bought years are in the O Level space", home.text.includes("/level/O_LEVEL/year/2025") && !home.text.includes("/level/A_LEVEL/year/2021"));
  const homeA = await s.call("/space", undefined, "A_LEVEL");
  check("bought years are in the A Level space", homeA.text.includes("/level/A_LEVEL/year/2021") && !homeA.text.includes("/level/O_LEVEL/year/2025"));
}

async function subscription(s, other, [level, otherLevel], prices) {
  const subject = allSubjects.find((x) => x.level === level);
  const foreign = allSubjects.find((x) => x.level === otherLevel);
  const T = (name) => `${level} plan: ${name}`;
  const pay = async (plan, outcome, lv = level) => {
    const r = await s.call("/api/academy/subscriptions", { level: lv, plan });
    if (r.status === 200) await act(r, outcome);
    return r;
  };
  const start = (sub = subject) => s.call("/api/academy/sessions", { subjectId: sub.id });
  const size = async (r) => (r.status === 200 ? must(await db.from("academy_sessions").select("question_ids").eq("id", r.json.sessionId).single()).question_ids.length : `HTTP ${r.status}`);
  const buy = async (plan, outcome, lv = level) => {
    const r = await pay(plan, outcome, lv);
    if (r.status !== 200) throw new Error(`${plan} ${r.status} ${r.text}`);
    await settle(s, `/api/academy/subscriptions/${r.json.subscriptionId}/status`);
    return must(await db.from("academy_subscriptions").select("*").eq("id", r.json.subscriptionId).single());
  };
  const answerFirst = async (sid) => {
    const { question_ids: q } = must(await db.from("academy_sessions").select("question_ids").eq("id", sid).single());
    const [opt] = must(await db.from("academy_question_options").select("id").eq("question_id", q[0]).eq("is_correct", false).limit(1));
    return s.call(`/api/academy/sessions/${sid}/answer`, { questionId: q[0], answer: { kind: "option", optionId: opt.id } });
  };

  check(T("nothing before paying"), (await size(await start())) === "HTTP 403");
  check(T("level is required"), (await s.call("/api/academy/subscriptions", { plan: "month1" })).status === 400);
  const refused = await pay("month1", "refuse");
  check(T("refused payment is announced"), (await settle(s, `/api/academy/subscriptions/${refused.json.subscriptionId}/status`)) === "retry");
  check(T("refused payment opens nothing"), (await size(await start())) === "HTTP 403");

  // Paid, webhook lost AND page closed: opening "My space" must unlock it.
  const paid = await pay("month1", "lost");
  check(T("active in its space"), /Open until/.test((await s.call("/space", undefined, level)).text));
  check(T("not shown as active in the other level"), !/Open until/.test((await s.call("/space", undefined, otherLevel)).text));
  check(T("private"), (await other.call(`/api/academy/subscriptions/${paid.json.subscriptionId}/status`)).status === 404);
  const full = await start();
  check(T("10 questions; unfinished series reopened, not replaced"), (await size(full)) === 10 && (await start()).json.sessionId === full.json.sessionId);
  check(T("other level stays shut"), (await size(await start(foreign))) === "HTTP 403");
  const row = must(await db.from("academy_subscriptions").select("*").eq("id", paid.json.subscriptionId).single());
  const days = (new Date(row.ends_at) - new Date(row.starts_at)) / 86400000;
  check(T(`1 month costs ${prices[0]}, ends 23:59 Douala`), row.level === level && row.amount_fcfa === prices[0] && days >= 28 && days < 33 && row.ends_at.includes("22:59:59"), JSON.stringify(row));

  const row2 = await buy("month3", "pay");
  check(T(`3 months cost ${prices[1]}, start when the first ends`), row2.amount_fcfa === prices[1] && row2.starts_at === row.ends_at && row2.payment_status === "confirmed", JSON.stringify(row2));

  // Buying the other level too: starts today, does not queue behind this one.
  const both = await buy("month1", "pay", otherLevel);
  check(T("the other level bought apart starts at once"), both.level === otherLevel && new Date(both.starts_at) < new Date() && (await size(await start(foreign))) === 10, JSON.stringify(both));
  must(await db.from("academy_subscriptions").delete().in("id", [row2.id, both.id]));

  // Move the end date to test the very last moment, then the expiry.
  const setEnd = async (ms) => must(await db.from("academy_subscriptions").update({ starts_at: new Date(Date.now() - 30 * 86400000).toISOString(), ends_at: new Date(Date.now() + ms).toISOString() }).eq("id", row.id));
  await setEnd(60_000);
  check(T("last minute still open"), (await size(await start())) === 10);
  await setEnd(-1000);
  check(T("after the end date, shut"), (await size(await start())) === "HTTP 403");
  check(T("quiz just begun may be finished"), (await answerFirst(full.json.sessionId)).status === 200);
  must(await db.from("academy_sessions").update({ started_at: new Date(Date.now() - 3 * 3600000).toISOString() }).eq("id", full.json.sessionId));
  const { question_ids: qs } = must(await db.from("academy_sessions").select("question_ids").eq("id", full.json.sessionId).single());
  const [o] = must(await db.from("academy_question_options").select("id").eq("question_id", qs[1]).limit(1));
  check(T("old paid quiz: answers refused"), (await s.call(`/api/academy/sessions/${full.json.sessionId}/answer`, { questionId: qs[1], answer: { kind: "option", optionId: o.id } })).status === 403);
  const page = await s.call(`/academy/session/${full.json.sessionId}`);
  check(T("old paid quiz: questions hidden"), !page.text.includes(qs[1]), `HTTP ${page.status}`);
  const retry = await s.call("/api/academy/sessions", { subjectId: subject.id, retryFromSessionId: full.json.sessionId });
  check(T("old paid quiz: no retry"), retry.status === 403 && retry.json.reason === "subscription_needed", retry.text);

  const row3 = await buy("untilExam", "pay");
  check(T(`until the exam costs ${prices[2]}, 30 June 2027`), row3.amount_fcfa === prices[2] && row3.ends_at.startsWith("2027-06-30T22:59:59"), JSON.stringify(row3));
  check(T("open again"), (await size(await start())) === 10);
}

/** Two plans paid while the page was closed: both must count, one after the other. */
async function twoPending(s) {
  const order = () => s.call("/api/academy/subscriptions", { level: "A_LEVEL", plan: "month1" });
  const forgotten = await order();
  const first = await order();
  check("a new payment page closes the forgotten one", !(await act(forgotten, "pay")));
  await act(first, "lost");
  await act(await order(), "lost");
  await s.call("/space");
  const rows = must(await db.from("academy_subscriptions").select("payment_status, starts_at, ends_at").eq("user_id", s.id).neq("payment_status", "failed").order("starts_at"));
  check("two payments, both webhooks lost: no day lost", rows.length === 2 && rows.every((r) => r.payment_status === "confirmed") && rows[1].starts_at === rows[0].ends_at, JSON.stringify(rows));
}

try {
  const subjects = must(await db.from("academy_subjects").select("id, name, level").eq("is_published", true).order("level").order("name"));
  console.log(`${subjects.length} published subjects`);
  allSubjects = subjects;
  const people = [];
  for (let i = 0; i < 19; i += 5) people.push(...(await Promise.all([0, 1, 2, 3, 4].filter((k) => i + k < 19).map((k) => student(i + k)))));
  people.push(...(await Promise.all([19, 20].map((k) => student(k, "", true)))));
  // 3 subjects an account = 30 answers, the most allowed in a minute.
  const groups = Array.from({ length: 11 }, (_, i) => subjects.filter((_, j) => j % 11 === i));
  const anonymous = await fetch(`${SITE}/space`, { redirect: "manual" });
  check("space needs login", anonymous.status === 307 && anonymous.headers.get("location").includes("/start?next=%2Fspace"));
  // ONLY=free or ONLY=shop runs that part alone, for a quick look. Publish only after a full run.
  const results = await Promise.allSettled(process.env.ONLY === "free" ? [freeQuizzes(people[19], people[20])] : process.env.ONLY === "shop" ? [shop(people[11], people[13])] : [
    ...groups.map((g, i) => quizzes(people[i], g)),
    shop(people[11], people[13]),
    subscription(people[12], people[13], ["O_LEVEL", "A_LEVEL"], [1500, 4000, 7000]),
    subscription(people[15], people[13], ["A_LEVEL", "O_LEVEL"], [2000, 5000, 9000]),
    twoPending(people[14]),
    series(people[16], people[13]),
    referral(people[17]),
    doors(people[18]),
    freeQuizzes(people[19], people[20]),
  ]);
  for (const r of results) if (r.status === "rejected") { failures.push(String(r.reason)); console.log("FAIL", r.reason); }
} finally {
  if (created.length) {
    must(await db.from("purchases").delete().in("user_id", created));
    must(await db.from("users").delete().in("id", created));
    const left = must(await db.from("users").select("id").in("id", created));
    console.log(`temporary accounts removed: ${created.length - left.length}/${created.length}`);
  }
}
console.log(`${passed} checks passed, ${failures.length} failed`);
process.exitCode = failures.length ? 1 : 0;
