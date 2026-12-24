import "server-only";
import { FapshiProvider } from "./fapshiProvider";
import { MockPaymentProvider } from "./mockProvider";
import type { PaymentProvider } from "./types";

export type { InitiatePaymentInput, InitiatePaymentResult, PaymentProvider, ProviderStatusResult } from "./types";

const LIVE_URL = "https://live.fapshi.com";

/**
 * Single point of truth for which payment provider is active. Fapshi is used
 * as soon as its keys are set; without them, dev falls back to the mock. In
 * production a missing key is an error, so nothing can ever be unlocked for free.
 */
export function getPaymentProvider(): PaymentProvider {
  const apiUser = process.env.FAPSHI_API_USER?.trim();
  const apiKey = process.env.FAPSHI_API_KEY?.trim();
  if (apiUser && apiKey) {
    // The public site only ever talks to the live server: test money from the
    // sandbox must never open anything there, even if a variable is wrong.
    const onPublicSite = process.env.VERCEL_ENV === "production";
    const baseUrl = onPublicSite ? LIVE_URL : (process.env.FAPSHI_BASE_URL || LIVE_URL).replace(/\/$/, "");
    return new FapshiProvider({ apiUser, apiKey, baseUrl });
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("Payment provider is not configured");
  }
  return new MockPaymentProvider();
}
