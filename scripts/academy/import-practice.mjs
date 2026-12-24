// Imports practice questions written for the Academy (not taken from a paper).
// Usage: node scripts/academy/import-practice.mjs <json files...> [--dry]
// File: { level, subject, questions: [{ q, o: [4 options], a: "A".."D", e }] }
//
// - They are marked paper = "Practice", answer_source = "generated".
// - Re-running is safe: the id comes from level + subject + text.
// - A text already in the subject (exam question included) is skipped.
// - Approved only once the four options are saved.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r; };
const LABELS = ["A", "B", "C", "D"];
const norm = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();
const uuid = (s) => createHash("sha256").update(s).digest("hex").slice(0, 32).replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12})$/, "$1-$2-5$3-8$4-$5");
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

for (const file of args.filter((a) => !a.startsWith("--"))) {
  const p = JSON.parse(readFileSync(file, "utf8"));
  const bad = p.questions.filter((q) => !q.q?.trim() || !q.e?.trim() || q.o?.length !== 4 || q.o.some((x) => !x?.trim()) || new Set(q.o.map(norm)).size !== 4 || !LABELS.includes(q.a));
  if (bad.length) throw new Error(`${file}: ${bad.length} malformed, e.g. ${JSON.stringify(bad[0])}`);
  const { data: subject } = must(await db.from("academy_subjects").select("id").eq("level", p.level).eq("name", p.subject).single(), `subject ${p.subject}`);
  const known = new Map();
  for (let from = 0; ; from += 1000) {
    const { data } = must(await db.from("academy_questions").select("id, text").eq("subject_id", subject.id).order("id").range(from, from + 999), "existing");
    data.forEach((r) => known.set(norm(r.text), r.id));
    if (data.length < 1000) break;
  }
  const fresh = new Map();
  for (const q of p.questions) if (!known.has(norm(q.q))) fresh.set(uuid(`${p.level}|${p.subject}|${norm(q.q)}`), q);
  console.log(`${p.level} ${p.subject}: ${known.size} before, ${fresh.size} new, ${p.questions.length - fresh.size} already there`);
  if (dry) continue;
  for (const part of chunks([...fresh], 100)) {
    must(await db.from("academy_questions").insert(part.map(([id, q]) => ({
      id, level: p.level, subject_id: subject.id, paper: "Practice", type: "mcq_single",
      text: q.q.trim(), explanation: q.e.trim(), answer_source: "generated", review_status: "needs_review",
    }))), "insert questions");
    must(await db.from("academy_question_options").insert(part.flatMap(([id, q]) => q.o.map((text, i) => ({ question_id: id, label: LABELS[i], text: text.trim(), is_correct: LABELS[i] === q.a, sort_order: i + 1 })))), "insert options");
    must(await db.from("academy_questions").update({ review_status: "approved", approved_at: new Date().toISOString() }).in("id", part.map(([id]) => id)), "approve");
  }
}
