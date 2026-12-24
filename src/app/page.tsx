import Link from "next/link";
import { unstable_cache } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase/server";
import { ACADEMY_CONFIG } from "@/lib/academy/config";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { HeroPaperStack } from "@/components/app/HeroPaperStack";
import { TryQuestion } from "@/components/home/TryQuestion";

// The same page for everyone, ready in advance: signed-in students are sent to
// their space by src/middleware.ts before it.
export const revalidate = 3600;

const STEPS = [
  { title: "Create your free account", text: "Just your phone number and a password. No email needed." },
  { title: "Practise a little every day", text: "Short quizzes in the Academy. Keep your daily streak going 🔥" },
  { title: "Revise with real past papers", text: "See the first page, pay with Mobile Money, keep the paper." },
];

const getCatalogStats = unstable_cache(async () => {
  const supabase = supabaseAdmin();
  const { data, error } = await supabase.from("documents").select("subject, year");
  if (error) {
    console.error("[homepage] Supabase query failed:", error.message, error);
  }
  const rows = data ?? [];
  const subjects = new Set(rows.map((r) => String(r.subject).split(" — ")[0]));
  const years = rows.map((r) => r.year as number);
  return {
    total: rows.length,
    subjects: subjects.size,
    minYear: years.length ? Math.min(...years) : 2021,
    maxYear: years.length ? Math.max(...years) : new Date().getFullYear(),
  };
}, ["home-catalog-stats"], { revalidate: 3600 });

function Check({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2 text-sm leading-relaxed text-ink">
      <span aria-hidden="true" className="mt-[1px] font-bold text-accent-o">
        ✓
      </span>
      <span>{children}</span>
    </li>
  );
}

