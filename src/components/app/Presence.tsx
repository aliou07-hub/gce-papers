"use client";

import { useEffect } from "react";

const EVERY_MS = 4 * 60 * 1000; // the admin area counts "online" as seen in the last 5 minutes
let lastSent = 0; // shared by every page, so changing page does not send it again

function send() {
  if (document.visibilityState !== "visible" || Date.now() - lastSent < EVERY_MS - 5000) return;
  lastSent = Date.now();
  fetch("/api/presence", { method: "POST", keepalive: true }).catch(() => {});
}

/** Tells the site the student is here. A few bytes, and nothing breaks without network. */
export function Presence() {
  useEffect(() => {
    // Let the page itself load first on a slow connection.
    const first = setTimeout(send, 3000);
    const timer = setInterval(send, EVERY_MS);
    document.addEventListener("visibilitychange", send);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", send);
    };
  }, []);
  return null;
}
