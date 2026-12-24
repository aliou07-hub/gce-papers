"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { LEVEL_COOKIE, LEVEL_LABEL, LEVELS } from "@/lib/level";
import type { GceLevel } from "@/lib/types";

function remember(level: GceLevel) {
  document.cookie = `${LEVEL_COOKIE}=${level}; path=/; max-age=31536000; samesite=lax`;
}

/** O Level or A Level: everything shown below follows this choice. */
export function LevelSwitch({ level, className = "" }: { level: GceLevel | null; className?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function choose(next: GceLevel) {
    remember(next);
    startTransition(() => router.refresh());
  }

  if (!level) {
    return (
      <div className={`flex flex-col gap-3 ${className}`} role="group" aria-label="Your level">
        {LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            disabled={pending}
            onClick={() => choose(l)}
            className={`tap-card rounded-3xl p-6 text-left text-white disabled:opacity-60 ${l === "O_LEVEL" ? "bg-accent-b" : "bg-accent-o"}`}
          >
            <span className="block text-2xl font-bold">{LEVEL_LABEL[l]}</span>
            <span className="mt-1 block text-sm font-medium text-white/90">
              {l === "O_LEVEL" ? "Ordinary Level, Form 5" : "Advanced Level, Upper Sixth"}
            </span>
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className={`grid grid-cols-2 gap-1 rounded-2xl bg-bg-mid p-1 ${className}`} role="group" aria-label="Your level">
      {LEVELS.map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={level === l}
          disabled={pending}
          onClick={() => choose(l)}
          className={`rounded-xl py-3 text-base font-bold transition-colors ${
            level === l ? "bg-accent-b text-white shadow-sm" : "text-ink-dim"
          } ${pending ? "opacity-60" : ""}`}
        >
          {LEVEL_LABEL[l]}
        </button>
      ))}
    </div>
  );
}
