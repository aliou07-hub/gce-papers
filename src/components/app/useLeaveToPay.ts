"use client";

import { useEffect, useState } from "react";

/**
 * "Leaving for the payment page" state of a Pay button. If the student comes
 * back with the phone's Back button, the browser restores this page exactly
 * as it was left: the button must work again.
 */
export function useLeaveToPay() {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setLeaving(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
  return { leaving, leave: () => setLeaving(true), stay: () => setLeaving(false) };
}
