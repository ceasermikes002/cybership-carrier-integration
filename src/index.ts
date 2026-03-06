/**
 * Cybership Carrier Integration Service — public API surface.
 *
 * Consumers of this module should import from here.
 */

// Domain types
export type { Address, Package, Dimensions, RateRequest, RateQuote } from './domain/index.js';
export { AddressSchema, PackageSchema, DimensionsSchema, RateRequestSchema, WeightUnit, DimensionUnit } from './domain/index.js';

// Carrier interface
export type { CarrierAdapter } from './carriers/carrier.interface.js';

// UPS carrier
export { createUpsCarrier, UpsRateService } from './carriers/ups/index.js';

// Rate shopping service
export { RateShoppingService, type RateShoppingResult } from './services/rate-shopping.service.js';

// Errors
export { CarrierError, type CarrierErrorCode, type CarrierErrorContext } from './errors/carrier-error.js';

// Config
export { buildConfig, type AppConfig } from './config/env.js';

// HTTP transport (for DI in tests / custom implementations)
export { FetchHttpTransport, type HttpTransport, type HttpResponse, type HttpRequestOptions } from './carriers/http-client.js';

