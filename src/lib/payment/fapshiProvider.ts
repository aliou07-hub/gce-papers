import "server-only";
import type {
  InitiatePaymentInput,
  InitiatePaymentResult,
  PaymentProvider,
  ProviderPaymentStatus,
  ProviderStatusResult,
} from "./types";

interface FapshiConfig {
  apiUser: string;
  apiKey: string;
  baseUrl: string;
}

const STATUS: Record<string, ProviderPaymentStatus> = {
  CREATED: "PENDING",
  PENDING: "PENDING",
  // Not final for a payment link: the customer may try again on the same page.
  FAILED: "RETRY",
  SUCCESSFUL: "COMPLETED",
  EXPIRED: "FAILED",
};

/**
 * Fapshi "Initiate Pay": the customer pays on Fapshi's own page (MTN or
 * Orange), then comes back to the site. https://docs.fapshi.com
 */
export class FapshiProvider implements PaymentProvider {
  constructor(private readonly config: FapshiConfig) {}

  private call(path: string, body?: unknown) {
    return fetch(`${this.config.baseUrl}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        apiuser: this.config.apiUser,
        apikey: this.config.apiKey,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(body === undefined ? 10_000 : 20_000),
    });
  }

  async initiate(input: InitiatePaymentInput): Promise<InitiatePaymentResult> {
    const res = await this.call("/initiate-pay", {
      amount: input.amountFcfa,
      externalId: input.purchaseId,
      userId: input.userId,
      redirectUrl: input.returnUrl,
      message: input.description.slice(0, 120),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      // Visible in the Vercel logs so a refused payment can be diagnosed.
      console.error(`[fapshi] link refused (HTTP ${res.status}): ${detail.slice(0, 500)}`);
      throw new Error(`Fapshi answered ${res.status}`);
    }
    const data = (await res.json()) as { link?: string; transId?: string };
    if (!data.transId || !data.link) throw new Error("Fapshi returned no payment link");
    return { reference: data.transId, confirmed: false, checkoutUrl: data.link };
  }

  async getStatus(reference: string): Promise<ProviderStatusResult | null> {
    const res = await this.call(`/payment-status/${encodeURIComponent(reference)}`);
    // Includes 429 (6 questions a minute at most): "unknown", never "failed".
    if (!res.ok) return null;
    const data = (await res.json()) as { status?: string; amount?: number | string; externalId?: string };
    const raw = String(data.status ?? "").toUpperCase();
    return {
      status: STATUS[raw] ?? "PENDING",
      amount: Number(data.amount ?? 0),
      externalId: data.externalId ?? null,
      idle: raw === "CREATED" || raw === "FAILED",
    };
  }

  async cancel(reference: string): Promise<boolean> {
    const res = await this.call("/expire-pay", { transId: reference });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => ({}))) as { status?: string };
    return data.status === "EXPIRED";
  }
}
