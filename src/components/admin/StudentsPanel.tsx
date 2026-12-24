"use client";

import { useEffect, useState } from "react";
import { STUDENT_FILTERS, STUDENTS_PER_PAGE, type StudentFilter, type StudentRow } from "@/lib/admin";
import { StudentList } from "./StudentList";

export function StudentsPanel({ initialFilter }: { initialFilter: StudentFilter }) {
  const [filter, setFilter] = useState<StudentFilter>(initialFilter);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<{ students: StudentRow[]; at: number } | null>(null);
  const [error, setError] = useState(false);

  // A little after the last key typed, then every minute.
  useEffect(() => {
    let stopped = false;
    const load = async () => {
      try {
        const res = await fetch("/api/admin/students", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filter, search, page }),
        });
        if (!res.ok) throw new Error(String(res.status));
        const { students } = await res.json();
        if (stopped) return;
        setResult({ students, at: Date.now() });
        setError(false);
      } catch {
        if (!stopped) setError(true);
      }
    };
    const first = setTimeout(load, 250);
    const timer = setInterval(load, 60_000);
    return () => {
      stopped = true;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [filter, search, page]);

  const total = result?.students[0]?.total ?? 0;
  const pages = Math.ceil(total / STUDENTS_PER_PAGE);

  return (
    <div className="flex flex-col gap-4">
      <input
        type="tel"
        aria-label="Search a phone number"
        placeholder="🔎 Search a phone number"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(0);
        }}
        className="w-full rounded-xl border border-white/20 bg-[#14151b] px-4 py-3 text-base text-white placeholder:text-white/50"
      />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
        {(Object.keys(STUDENT_FILTERS) as StudentFilter[]).map((f) => (
          <button
            key={f}
            onClick={() => {
              setFilter(f);
              setPage(0);
            }}
            aria-pressed={filter === f}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${filter === f ? "bg-accent-b text-white" : "bg-white/10 text-white/80"}`}
          >
            {STUDENT_FILTERS[f]}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="rounded-lg bg-danger/20 px-4 py-3 text-sm">Could not refresh. Check your internet, or sign in again.</p>}
      {!result && !error && <p className="text-sm text-white/60">Loading…</p>}
      {result &&
        (result.students.length === 0 ? (
          <p className="rounded-2xl border border-white/10 bg-[#14151b] p-5 text-sm text-white/70">Nobody here.</p>
        ) : (
          <>
            <p className="text-sm text-white/70">
              {total} {total === 1 ? "student" : "students"}
            </p>
            <StudentList students={result.students} now={result.at} />
          </>
        ))}
      {(pages > 1 || page > 0) && (
        <div className="flex items-center justify-between">
          <button disabled={page === 0} onClick={() => setPage(page - 1)} className="rounded-lg bg-white/10 px-4 py-2 text-sm font-semibold disabled:opacity-30">
            ← Newer
          </button>
          <span className="text-sm text-white/60">
            Page {page + 1} of {Math.max(pages, page + 1)}
          </span>
          <button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)} className="rounded-lg bg-white/10 px-4 py-2 text-sm font-semibold disabled:opacity-30">
            Older →
          </button>
        </div>
      )}
    </div>
  );
}
