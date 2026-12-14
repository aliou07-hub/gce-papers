import type { QuestionType } from "./answerCheck";

/**
 * The ONLY shape of a question that may be sent to the browser before it is
 * answered: no correct flag, no correct value, no explanation, no solution.
 * Built field by field (allow-list), so a new answer column added to the
 * table later can never leak by accident.
 */
export interface StudentQuestion {
  id: string;
  type: QuestionType;
  text: string;
  unit: string | null;
  options: { id: string; label: string; text: string }[];
}

export function toStudentQuestion(row: {
  id: string;
  type: QuestionType;
  text: string;
  numeric_unit: string | null;
  options?: { id: string; label: string; text: string; sort_order?: number }[];
}): StudentQuestion {
  const options = [...(row.options ?? [])]
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((o) => ({ id: o.id, label: o.label, text: o.text }));
  return { id: row.id, type: row.type, text: row.text, unit: row.numeric_unit, options };
}
