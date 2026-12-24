import type { Overview } from "@/lib/admin";
import { ACADEMY_CONFIG, type AcademyPlanKey } from "@/lib/academy/config";
import { LEVEL_LABEL } from "@/lib/level";

const fcfa = (n: number) => `${n.toLocaleString("en-US")} FCFA`;
const time = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: ACADEMY_CONFIG.timeZone });
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: ACADEMY_CONFIG.timeZone });

export function OverviewView({ data }: { data: Overview }) {
  const cards = [
    { icon: "🟢", label: "Online now", value: data.online, note: "seen in the last 5 minutes", href: "/admin/students?show=online" },
    { icon: "🎓", label: "Students", value: data.students, note: `${data.newToday} new today, ${data.newWeek} this week`, href: "/admin/students" },
    { icon: "⭐", label: "With a plan", value: data.subscribers, note: `O Level ${data.subscribersO}, A Level ${data.subscribersA}`, href: "/admin/students?show=subscribed" },
    { icon: "🎁", label: "Free quizzes used", value: data.freeUsed, note: "5 per new account" },
    { icon: "💰", label: "Money today", value: fcfa(data.moneyToday), note: "papers and plans" },
    { icon: "📅", label: "Last 30 days", value: fcfa(data.moneyMonth), note: "papers and plans" },
    { icon: "🔓", label: "All plans sold", value: fcfa(data.moneyPlans), note: "since the start" },
    { icon: "📄", label: "All papers sold", value: fcfa(data.moneyPapers), note: "since the start" },
  ];

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => {
          const body = (
            <>
              <p className="text-sm text-white/70">
                <span aria-hidden="true">{c.icon}</span> {c.label}
              </p>
              <p className="mt-1.5 text-2xl font-bold leading-tight">{c.value}</p>
              <p className="mt-1 text-xs text-white/60">{c.note}</p>
            </>
          );
          const box = "rounded-2xl border border-white/10 bg-[#14151b] p-4";
          return c.href ? (
            <a key={c.label} href={c.href} className={`${box} hover:border-white/30`}>
              {body}
            </a>
          ) : (
            <div key={c.label} className={box}>
              {body}
            </div>
          );
        })}
      </div>

      <section>
        <h2 className="text-lg font-semibold">Who bought a plan</h2>
        <p className="text-sm text-white/60">The 50 latest, newest first.</p>
        {data.latestPlans.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-white/10 bg-[#14151b] p-5 text-sm text-white/70">Nobody yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-[#14151b]">
            {data.latestPlans.map((p) => (
              <li key={`${p.phone}${p.paidAt}`} className="flex items-start justify-between gap-4 px-4 py-3">
                <div>
                  <p className="font-semibold">{p.phone}</p>
                  <p className="text-sm text-white/70">
                    {LEVEL_LABEL[p.level]}, {ACADEMY_CONFIG.plans[p.plan as AcademyPlanKey]?.label ?? p.plan}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-semibold">{fcfa(p.amount)}</p>
                  <p className="text-xs text-white/60">paid {time.format(new Date(p.paidAt))}</p>
                  {p.endsAt && <p className="text-xs text-white/60">until {day.format(new Date(p.endsAt))}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
