import type { NextConfig } from "next";
import withPWAInit from "@ducanh2912/next-pwa";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Nobody can show the site inside their own page to trick a student into paying.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
        ],
      },
    ];
  },
};

const withPWA = withPWAInit({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  // Off: these copied every visited page (incl. Academy questions and the
  // purchases list) into a "pages" cache on the device that nothing ever
  // served back. Academy content must never be stored offline.
  cacheOnFrontEndNav: false,
  aggressiveFrontEndNavCaching: false,
  cacheStartUrl: false,
  dynamicStartUrl: false,
  // Off: it reloaded the page each time a weak network came back, wiping
  // whatever the student was typing or answering.
  reloadOnOnline: false,
  // Download nothing in advance: this was 3.5 MB on the first visit, PDF
  // reader included. Files are kept on the device as they are used instead.
  publicExcludes: ["!**/*"],
  workboxOptions: {
    exclude: [() => true],
    runtimeCaching: [
      // Deliberately NOT caching /api/viewer/* here: that URL's response
      // depends on a live, per-user ownership check (owner gets the full
      // document, everyone else gets a short preview). A shared HTTP/SW
      // cache only keys on the URL, not on who's asking — caching it once
      // let any later visitor on the same device keep seeing a stale
      // response regardless of their own purchase state, a real paywall
      // bypass. Offline access to purchased papers needs a cache that's
      // explicitly scoped per signed-in user (e.g. IndexedDB keyed by
      // documentId+userId, populated only after the app itself confirms
      // X-Kaolo-Preview: false) — a future addition, not this blind cache.
      {
        urlPattern: /\/_next\/static\/.*/,
        handler: "CacheFirst",
        options: {
          cacheName: "kaolo-static",
          expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 },
        },
      },
    ],
  },
});

export default withPWA(nextConfig);
