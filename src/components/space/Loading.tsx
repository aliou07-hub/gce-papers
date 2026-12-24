import { Mola } from "./Mola";

/** Shown at once while a page is being prepared, so a tap never feels ignored. */
export function Loading() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-5 py-24" role="status">
      <Mola size={92} />
      <p className="mt-3 text-sm font-semibold text-ink-dim">One moment…</p>
    </main>
  );
}
