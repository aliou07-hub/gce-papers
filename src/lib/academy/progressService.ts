import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import { ACADEMY_CONFIG } from "./config";

export interface SubjectProgress {
  subjectId: string;
  /** Questions in the bank. */
  total: number;
  /** Different questions answered at least once. */
  done: number;
  /** Answers given in series (a second round counts again). */
  answered: number;
  /** Right answers in each finished block of 50. */
  blocks: number[];
}

export async function getProgress(userId: string): Promise<Map<string, SubjectProgress>> {
  const { data, error } = await supabaseAdmin().rpc("academy_progress", {
    p_user: userId,
    p_block: ACADEMY_CONFIG.session.reportEvery,
  });
  if (error) throw new Error(`read progress failed: ${error.message}`);
  const rows = data as { subject_id: string; total: number; done: number; answered: number; blocks: number[] }[];
  return new Map(rows.map((r) => [r.subject_id, { subjectId: r.subject_id, total: r.total, done: r.done, answered: r.answered, blocks: r.blocks }]));
}

export interface ReportItem {
  questionId: string;
  text: string;
  correct: boolean;
  yourAnswer: string | null;
  rightAnswer: string | null;
  explanation: string | null;
}

export interface BlockReport {
  items: ReportItem[];
  correct: number;
  /** Right answers and size of each series inside the block, in order. */
  series: { correct: number; total: number }[];
}

/** The nth finished block of 50 answers in a subject, or null if it is not finished. */
export async function getBlockReport(userId: string, subjectId: string, block: number): Promise<BlockReport | null> {
  const size = ACADEMY_CONFIG.session.reportEvery;
  const { data, error } = await supabaseAdmin()
    .from("academy_attempts")
    .select(
      "question_id, session_id, is_correct, selected_option_id, academy_sessions!inner(mode, is_preview), academy_questions(text, explanation, academy_question_options(id, label, text, is_correct))"
    )
    .eq("user_id", userId)
    .eq("subject_id", subjectId)
    .eq("academy_sessions.mode", "practice")
    .eq("academy_sessions.is_preview", false)
    .order("answered_at")
    .order("id")
    .range((block - 1) * size, block * size - 1);
  if (error) throw new Error(`read report failed: ${error.message}`);
  if (data.length < size) return null;

  type Question = { text: string; explanation: string | null; academy_question_options: { id: string; label: string; text: string; is_correct: boolean }[] };
  const series = new Map<string, { correct: number; total: number }>();
  const items = data.map((a): ReportItem => {
    const s = series.get(a.session_id) ?? { correct: 0, total: 0 };
    s.total++;
    if (a.is_correct) s.correct++;
    series.set(a.session_id, s);
    const q = a.academy_questions as unknown as Question;
    const show = (o?: { label: string; text: string }) => (o ? `${o.label}. ${o.text}` : null);
    return {
      questionId: a.question_id,
      text: q.text,
      correct: a.is_correct === true,
      yourAnswer: show(q.academy_question_options.find((o) => o.id === a.selected_option_id)),
      rightAnswer: show(q.academy_question_options.find((o) => o.is_correct)),
      explanation: q.explanation,
    };
  });
  return { items, correct: items.filter((i) => i.correct).length, series: [...series.values()] };
}
