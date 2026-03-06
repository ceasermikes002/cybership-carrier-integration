import type { CarrierAdapter } from '../carrier.interface.js';
import type { RateRequest, RateQuote } from '../../domain/index.js';
import { RateRequestSchema } from '../../domain/index.js';
import { UpsClient } from './ups-client.js';
import { UpsMapper } from './ups-mapper.js';
import { UPS_REQUEST_OPTION } from './ups-constants.js';
import { CarrierError } from '../../errors/carrier-error.js';
import type { UpsRateResponse, UpsRatedShipment } from './ups-types.js';

/**
 * UPS carrier adapter — implements the CarrierAdapter interface
 * for the UPS Rating API.
 *
 * Orchestration flow:
 *   1. Validate the domain request (fail fast before any I/O)
 *   2. Map domain request → UPS request body
 *   3. Determine request option (Rate vs Shop)
 *   4. Send request via UpsClient (handles auth + error classification)
 *   5. Parse and validate UPS response
 *   6. Map UPS response → domain RateQuote[]
 */
export class UpsRateService implements CarrierAdapter {
  public readonly carrierId = 'UPS';
  public readonly carrierName = 'United Parcel Service';

  constructor(
    private readonly client: UpsClient,
    private readonly mapper: UpsMapper,
    private readonly apiVersion: string,
  ) {}

  async getRates(request: RateRequest): Promise<RateQuote[]> {
    // 1. Validate domain request
    const parseResult = RateRequestSchema.safeParse(request);
    if (!parseResult.success) {
      throw new CarrierError('VALIDATION_ERROR', 'Invalid rate request', {
        carrier: 'UPS',
        operation: 'rate',
        fieldErrors: parseResult.error.issues.map((issue) => ({
          field: issue.path.map(String).join('.'),
          message: issue.message,
        })),
      });
    }

    const validRequest = parseResult.data;

    // 2. Map to UPS request body
    const upsBody = this.mapper.toUpsRateRequest(validRequest);

    // 3. Determine request option
    const requestOption = validRequest.serviceCode
      ? UPS_REQUEST_OPTION.RATE
      : UPS_REQUEST_OPTION.SHOP;

    // 4. Call UPS Rating API
    const path = `/api/rating/${this.apiVersion}/${requestOption}`;
    let upsResponse: UpsRateResponse;

    try {
      upsResponse = await this.client.request<UpsRateResponse>('POST', path, upsBody);
    } catch (error) {
      // Re-throw CarrierErrors as-is; wrap anything unexpected
      if (error instanceof CarrierError) {
        // Enrich with operation context if missing
        if (!error.context.operation) {
          error.context.operation = 'rate';
        }
        throw error;
      }
      throw new CarrierError(
        'NETWORK_ERROR',
        'Unexpected error calling UPS Rating API',
        { carrier: 'UPS', operation: 'rate' },
        error instanceof Error ? error : undefined,
      );
    }

    // 5. Validate response structure
    if (
      !upsResponse?.RateResponse?.RatedShipment
    ) {
      throw new CarrierError(
        'MALFORMED_RESPONSE_ERROR',
        'UPS response missing RatedShipment data',
        { carrier: 'UPS', operation: 'rate' },
      );
    }

    // 6. Normalize RatedShipment (can be object or array)
    const ratedShipments: UpsRatedShipment[] = Array.isArray(
      upsResponse.RateResponse.RatedShipment,
    )
      ? upsResponse.RateResponse.RatedShipment
      : [upsResponse.RateResponse.RatedShipment];

    // 7. Map to domain quotes
    return ratedShipments.map((shipment) =>
      this.mapper.fromUpsRatedShipment(shipment),
    );
  }
}

