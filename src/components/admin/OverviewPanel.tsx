"use client";

import { useEffect, useState } from "react";
import type { Overview } from "@/lib/admin";
import { OverviewView } from "./OverviewView";

export function OverviewPanel() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState(false);

  // Now, then every minute while the page is open.
  useEffect(() => {
    let stopped = false;
    const load = () =>
      fetch("/api/admin/overview")
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((d) => !stopped && (setData(d), setError(false)))
        .catch(() => !stopped && setError(true));
    load();
    const timer = setInterval(load, 60_000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, []);

  return (
    <>
      {error && <p role="alert" className="mb-4 rounded-lg bg-danger/20 px-4 py-3 text-sm">Could not refresh. Check your internet, or sign in again.</p>}
      {data ? <OverviewView data={data} /> : !error && <p className="text-sm text-white/60">Loading…</p>}
    </>
  );
}