export default async function Home() {
  const stats = await getCatalogStats();

  return (
    <>
      <section className="landing-hero">
        <div className="mx-auto flex w-full max-w-5xl flex-col px-5 pt-5">
          <div className="flex items-center justify-between py-3">
            <span className="flex items-center gap-2 text-[15px] font-bold text-ink">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/branding/mark.webp" alt="" width={26} height={26} className="h-[26px] w-[26px]" />
              GCE Papers
            </span>
            <Link
              href="/login"
              className="rounded-full border border-glass-border bg-white px-4 py-2 text-sm font-semibold text-ink"
            >
              Log in
            </Link>
          </div>

          {/* Headline: what the site is for, in one line a student understands */}
          <div className="max-w-2xl pb-6 pt-6 md:pt-10">
            <p className="inline-flex rounded-full bg-accent-b/10 px-3 py-1 text-xs font-semibold text-accent-b">
              For O Level &amp; A Level students in Cameroon
            </p>
            <h1 className="mt-3 text-[2.1rem] font-bold leading-[1.12] tracking-[-0.01em] text-ink md:text-[2.75rem]">
              Get ready for your GCE.
            </h1>
            <p className="mt-3 text-[17px] leading-relaxed text-ink-dim">
              Practise every day with quick quizzes, and revise with real past papers. Two ways to
              prepare, one account.
            </p>
          </div>

          {/* The two spaces of the site, side by side — both visible on the first screen of a phone */}
          <div className="stagger grid grid-cols-2 gap-3 pb-10 md:gap-4">
            <div className="tap-card flex flex-col rounded-3xl border-2 border-accent-b/25 bg-white p-4 shadow-[0_16px_36px_-22px_rgba(31,95,214,0.55)] md:p-6">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-b/10 text-2xl md:h-12 md:w-12" aria-hidden="true">
                🎯
              </span>
              <span className="mt-3 self-start rounded-full bg-accent-o/10 px-2 py-0.5 text-[11px] font-bold text-accent-o md:text-xs">
                New
              </span>
              <h2 className="mt-1.5 text-xl font-bold text-accent-b md:text-2xl">Academy</h2>
              <p className="mt-1 text-[13px] leading-snug text-ink-dim md:text-[15px] md:leading-relaxed">
                Quick quizzes with instant correction.
              </p>
              <ul className="mt-4 hidden flex-col gap-2 md:flex">
                <Check>{ACADEMY_CONFIG.free.quizzes} free quizzes with a new account</Check>
                <Check>New questions every time, 10 by 10</Check>
                <Check>See the right answer and why, straight away</Check>
                <Check>Earn points and keep your daily streak</Check>
              </ul>
              <div className="mt-auto pt-4">
                <ButtonLink href="/start?next=/academy" tint="blue" className="w-full px-2 py-3 text-[15px] md:py-3.5 md:text-base">
                  Practise
                </ButtonLink>
              </div>
            </div>

            <div className="tap-card flex flex-col rounded-3xl border-2 border-accent-a/25 bg-white p-4 shadow-[0_16px_36px_-22px_rgba(232,137,28,0.6)] md:p-6">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-a/10 text-2xl md:h-12 md:w-12" aria-hidden="true">
                📄
              </span>
              <span className="mt-3 self-start rounded-full bg-accent-a/10 px-2 py-0.5 text-[11px] font-bold text-accent-a-soft md:text-xs">
                {stats.total ? `${stats.total} papers` : "GCE papers"}
              </span>
              <h2 className="mt-1.5 text-xl font-bold text-accent-a-soft md:text-2xl">Past papers</h2>
              <p className="mt-1 text-[13px] leading-snug text-ink-dim md:text-[15px] md:leading-relaxed">
                Real GCE papers and marking schemes.
              </p>
              <ul className="mt-4 hidden flex-col gap-2 md:flex">
                <Check>See the first page of a paper before you pay</Check>
                <Check>Pay with MTN MoMo or Orange Money</Check>
                <Check>Yours to keep in &ldquo;My Purchases&rdquo;</Check>
              </ul>
              <div className="mt-auto pt-4">
                <ButtonLink href="/start?next=/level" tint="orange" className="w-full px-2 py-3 text-[15px] md:py-3.5 md:text-base">
                  See papers
                </ButtonLink>
              </div>
            </div>
          </div>

          {/* On phones the details sit under the two choices */}
          <ul className="-mt-4 mb-10 flex flex-col gap-2 rounded-2xl bg-bg-mid p-4 md:hidden">
            <Check>New account: {ACADEMY_CONFIG.free.quizzes} free quizzes in the subjects you choose</Check>
            <Check>
              Academy from {ACADEMY_CONFIG.plans.month1.priceFcfa.O_LEVEL.toLocaleString("en-US")} FCFA a month (O Level) or{" "}
              {ACADEMY_CONFIG.plans.month1.priceFcfa.A_LEVEL.toLocaleString("en-US")} FCFA (A Level)
            </Check>
            <Check>See the first page of a paper before you pay</Check>
            <Check>Pay with MTN MoMo or Orange Money</Check>
          </ul>
        </div>
      </section>

      <main className="flex-1 px-5 pb-16 pt-10">
        <div className="mx-auto w-full max-w-5xl">
          {/* Try before signing up */}
          <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-2">
            <div>
              <h2 className="text-xl font-bold text-ink">Try one question now</h2>
              <p className="mt-1 text-sm leading-relaxed text-ink-dim">
                No account needed. Tap an answer, then check it — this is exactly how practice works
                in the Academy.
              </p>
            </div>
            <TryQuestion />
          </div>

          {/* Real papers */}
          <div className="mt-14 grid grid-cols-1 items-center gap-6 md:grid-cols-2">
            <div>
              <h2 className="text-xl font-bold text-ink">Real past papers</h2>
              <p className="mt-1 text-sm leading-relaxed text-ink-dim">
                GCE question papers with their marking schemes, so you know what examiners
                expect. Here are a few cover pages.
              </p>
            </div>
            <HeroPaperStack />
          </div>

          <h2 className="mt-14 text-xl font-bold text-ink">How it works</h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {STEPS.map((s, i) => (
              <GlassPanel key={s.title} className="flex gap-4 p-5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-a text-base font-bold text-white">
                  {i + 1}
                </span>
                <div>
                  <p className="font-semibold text-ink">{s.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-ink-dim">{s.text}</p>
                </div>
              </GlassPanel>
            ))}
          </div>

          <div className="mt-8 flex flex-col items-center gap-3">
            <ButtonLink href="/signup" tint="green" className="w-full max-w-sm py-3.5 text-lg">
              ✨ Create my free account
            </ButtonLink>
            <ButtonLink href="/login" tint="blue" className="w-full max-w-sm py-3.5 text-lg">
              👋 I have an account: log in
            </ButtonLink>
          </div>
        </div>
      </main>
    </>
  );
}
