import type { HttpTransport } from '../http-client.js';
import type { AppConfig } from '../../config/env.js';
import { UpsAuthManager } from './ups-auth.js';
import { UpsClient } from './ups-client.js';
import { UpsMapper } from './ups-mapper.js';
import { UpsRateService } from './ups-rate-service.js';

/**
 * UPS carrier adapter factory.
 *
 * Wires together all UPS-specific components from config.
 * The caller receives a fully-configured UpsRateService
 * that implements CarrierAdapter.
 *
 * Usage:
 *   const ups = createUpsCarrier(config, httpTransport);
 *   const quotes = await ups.getRates(request);
 */
export function createUpsCarrier(
  config: AppConfig,
  http: HttpTransport,
): UpsRateService {
  const auth = new UpsAuthManager(
    http,
    config.ups.baseUrl,
    config.ups.clientId,
    config.ups.clientSecret,
  );

  const client = new UpsClient(
    http,
    auth,
    config.ups.baseUrl,
    config.http.timeoutMs,
  );

  const mapper = new UpsMapper(config.ups.accountNumber);

  return new UpsRateService(client, mapper, config.ups.apiVersion);
}

// Re-export the key types for external use
export { UpsRateService } from './ups-rate-service.js';
export { UpsAuthManager } from './ups-auth.js';
export { UpsClient } from './ups-client.js';
export { UpsMapper } from './ups-mapper.js';
export { UPS_SERVICE_NAMES, UPS_REQUEST_OPTION } from './ups-constants.js';

