"use client";

import Link from "next/link";
import { useQuery, withNext } from "./useNext";

const CHOICES = [
  { href: "/signup", icon: "✨", answer: "No, I am new", action: "Create my free account", color: "bg-accent-o-deep" },
  { href: "/login", icon: "👋", answer: "Yes, I have one", action: "Log in", color: "bg-accent-b" },
];

export function AccountChoice() {
  const query = useQuery();
  return (
    <div className="mt-6 flex flex-col gap-4">
      {CHOICES.map((c) => (
        <Link
          key={c.href}
          href={withNext(c.href, query)}
          className={`tap-card flex items-center gap-4 rounded-3xl p-5 text-white shadow-lg ${c.color}`}
        >
          <span aria-hidden="true" className="text-4xl">
            {c.icon}
          </span>
          <span className="flex-1">
            <span className="block text-[15px] font-medium">{c.answer}</span>
            <span className="block text-xl font-bold leading-tight">{c.action}</span>
          </span>
          <span aria-hidden="true" className="text-3xl font-bold">
            ›
          </span>
        </Link>
      ))}
    </div>
  );
}
