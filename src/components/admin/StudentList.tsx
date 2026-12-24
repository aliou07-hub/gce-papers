import type { StudentRow } from "@/lib/admin";
import { ACADEMY_CONFIG } from "@/lib/academy/config";
import { LEVEL_LABEL, LEVELS } from "@/lib/level";

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: ACADEMY_CONFIG.timeZone });

function lastSeen(s: StudentRow, now: number): string {
  if (s.online) return "Online now";
  if (!s.last_seen_at) return "Not seen yet";
  const minutes = Math.floor((now - new Date(s.last_seen_at).getTime()) / 60_000);
  if (minutes < 60) return `Seen ${Math.max(1, minutes)} min ago`;
  if (minutes < 24 * 60) return `Seen ${Math.floor(minutes / 60)} h ago`;
  return `Seen ${day.format(new Date(s.last_seen_at))}`;
}

export function StudentList({ students, now }: { students: StudentRow[]; now: number }) {
  return (
    <ul className="divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-[#14151b]">
      {students.map((s) => (
        <li key={s.phone} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3">
          <div>
            <p className="flex items-center gap-2 font-semibold">
              <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${s.online ? "bg-accent-o-soft" : "bg-white/25"}`} />
              {s.phone}
            </p>
            <p className="mt-0.5 text-sm text-white/70">{lastSeen(s, now)}</p>
            <p className="text-xs text-white/60">Joined {day.format(new Date(s.joined_at))}</p>
          </div>
          <div className="text-right text-sm">
            {s.plans ? (
              LEVELS.filter((l) => s.plans?.[l]).map((l) => (
                <p key={l} className="font-semibold text-accent-o-soft">
                  {LEVEL_LABEL[l]} until {day.format(new Date(s.plans![l]!))}
                </p>
              ))
            ) : (
              <p className="text-white/70">{s.ever_subscribed ? "Plan ended" : "No plan"}</p>
            )}
            <p className="text-xs text-white/60">
              {s.papers} {s.papers === 1 ? "paper" : "papers"}, paid {s.paid_fcfa.toLocaleString("en-US")} FCFA
            </p>
            {s.free_used > 0 && <p className="text-xs text-white/60">Free quizzes used: {s.free_used}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}
