export interface InitiatePaymentInput {
  amountFcfa: number;
  /** Our internal purchase id, sent to the provider so the payment can be matched back. */
  purchaseId: string;
  userId: string;
  /** Where the customer comes back after paying. */
  returnUrl: string;
  /** Shown to the customer on the payment page. */
  description: string;
}

export interface InitiatePaymentResult {
  /** Provider-side transaction id. */
  reference: string;
  /** True if the provider confirms immediately (mock mode only). */
  confirmed: boolean;
  /** Page of the provider where the customer pays; null when already confirmed. */
  checkoutUrl: string | null;
}

/**
 * RETRY: an attempt was refused, but the customer can still pay with the same
 * link. FAILED: nothing can be paid any more. Only COMPLETED is money received.
 */
export type ProviderPaymentStatus = "PENDING" | "RETRY" | "COMPLETED" | "FAILED";

export interface ProviderStatusResult {
  status: ProviderPaymentStatus;
  amount: number;
  externalId: string | null;
  /** True while the customer has not begun to pay: the link can be closed. */
  idle: boolean;
}

export interface PaymentProvider {
  initiate(input: InitiatePaymentInput): Promise<InitiatePaymentResult>;
  /** Asks the provider directly for a payment's current status (server-to-server, authenticated). */
  getStatus(reference: string): Promise<ProviderStatusResult | null>;
  /** Closes an unpaid payment link. True only if nobody can pay with it any more. */
  cancel(reference: string): Promise<boolean>;
}
