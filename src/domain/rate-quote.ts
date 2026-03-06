/**
 * Carrier-agnostic rate quote — the normalized output the caller receives.
 *
 * Every carrier adapter must produce this shape regardless of the
 * carrier's raw response format.
 */
export interface RateQuote {
  /** Carrier identifier (e.g. "UPS", "FEDEX") */
  carrier: string;

  /** Human-readable service name (e.g. "UPS Ground", "UPS Next Day Air") */
  serviceName: string;

  /** Carrier-specific service code (e.g. "03" for UPS Ground) */
  serviceCode: string;

  /** ISO 4217 currency code (e.g. "USD") */
  currency: string;

  /** Total shipping cost */
  totalPrice: number;

  /** Base transportation charges (before surcharges) */
  basePrice: number;

  /** Estimated delivery date (ISO 8601), if the carrier provides one */
  estimatedDeliveryDate?: string;

  /** Estimated transit business days, if available */
  transitDays?: number;

  /** Whether this is a negotiated/discounted rate */
  isNegotiatedRate: boolean;

  /** Any carrier-specific warnings or notes */
  warnings?: string[];
}

