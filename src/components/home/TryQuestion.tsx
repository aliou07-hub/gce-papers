"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";

/**
 * One sample question on the homepage, answerable without an account, so a
 * student feels what the Academy is like before signing up. It is a fixed
 * public sample (not taken from the Academy question bank), so checking it
 * in the browser reveals nothing.
 */
const SAMPLE = {
  subject: "Biology · O Level",
  text: "Which part of the cell controls all its activities?",
  options: [
    { id: "a", label: "A", text: "Cell membrane" },
    { id: "b", label: "B", text: "Nucleus" },
    { id: "c", label: "C", text: "Cytoplasm" },
    { id: "d", label: "D", text: "Vacuole" },
  ],
  correct: "b",
  explanation: "The nucleus holds the cell's DNA, which carries the instructions for everything the cell does.",
};

export function TryQuestion() {
  const [picked, setPicked] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const right = picked === SAMPLE.correct;

  return (
    <div className="rounded-3xl border-2 border-glass-border bg-white p-5 shadow-[0_12px_32px_-18px_rgba(28,23,18,0.35)]">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-ink-faint">{SAMPLE.subject}</span>
        <span className="h-2 w-24 overflow-hidden rounded-full bg-bg-mid">
          <span className="block h-full rounded-full bg-accent-o transition-[width] duration-500" style={{ width: checked ? "100%" : "10%" }} />
        </span>
      </div>
      <p className="mt-3 text-lg font-semibold leading-snug text-ink">{SAMPLE.text}</p>

      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {SAMPLE.options.map((o) => {
          const isPicked = picked === o.id;
          const isRight = o.id === SAMPLE.correct;
          let style = "border-glass-border";
          if (!checked && isPicked) style = "border-accent-b bg-accent-b/10";
          if (checked && isRight) style = "border-accent-o bg-accent-o/10";
          if (checked && isPicked && !isRight) style = "border-danger bg-danger/10";
          return (
            <button
              key={o.id}
              type="button"
              disabled={checked}
              onClick={() => setPicked(o.id)}
              className={`flex min-h-[48px] items-center gap-3 rounded-2xl border-2 bg-white px-3 py-2 text-left text-[15px] text-ink transition-colors ${style}`}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-glass-border text-sm font-bold text-ink-dim">
                {o.label}
              </span>
              {o.text}
            </button>
          );
        })}
      </div>

      {!checked ? (
        <Button className="mt-4 w-full py-3 text-base" disabled={!picked} onClick={() => setChecked(true)}>
          Check my answer
        </Button>
      ) : (
        <div className="mt-4" role="status">
          <div className={`rounded-2xl p-4 ${right ? "bg-accent-o/10" : "bg-danger/5"}`}>
            <p className={`text-lg font-bold ${right ? "text-accent-o" : "text-danger"}`}>
              {right ? "Correct! 🎉" : "Not quite — the answer is B"}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-ink-dim">{SAMPLE.explanation}</p>
          </div>
          <p className="mt-4 text-center text-sm font-semibold text-ink">
            That&apos;s how the Academy works. Want more questions like this?
          </p>
          <Link href="/academy" className="mt-3 block">
            <Button variant="ghost" className="w-full py-3 text-base">
              Practise free in the Academy
            </Button>
          </Link>
        </div>
      )}
    </div>
  );
}
