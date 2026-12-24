import Link from "next/link";
import type { ComponentProps, CSSProperties } from "react";
import { cn } from "@/lib/cn";

/** A link that looks like a Button. Works before the scripts have arrived (slow network). */
export function ButtonLink({ tint, className, ...props }: ComponentProps<typeof Link> & { tint: "orange" | "blue" | "green" }) {
  const color = { orange: "var(--color-accent-a)", blue: "var(--color-accent-b)", green: "var(--color-accent-o-deep)" }[tint];
  return <Link className={cn("btn-glass btn-base", className)} style={{ "--btn-tint": color } as CSSProperties} {...props} />;
}
