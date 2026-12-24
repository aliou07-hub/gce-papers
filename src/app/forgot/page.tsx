import { Mola } from "@/components/space/Mola";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { whatsappLink } from "@/lib/contact";

export const metadata = { title: "I forgot my password — GCE Papers", robots: { index: false } };

const STEPS = [
  "Tap the green button. WhatsApp opens.",
  "Write your phone number at the end of the message, then send it.",
  "We send you a new password. Come back here and log in.",
];

export default function ForgotPage() {
  return (
    <main className="flex flex-1 justify-center px-4 py-6">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center text-center">
          <Mola size={84} />
          <h1 className="mt-2 text-2xl font-bold text-ink">Forgot your password?</h1>
          <p className="mt-1 text-[15px] text-ink-dim">No problem. Your papers and your points are safe.</p>
        </div>

        <GlassPanel className="mt-5">
          <ol className="flex flex-col gap-4">
            {STEPS.map((text, i) => (
              <li key={text} className="flex gap-3 text-[15px] leading-snug text-ink">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-a font-bold text-white">{i + 1}</span>
                <span className="pt-1">{text}</span>
              </li>
            ))}
          </ol>
          <ButtonLink
            href={whatsappLink("Hello GCE Papers, I forgot my password. The phone number of my account is: ")}
            target="_blank"
            rel="noopener noreferrer"
            tint="green"
            className="mt-5 w-full py-4 text-lg"
          >
            💬 Write on WhatsApp
          </ButtonLink>
          <p className="mt-3 text-center text-[13px] text-ink-dim">
            Use the WhatsApp of the number you signed up with. It is how we know it is you.
          </p>
        </GlassPanel>

        <ButtonLink href="/login" tint="blue" className="mt-4 w-full py-3.5 text-base">
          👋 Back to log in
        </ButtonLink>
      </div>
    </main>
  );
}
