import type { CarrierAdapter } from '../carriers/carrier.interface.js';
import type { RateRequest, RateQuote } from '../domain/index.js';
import { RateRequestSchema } from '../domain/index.js';
import { CarrierError } from '../errors/carrier-error.js';

/**
 * Result of a multi-carrier rate shopping operation.
 */
export interface RateShoppingResult {
  /** All successfully retrieved quotes, sorted by totalPrice ascending */
  quotes: RateQuote[];

  /** Errors from carriers that failed (partial failure is OK) */
  errors: Array<{
    carrierId: string;
    error: CarrierError;
  }>;
}

/**
 * Rate Shopping Service — carrier-agnostic orchestration layer.
 *
 * Responsibilities:
 *   1. Validate the domain request once, up front
 *   2. Fan out to all registered carriers in parallel
 *   3. Collect results, tolerating partial failures
 *   4. Sort quotes by price (cheapest first)
 *   5. Return both quotes and errors so callers can decide
 *
 * Adding a new carrier:
 *   1. Implement CarrierAdapter
 *   2. Register it via addCarrier() or constructor injection
 *   3. Done — no changes to this service
 */
export class RateShoppingService {
  private readonly carriers: Map<string, CarrierAdapter> = new Map();

  constructor(carriers: CarrierAdapter[] = []) {
    for (const carrier of carriers) {
      this.addCarrier(carrier);
    }
  }

  /**
   * Register a carrier adapter.
   */
  addCarrier(carrier: CarrierAdapter): void {
    this.carriers.set(carrier.carrierId, carrier);
  }

  /**
   * Get the list of registered carrier IDs.
   */
  getRegisteredCarriers(): string[] {
    return Array.from(this.carriers.keys());
  }

  /**
   * Shop rates across all registered carriers.
   *
   * Returns quotes sorted by price, plus any carrier-level errors.
   * If ALL carriers fail, throws a CarrierError with aggregate info.
   */
  async getRates(request: RateRequest): Promise<RateShoppingResult> {
    // 1. Validate once, before fanning out
    const parseResult = RateRequestSchema.safeParse(request);
    if (!parseResult.success) {
      throw new CarrierError('VALIDATION_ERROR', 'Invalid rate request', {
        operation: 'rate-shopping',
        fieldErrors: parseResult.error.issues.map((issue) => ({
          field: issue.path.map(String).join('.'),
          message: issue.message,
        })),
      });
    }

    if (this.carriers.size === 0) {
      throw new CarrierError(
        'VALIDATION_ERROR',
        'No carriers registered for rate shopping',
        { operation: 'rate-shopping' },
      );
    }

    // 2. Fan out to all carriers in parallel
    const carrierEntries = Array.from(this.carriers.entries());
    const results = await Promise.allSettled(
      carrierEntries.map(([, carrier]) => carrier.getRates(request)),
    );

    // 3. Collect quotes and errors
    const quotes: RateQuote[] = [];
    const errors: RateShoppingResult['errors'] = [];

    results.forEach((result, index) => {
      const carrierId = carrierEntries[index]![0];
      if (result.status === 'fulfilled') {
        quotes.push(...result.value);
      } else {
        const error =
          result.reason instanceof CarrierError
            ? result.reason
            : new CarrierError(
                'CARRIER_API_ERROR',
                `Unexpected error from carrier ${carrierId}`,
                { carrier: carrierId, operation: 'rate' },
                result.reason instanceof Error ? result.reason : undefined,
              );
        errors.push({ carrierId, error });
      }
    });

    // 4. If ALL carriers failed, throw aggregate error
    if (quotes.length === 0 && errors.length > 0) {
      throw new CarrierError(
        'CARRIER_API_ERROR',
        `All ${errors.length} carrier(s) failed to return rates`,
        {
          operation: 'rate-shopping',
          upstreamErrors: errors.map((e) => ({
            code: e.error.code,
            message: `${e.carrierId}: ${e.error.message}`,
          })),
        },
      );
    }

    // 5. Sort by price ascending
    quotes.sort((a, b) => a.totalPrice - b.totalPrice);

    return { quotes, errors };
  }
}

