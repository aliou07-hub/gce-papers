import { AccountChoice } from "@/components/app/AccountChoice";
import { Mola } from "@/components/space/Mola";

export const metadata = { title: "Do you have an account? — GCE Papers", robots: { index: false } };

/** First stop of anyone who is not signed in: one simple question, two big buttons. */
export default function StartPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center text-center">
          <Mola size={92} />
          <h1 className="mt-2 text-[1.7rem] font-bold leading-tight text-ink">Do you have an account?</h1>
          <p className="mt-1 text-[15px] text-ink-dim">You need one to open this page. It is free.</p>
        </div>
        <AccountChoice />
      </div>
    </main>
  );
}
