"use client";

import Link from "next/link";
import { Presence } from "./Presence";
import { usePathname } from "next/navigation";

/** Always one tap away, wherever the student is. */
const TABS = [
  { href: "/space", label: "Home", icon: "🏠", match: (p: string) => p.startsWith("/space") },
  { href: "/academy", label: "Practise", icon: "🎯", match: (p: string) => p.startsWith("/academy") },
  {
    href: "/level",
    label: "Papers",
    icon: "📄",
    match: (p: string) => p.startsWith("/level") || p.startsWith("/viewer") || p.startsWith("/checkout"),
  },
  { href: "/purchases", label: "My papers", icon: "🗂️", match: (p: string) => p.startsWith("/purchases") },
];

export function AppHeader() {
  const pathname = usePathname() ?? "";

  async function logout() {
    const res = await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    // Full page load: nothing of this account stays in the router's memory.
    if (res?.ok) window.location.replace("/");
  }

  return (
    <header className="sticky top-3 z-10 mx-auto w-[calc(100%-1.5rem)] max-w-2xl rounded-3xl border border-glass-border bg-white/95 px-3 pb-2 pt-2.5 shadow-[0_8px_24px_-12px_rgba(28,23,18,0.25)] backdrop-blur-xl">
      <Presence />
      <div className="flex items-center justify-between px-2">
        <Link href="/space" className="flex items-center gap-2 text-[15px] font-bold text-ink">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/branding/mark.webp" alt="" width={24} height={24} className="h-6 w-6" />
          GCE Papers
        </Link>
        <button onClick={logout} className="text-sm text-ink-dim">
          Log out
        </button>
      </div>
      <nav className="mt-2 grid grid-cols-4 gap-1 rounded-2xl bg-bg-mid p-1 text-xs" aria-label="Main">
        {TABS.map((t) => {
          const active = t.match(pathname);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 font-semibold transition-colors ${
                active ? "bg-white text-ink shadow-sm" : "text-ink-dim"
              }`}
            >
              <span aria-hidden="true" className="text-base leading-none">
                {t.icon}
              </span>
              <span className="truncate">{t.label}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
