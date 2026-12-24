"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

export function AdminNav() {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
  }

  const tabs = [
    { href: "/admin", label: "Home" },
    { href: "/admin/students", label: "Students" },
    { href: "/admin/documents", label: "Documents" },
    { href: "/admin/stats", label: "Sales" },
    { href: "/admin/passwords", label: "Passwords" },
  ];

  return (
    <header className="border-b border-white/10 px-5 py-3">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-y-2">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <span className="text-sm font-semibold text-white">GCE Papers admin</span>
          <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Admin">
            {tabs.map((tab) => (
              <Link
                key={tab.href}
                href={tab.href}
                className={pathname === tab.href ? "text-white" : "text-white/50"}
              >
                {tab.label}
              </Link>
            ))}
          </nav>
        </div>
        <button onClick={logout} className="text-sm text-white/50">
          Sign out
        </button>
      </div>
    </header>
  );
}
