import "server-only";
import { randomUUID } from "crypto";
import type { InitiatePaymentResult, PaymentProvider, ProviderStatusResult } from "./types";

/**
 * Local-development stand-in for Fapshi: "confirms" immediately, no real money
 * moves. Never used in production (see ./index.ts).
 */
export class MockPaymentProvider implements PaymentProvider {
  async initiate(): Promise<InitiatePaymentResult> {
    await new Promise((resolve) => setTimeout(resolve, 600));
    return { reference: `MOCK-${randomUUID()}`, confirmed: true, checkoutUrl: null };
  }

  async getStatus(): Promise<ProviderStatusResult | null> {
    return null;
  }

  async cancel(): Promise<boolean> {
    return true;
  }
}
