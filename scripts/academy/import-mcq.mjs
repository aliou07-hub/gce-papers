// Imports verified Paper 1 MCQ questions (JSON files written during review)
// into the Academy. Usage: node scripts/academy/import-mcq.mjs <json files...> [--dry]
//
// Rules:
// - A question is approved only if it has 4 options and exactly one answer.
// - answer_source = "marking_scheme" when the checked answer agrees with the
//   shop's marking scheme, "generated" when the scheme was blank or wrong and
//   the answer was worked out during review (listed in the report).
// - Re-running is safe: (source document, question number) is unique.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const files = args.filter((a) => !a.startsWith("--"));
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const LABELS = ["A", "B", "C", "D"];

const keysCache = {};
function keyFor(level, msPrefix) {
  keysCache[level] ??= JSON.parse(readFileSync(new URL(`../../../scratch/academy-import/keys-${level}.json`, import.meta.url)));
  const hit = Object.entries(keysCache[level]).find(([id]) => id.startsWith(msPrefix));
  return hit ? hit[1].key : {};
}

const manifests = {};
async function docId(level, prefix) {
  manifests[level] ??= JSON.parse(readFileSync(new URL(`../../../scratch/academy-import/manifest-${level}.json`, import.meta.url)));
  const hits = manifests[level].filter((d) => d.id.startsWith(prefix));
  if (hits.length !== 1) return null;
  // Confirm it still exists in the shop.
  const row = must(await db.from("documents").select("id").eq("id", hits[0].id).maybeSingle(), "doc lookup");
  return row?.id ?? null;
}

let total = 0;
const report = [];
for (const file of files) {
  const p = JSON.parse(readFileSync(file, "utf8"));
  const key = p.ms_doc ? keyFor(p.level, p.ms_doc) : {};
  const errors = [];
  const rows = [];
  for (const q of p.questions) {
    if (!Array.isArray(q.o) || q.o.length < 2 || q.o.length > 4 || !LABELS.slice(0, q.o.length).includes(q.a) || !q.q?.trim()) {
      errors.push(`Q${q.n}: malformed`);
      continue;
    }
    const k = key[String(q.n)];
    const source = k === q.a ? "marking_scheme" : "generated";
    if (k && k !== q.a) report.push(`${p.level} ${p.subject} ${p.year} Q${q.n}: scheme says ${k}, checked answer ${q.a}`);
    if (!k) report.push(`${p.level} ${p.subject} ${p.year} Q${q.n}: scheme blank, checked answer ${q.a}`);
    rows.push({ q, source });
  }
  if (errors.length) { console.log(file, "ERRORS", errors); process.exitCode = 1; continue; }
  console.log(`${p.level} ${p.subject} ${p.year}: ${rows.length} questions (${p.skipped?.length ?? 0} skipped)`);
  total += rows.length;
  if (dry) continue;

  const name = p.subject;
  let subject = must(await db.from("academy_subjects").select("id").eq("level", p.level).eq("slug", slugify(name)).maybeSingle(), "subject");
  if (!subject) subject = must(await db.from("academy_subjects").insert({ level: p.level, slug: slugify(name), name, is_published: false }).select("id").single(), "create subject");
  const sourceDoc = await docId(p.level, p.q_doc);
  if (!sourceDoc) throw new Error(`source document ${p.q_doc} not found`);

  // Questions set aside after review: withdraw them if an earlier run imported them.
  for (const sk of p.skipped ?? []) {
    const old = must(await db.from("academy_questions").select("id").eq("source_document_id", sourceDoc).eq("source_question_no", sk.n).maybeSingle(), "skipped lookup");
    if (!old) continue;
    const used = must(await db.from("academy_attempts").select("id").eq("question_id", old.id).limit(1), "used");
    if (used.length) must(await db.from("academy_questions").update({ review_status: "rejected" }).eq("id", old.id), "reject");
    else must(await db.from("academy_questions").delete().eq("id", old.id), "delete skipped");
    console.log(`  withdrawn Q${sk.n} (${sk.why})`);
  }

  for (const { q, source } of rows) {
    const existing = must(await db.from("academy_questions").select("id").eq("source_document_id", sourceDoc).eq("source_question_no", q.n).maybeSingle(), "existing");
    const fields = {
      level: p.level, year: p.year, subject_id: subject.id, paper: p.paper ?? "Paper 1",
      type: q.o.length === 2 && q.o[0] === "True" ? "true_false" : "mcq_single",
      text: q.q.trim(), explanation: q.e?.trim() || null,
      source_document_id: sourceDoc, source_question_no: q.n,
      answer_source: source, review_status: "approved", approved_at: new Date().toISOString(),
    };
    let qid;
    if (existing) {
      must(await db.from("academy_questions").update(fields).eq("id", existing.id), "update q");
      qid = existing.id;
      // Options only replaced if nobody answered yet (attempts point at options).
      const used = must(await db.from("academy_attempts").select("id").eq("question_id", qid).limit(1), "used");
      if (used.length) continue;
      must(await db.from("academy_question_options").delete().eq("question_id", qid), "del opts");
    } else {
      qid = must(await db.from("academy_questions").insert(fields).select("id").single(), "insert q").id;
    }
    must(await db.from("academy_question_options").insert(q.o.map((text, i) => ({ question_id: qid, label: LABELS[i], text, is_correct: LABELS[i] === q.a, sort_order: i + 1 }))), "insert opts");
  }
}
console.log("TOTAL", total, dry ? "(dry run)" : "imported");
if (report.length) console.log("NOTES\n" + report.join("\n"));
