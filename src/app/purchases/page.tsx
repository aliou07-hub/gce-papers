import { redirect } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/app/AppHeader";
import { OwnedPaperCard } from "@/components/app/OwnedPaperCard";
import { AutoRefresh } from "@/components/app/AutoRefresh";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { Button } from "@/components/ui/Button";
import { getStudentSession } from "@/lib/auth/session";
import { supabaseAdmin } from "@/lib/supabase/server";
import { reconcileUserPurchases } from "@/lib/payment/reconcile";
import { LEVEL_LABEL, LEVELS } from "@/lib/level";
import { getOwnedPapers } from "@/lib/ownedPapers";

export const metadata = { title: "My Purchases — GCE Papers" };

function minutesAgoIso(minutes: number) {
  return new Date(Date.now() - minutes * 60 * 1000).toISOString();
}

export default async function PurchasesPage() {
  const session = await getStudentSession();
  if (!session) redirect("/signed-out");

  // Safety net: any recent payment still waiting is checked with Fapshi right
  // now, so a paid purchase always shows up here even if the webhook is late.
  await reconcileUserPurchases(session.sub);

  const list = await getOwnedPapers(session.sub);

  // A payment made in the last 15 minutes that Fapshi hasn't confirmed yet:
  // tell the student it's on its way instead of showing nothing.
  const since = minutesAgoIso(15);
  const { count: pendingCount } = await supabaseAdmin()
    .from("purchases")
    .select("id", { count: "exact", head: true })
    .eq("user_id", session.sub)
    .eq("payment_status", "pending")
    .gte("created_at", since);
  const waiting = (pendingCount ?? 0) > 0;

  return (
    <>
      <AppHeader />
      <main className="flex-1 px-5 pb-16 pt-6">
        <div className="mx-auto w-full max-w-sm">
          <h1 className="text-2xl font-bold text-ink">My papers</h1>
          <p className="mt-1 text-sm text-ink-dim">
            Everything you have bought. Open it any time.
          </p>

          {waiting && (
            <GlassPanel className="mt-6 border-accent-a/40 bg-accent-a/5 p-5">
              <AutoRefresh />
              <p className="font-semibold text-ink">Checking your last payment…</p>
              <p className="mt-1 text-sm text-ink-dim">
                If you have approved it on your phone, your paper will appear here in a few seconds.
                If you did not finish paying, you can simply start again.
              </p>
            </GlassPanel>
          )}

          {list.length === 0 && !waiting && (
            <GlassPanel className="mt-6 p-6 text-center">
              <p className="text-ink-dim">You haven&apos;t bought anything yet.</p>
              <Link href="/level" className="mt-4 inline-block">
                <Button>Browse past papers</Button>
              </Link>
            </GlassPanel>
          )}

          {LEVELS.map((level) => {
            const papers = list.filter((p) => p.level === level);
            if (papers.length === 0) return null;
            return (
              <section key={level} className="mt-6">
                <h2 className="text-lg font-bold text-ink">{LEVEL_LABEL[level]}</h2>
                <div className="mt-3 flex flex-col gap-3">
                  {papers.map((p) => (
                    <OwnedPaperCard key={p.id} paper={p} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </main>
    </>
  );
}
