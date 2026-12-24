"use client";

import { useEffect, useState } from "react";

/** A number that climbs to its value. Shown at once if the phone asks for less motion. */
export function CountUp({ to, ms = 1100, delay = 0 }: { to: number; ms?: number; delay?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const begin = performance.now() + (still ? 0 : delay);
    const length = still ? 1 : ms;
    let frame = 0;
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - begin) / length));
      setShown(Math.round(to * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, ms, delay]);
  return <>{shown}</>;
}
