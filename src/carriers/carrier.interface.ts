import type { RateRequest, RateQuote } from '../domain/index.js';

/**
 * Carrier adapter interface.
 *
 * Every carrier (UPS, FedEx, USPS, …) implements this contract.
 * The rate-shopping service depends only on this interface,
 * so adding a new carrier never touches existing carrier code.
 *
 * Future operations (tracking, labels, address validation)
 * would extend this interface or be added as separate interfaces
 */
export interface CarrierAdapter {
  /** Unique carrier identifier (e.g. "UPS", "FEDEX") */
  readonly carrierId: string;

  /** Human-readable carrier name */
  readonly carrierName: string;

  /**
   * Get rate quotes for a shipment.
   *
   * When the request includes a serviceCode, return quotes for
   * that service only. Otherwise, shop across all available services.
   *
   * @throws {CarrierError} on any failure (validation, network, auth, etc.)
   */
  getRates(request: RateRequest): Promise<RateQuote[]>;
}

