import Link from "next/link";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { Button } from "@/components/ui/Button";
import type { OwnedPaper } from "@/lib/ownedPapers";

export function OwnedPaperCard({ paper }: { paper: OwnedPaper }) {
  return (
    <GlassPanel className="p-4">
      <p className="font-semibold text-ink">{paper.title}</p>
      <p className="mt-0.5 text-xs text-ink-faint">
        {new Date(paper.boughtAt).toLocaleDateString("en-GB")} · {paper.amountFcfa.toLocaleString("en-US")} FCFA
      </p>
      <div className="mt-3 flex gap-2">
        {paper.links.map((l) => (
          <Link key={l.href} href={l.href} className="flex-1">
            <Button variant="ghost" className="w-full text-[13px]">
              {l.label}
            </Button>
          </Link>
        ))}
      </div>
    </GlassPanel>
  );
}
