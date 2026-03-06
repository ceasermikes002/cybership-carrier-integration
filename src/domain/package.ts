import { z } from 'zod/v4';

/**
 * Weight unit of measure.
 * LBS = pounds, KGS = kilograms.
 */
export const WeightUnit = z.enum(['LBS', 'KGS']);
export type WeightUnit = z.infer<typeof WeightUnit>;

/**
 * Dimension unit of measure.
 * IN = inches, CM = centimeters.
 */
export const DimensionUnit = z.enum(['IN', 'CM']);
export type DimensionUnit = z.infer<typeof DimensionUnit>;

/**
 * Package dimensions — length × width × height.
 */
export const DimensionsSchema = z.object({
  length: z.number().positive('Length must be positive'),
  width: z.number().positive('Width must be positive'),
  height: z.number().positive('Height must be positive'),
  unit: DimensionUnit,
});

export type Dimensions = z.infer<typeof DimensionsSchema>;

/**
 * Carrier-agnostic package model.
 *
 * Packaging type codes are carrier-specific, so we default to
 * "CUSTOM" (customer-supplied packaging) and let each carrier
 * adapter map it to the right code.
 */
export const PackageSchema = z.object({
  /** Weight value */
  weight: z.number().positive('Weight must be positive'),

  /** Weight unit */
  weightUnit: WeightUnit,

  /** Package dimensions (optional — some carriers allow weight-only) */
  dimensions: DimensionsSchema.optional(),

  /**
   * Packaging type hint.
   * "CUSTOM" = customer-supplied packaging (default for most rating requests).
   * Carrier adapters map this to their own codes (e.g. UPS "02" = Package).
   */
  packagingType: z.string().default('CUSTOM'),
});

export type Package = z.infer<typeof PackageSchema>;

