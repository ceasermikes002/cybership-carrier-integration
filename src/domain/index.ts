/**
 * Domain barrel export.
 *
 * All carrier-agnostic types and validation schemas are re-exported
 * from here so the rest of the app imports from `@domain` or
 * `../domain/index.js`.
 */
export { AddressSchema, type Address } from './address.js';
export {
  PackageSchema,
  DimensionsSchema,
  WeightUnit,
  DimensionUnit,
  type Package,
  type Dimensions,
} from './package.js';
export { RateRequestSchema, type RateRequest } from './rate-request.js';
export type { RateQuote } from './rate-quote.js';

