"use client";

import { useSyncExternalStore } from "react";
import { safeNext } from "@/lib/safeNext";

const noSubscription = () => () => {};
const readSearch = () => window.location.search;

/** The address's query, read in the browser so the page itself is the same for everyone and opens at once. */
export function useQuery(): URLSearchParams {
  return new URLSearchParams(useSyncExternalStore(noSubscription, readSearch, () => ""));
}

/** `path`, keeping in mind the page the student wanted to open. */
export function withNext(path: string, query: URLSearchParams): string {
  const next = safeNext(query.get("next"));
  return next === "/space" ? path : `${path}?next=${encodeURIComponent(next)}`;
}
