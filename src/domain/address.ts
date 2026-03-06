import { z } from 'zod/v4';

/**
 * Carrier-agnostic address model.
 *
 * We validate the minimum fields that every carrier needs for rating.
 * Individual carrier adapters may enrich or transform this into
 * carrier-specific shapes (e.g. UPS requires AddressLine vs street).
 */
export const AddressSchema = z.object({
  /** Full name of contact (optional for rating, required for labels) */
  name: z.string().optional(),

  /** Company or attention name */
  company: z.string().optional(),

  /** Primary street address */
  addressLine1: z.string().min(1, 'Street address is required'),

  /** Secondary address line (suite, apt, etc.) */
  addressLine2: z.string().optional(),

  /** City name */
  city: z.string().min(1, 'City is required'),

  /** State or province code (e.g. "NY", "ON") */
  stateCode: z.string().min(1, 'State/province code is required'),

  /** Postal / ZIP code */
  postalCode: z.string().min(1, 'Postal code is required'),

  /** ISO 3166-1 alpha-2 country code (e.g. "US", "CA") */
  countryCode: z
    .string()
    .length(2, 'Country code must be a 2-letter ISO code')
    .transform((v) => v.toUpperCase()),
});

export type Address = z.infer<typeof AddressSchema>;

