"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";

export function ShareInvite({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  const message = `I'm preparing for my GCE with quizzes and past papers on GCE Papers. Join me with my link: ${link}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard refused: the link is written on the page and can be selected.
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="select-all break-all rounded-2xl border-2 border-dashed border-accent-b/40 bg-accent-b/5 px-4 py-3 text-center text-sm font-bold text-ink">
        {link}
      </p>
      <a
        href={`https://wa.me/?text=${encodeURIComponent(message)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="tap-card nudge flex items-center justify-center rounded-2xl bg-[#128c4b] py-3.5 text-base font-bold text-white"
      >
        Send on WhatsApp
      </a>
      <Button type="button" variant="ghost" onClick={copy} className="w-full py-3.5 text-base">
        {copied ? "Link copied ✓" : "Copy my link"}
      </Button>
    </div>
  );
}
