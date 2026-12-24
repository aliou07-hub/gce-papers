import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/** A big, clearly drawn box: easy to see and to tap on a small phone. */
export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn("field", className)} {...props} />;
}
