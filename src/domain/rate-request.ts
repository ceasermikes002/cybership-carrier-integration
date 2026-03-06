import { z } from 'zod/v4';
import { AddressSchema } from './address.js';
import { PackageSchema } from './package.js';

/**
 * Carrier-agnostic rate request.
 *
 * The caller provides origin, destination, packages, and optionally
 * a specific service code. When no service is specified, the carrier
 * adapter should "shop" across all available services.
 *
 * This model is intentionally carrier-agnostic — the caller never
 * needs to know about UPS request option codes, FedEx rate types, etc.
 */
export const RateRequestSchema = z.object({
  /** Shipment origin / ship-from address */
  origin: AddressSchema,

  /** Shipment destination / ship-to address */
  destination: AddressSchema,

  /** One or more packages in the shipment */
  packages: z.array(PackageSchema).min(1, 'At least one package is required'),

  /**
   * Optional carrier-agnostic service code.
   * When omitted, the carrier adapter shops all available services.
   * When provided, it maps to the carrier's service code
   * (e.g. "GROUND", "EXPRESS", "2DA").
   */
  serviceCode: z.string().optional(),
});

export type RateRequest = z.infer<typeof RateRequestSchema>;

