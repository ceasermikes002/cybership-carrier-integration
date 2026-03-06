import { describe, it, expect } from 'vitest';
import { UpsRateService } from '../../src/carriers/ups/ups-rate-service.js';
import { UpsClient } from '../../src/carriers/ups/ups-client.js';
import { UpsMapper } from '../../src/carriers/ups/ups-mapper.js';
import { UpsAuthManager } from '../../src/carriers/ups/ups-auth.js';
import { CarrierError } from '../../src/errors/carrier-error.js';
import { RateShoppingService } from '../../src/services/rate-shopping.service.js';
import type { RateRequest } from '../../src/domain/index.js';
import type { HttpTransport, HttpResponse } from '../../src/carriers/http-client.js';

// Test fixtures
const SAMPLE_REQUEST: RateRequest = {
  origin: {
    name: 'Shipper',
    addressLine1: '123 Main St',
    city: 'Atlanta',
    stateCode: 'GA',
    postalCode: '30301',
    countryCode: 'US',
  },
  destination: {
    name: 'Recipient',
    addressLine1: '456 Oak Ave',
    city: 'New York',
    stateCode: 'NY',
    postalCode: '10001',
    countryCode: 'US',
  },
  packages: [
    {
      weight: 10.0,
      weightUnit: 'LBS' as const,
      packagingType: 'CUSTOM',
      dimensions: { length: 15, width: 10, height: 8, unit: 'IN' as const },
    },
  ],
};

/** Realistic UPS RateResponse with multiple services (Shop) */
const UPS_SHOP_RESPONSE = {
  RateResponse: {
    Response: {
      ResponseStatus: { Code: '1', Description: 'Success' },
      Alert: [{ Code: '110971', Description: 'Your invoice may vary from the displayed reference rates' }],
    },
    RatedShipment: [
      {
        Service: { Code: '03', Description: '' },
        RatedShipmentAlert: [{ Code: '110971', Description: 'Rates are estimates' }],
        BillingWeight: { UnitOfMeasurement: { Code: 'LBS' }, Weight: '10.0' },
        TransportationCharges: { CurrencyCode: 'USD', MonetaryValue: '12.50' },
        ServiceOptionsCharges: { CurrencyCode: 'USD', MonetaryValue: '0.00' },
        TotalCharges: { CurrencyCode: 'USD', MonetaryValue: '12.50' },
        GuaranteedDelivery: { BusinessDaysInTransit: '5' },
      },
      {
        Service: { Code: '02', Description: '' },
        BillingWeight: { UnitOfMeasurement: { Code: 'LBS' }, Weight: '10.0' },
        TransportationCharges: { CurrencyCode: 'USD', MonetaryValue: '25.30' },
        ServiceOptionsCharges: { CurrencyCode: 'USD', MonetaryValue: '0.00' },
        TotalCharges: { CurrencyCode: 'USD', MonetaryValue: '25.30' },
        NegotiatedRateCharges: {
          TotalCharge: { CurrencyCode: 'USD', MonetaryValue: '22.10' },
        },
        GuaranteedDelivery: { BusinessDaysInTransit: '2' },
      },
      {
        Service: { Code: '01', Description: '' },
        BillingWeight: { UnitOfMeasurement: { Code: 'LBS' }, Weight: '10.0' },
        TransportationCharges: { CurrencyCode: 'USD', MonetaryValue: '45.00' },
        ServiceOptionsCharges: { CurrencyCode: 'USD', MonetaryValue: '0.00' },
        TotalCharges: { CurrencyCode: 'USD', MonetaryValue: '45.00' },
        GuaranteedDelivery: { BusinessDaysInTransit: '1' },
      },
    ],
  },
};

/** Single-service Rate response */
const UPS_RATE_RESPONSE = {
  RateResponse: {
    Response: { ResponseStatus: { Code: '1', Description: 'Success' } },
    RatedShipment: {
      Service: { Code: '03', Description: '' },
      BillingWeight: { UnitOfMeasurement: { Code: 'LBS' }, Weight: '10.0' },
      TransportationCharges: { CurrencyCode: 'USD', MonetaryValue: '12.50' },
      ServiceOptionsCharges: { CurrencyCode: 'USD', MonetaryValue: '0.00' },
      TotalCharges: { CurrencyCode: 'USD', MonetaryValue: '12.50' },
    },
  },
};

// Stub transport
function createRateStubTransport(
  apiResponse: unknown,
  apiStatus = 200,
): HttpTransport {
  let callIndex = 0;
  return {
    async request(options) {
      // First call is auth token
      if (options.url.includes('/oauth/token')) {
        return {
          status: 200,
          data: { access_token: 'test_token', expires_in: 3600 },
          headers: {},
        };
      }
      // Subsequent calls are API
      return {
        status: apiStatus,
        data: apiResponse,
        headers: {},
      } as HttpResponse<any>;
    },
  };
}

function buildService(transport: HttpTransport): UpsRateService {
  const auth = new UpsAuthManager(transport, 'https://test.ups.com', 'id', 'secret');
  const client = new UpsClient(transport, auth, 'https://test.ups.com', 5000);
  const mapper = new UpsMapper('ACCT123');
  return new UpsRateService(client, mapper, 'v2409');
}

// Tests

describe('UPS Rate Service — Integration', () => {
  describe('Successful rate shopping (Shop)', () => {
    it('returns multiple normalized quotes sorted by price', async () => {
      const transport = createRateStubTransport(UPS_SHOP_RESPONSE);
      const service = buildService(transport);
      const quotes = await service.getRates(SAMPLE_REQUEST);

      expect(quotes).toHaveLength(3);

      // Verify UPS Ground (cheapest)
      expect(quotes[0]!.serviceName).toBe('UPS Ground');
      expect(quotes[0]!.serviceCode).toBe('03');
      expect(quotes[0]!.totalPrice).toBe(12.5);
      expect(quotes[0]!.currency).toBe('USD');
      expect(quotes[0]!.carrier).toBe('UPS');
      expect(quotes[0]!.transitDays).toBe(5);
      expect(quotes[0]!.isNegotiatedRate).toBe(false);

      // Verify 2nd Day Air uses negotiated rate
      expect(quotes[1]!.serviceName).toBe('UPS 2nd Day Air');
      expect(quotes[1]!.totalPrice).toBe(22.1); // negotiated
      expect(quotes[1]!.isNegotiatedRate).toBe(true);
      expect(quotes[1]!.transitDays).toBe(2);

      // Verify Next Day Air
      expect(quotes[2]!.serviceName).toBe('UPS Next Day Air');
      expect(quotes[2]!.totalPrice).toBe(45.0);
      expect(quotes[2]!.transitDays).toBe(1);
    });

    it('includes warnings from RatedShipmentAlert', async () => {
      const transport = createRateStubTransport(UPS_SHOP_RESPONSE);
      const service = buildService(transport);
      const quotes = await service.getRates(SAMPLE_REQUEST);

      // Ground quote has an alert
      expect(quotes[0]!.warnings).toBeDefined();
      expect(quotes[0]!.warnings).toHaveLength(1);
      expect(quotes[0]!.warnings![0]).toContain('110971');
    });
  });

  describe('Single service rate (Rate)', () => {
    it('returns a single quote when RatedShipment is an object', async () => {
      const request = { ...SAMPLE_REQUEST, serviceCode: '03' };
      const transport = createRateStubTransport(UPS_RATE_RESPONSE);
      const service = buildService(transport);
      const quotes = await service.getRates(request);

      expect(quotes).toHaveLength(1);
      expect(quotes[0]!.serviceName).toBe('UPS Ground');
      expect(quotes[0]!.totalPrice).toBe(12.5);
    });
  });

  describe('Request payload construction', () => {
    it('sends correctly structured UPS request body', async () => {
      const capturedBodies: unknown[] = [];
      const transport: HttpTransport = {
        async request(options) {
          if (options.url.includes('/oauth/token')) {
            return { status: 200, data: { access_token: 'tok', expires_in: 3600 }, headers: {} } as HttpResponse<any>;
          }
          capturedBodies.push(options.body);
          return { status: 200, data: UPS_RATE_RESPONSE, headers: {} } as HttpResponse<any>;
        },
      };
      const service = buildService(transport);
      await service.getRates(SAMPLE_REQUEST);

      const body = capturedBodies[0] as any;
      expect(body.RateRequest).toBeDefined();
      expect(body.RateRequest.Shipment.Shipper.ShipperNumber).toBe('ACCT123');
      expect(body.RateRequest.Shipment.ShipTo.Address.City).toBe('New York');
      expect(body.RateRequest.Shipment.ShipFrom.Address.PostalCode).toBe('30301');
      expect(body.RateRequest.Shipment.Package).toHaveLength(1);
      expect(body.RateRequest.Shipment.Package[0].PackageWeight.Weight).toBe('10.0');
    });

    it('uses Shop request option when no serviceCode provided', async () => {
      const capturedUrls: string[] = [];
      const transport: HttpTransport = {
        async request(options) {
          if (options.url.includes('/oauth/token')) {
            return { status: 200, data: { access_token: 'tok', expires_in: 3600 }, headers: {} } as HttpResponse<any>;
          }
          capturedUrls.push(options.url);
          return { status: 200, data: UPS_SHOP_RESPONSE, headers: {} } as HttpResponse<any>;
        },
      };
      const service = buildService(transport);
      await service.getRates(SAMPLE_REQUEST);

      expect(capturedUrls[0]).toContain('/Shop');
    });

    it('uses Rate request option when serviceCode is provided', async () => {
      const capturedUrls: string[] = [];
      const transport: HttpTransport = {
        async request(options) {
          if (options.url.includes('/oauth/token')) {
            return { status: 200, data: { access_token: 'tok', expires_in: 3600 }, headers: {} } as HttpResponse<any>;
          }
          capturedUrls.push(options.url);
          return { status: 200, data: UPS_RATE_RESPONSE, headers: {} } as HttpResponse<any>;
        },
      };
      const service = buildService(transport);
      await service.getRates({ ...SAMPLE_REQUEST, serviceCode: '03' });

      expect(capturedUrls[0]).toContain('/Rate');
    });
  });

  describe('Validation errors', () => {
    it('throws VALIDATION_ERROR for missing packages', async () => {
      const transport = createRateStubTransport(UPS_SHOP_RESPONSE);
      const service = buildService(transport);

      const badRequest = { ...SAMPLE_REQUEST, packages: [] };
      await expect(service.getRates(badRequest)).rejects.toThrow(CarrierError);

      try {
        await service.getRates(badRequest);
      } catch (e) {
        const err = e as CarrierError;
        expect(err.code).toBe('VALIDATION_ERROR');
        expect(err.context.carrier).toBe('UPS');
      }
    });

    it('throws VALIDATION_ERROR for invalid address', async () => {
      const transport = createRateStubTransport(UPS_SHOP_RESPONSE);
      const service = buildService(transport);

      const badRequest = {
        ...SAMPLE_REQUEST,
        origin: { ...SAMPLE_REQUEST.origin, city: '' },
      };
      await expect(service.getRates(badRequest)).rejects.toThrow(CarrierError);
    });
  });

  describe('API error handling', () => {
    it('throws CARRIER_API_ERROR on 400 response', async () => {
      const errorResponse = {
        response: {
          errors: [{ code: '111210', message: 'Invalid postal code' }],
        },
      };
      const transport = createRateStubTransport(errorResponse, 400);
      const service = buildService(transport);

      try {
        await service.getRates(SAMPLE_REQUEST);
        expect.fail('Should have thrown');
      } catch (e) {
        const err = e as CarrierError;
        expect(err.code).toBe('CARRIER_API_ERROR');
        expect(err.context.statusCode).toBe(400);
        expect(err.context.upstreamErrors).toHaveLength(1);
        expect(err.context.upstreamErrors![0]!.code).toBe('111210');
      }
    });
  });

  describe('Rate Shopping Service — multi-carrier orchestration', () => {
    it('returns sorted quotes from all carriers', async () => {
      const transport = createRateStubTransport(UPS_SHOP_RESPONSE);
      const upsService = buildService(transport);
      const rateService = new RateShoppingService([upsService]);

      const result = await rateService.getRates(SAMPLE_REQUEST);
      expect(result.quotes).toHaveLength(3);
      expect(result.errors).toHaveLength(0);

      // Verify price-ascending sort
      for (let i = 1; i < result.quotes.length; i++) {
        expect(result.quotes[i]!.totalPrice).toBeGreaterThanOrEqual(result.quotes[i - 1]!.totalPrice);
      }
    });

    it('reports partial failures without throwing', async () => {
      // UPS succeeds
      const upsTransport = createRateStubTransport(UPS_SHOP_RESPONSE);
      const ups = buildService(upsTransport);

      // "FedEx" always fails
      const failingCarrier = {
        carrierId: 'FEDEX',
        carrierName: 'FedEx',
        async getRates() {
          throw new CarrierError('NETWORK_ERROR', 'FedEx is down', { carrier: 'FEDEX' });
        },
      };

      const rateService = new RateShoppingService([ups, failingCarrier]);
      const result = await rateService.getRates(SAMPLE_REQUEST);

      expect(result.quotes.length).toBeGreaterThan(0);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]!.carrierId).toBe('FEDEX');
    });

    it('throws when ALL carriers fail', async () => {
      const failingCarrier = {
        carrierId: 'UPS',
        carrierName: 'UPS',
        async getRates() {
          throw new CarrierError('NETWORK_ERROR', 'Down', { carrier: 'UPS' });
        },
      };

      const rateService = new RateShoppingService([failingCarrier]);

      await expect(rateService.getRates(SAMPLE_REQUEST)).rejects.toThrow(CarrierError);
    });

    it('throws VALIDATION_ERROR when no carriers are registered', async () => {
      const rateService = new RateShoppingService();
      try {
        await rateService.getRates(SAMPLE_REQUEST);
        expect.fail('Should have thrown');
      } catch (e) {
        const err = e as CarrierError;
        expect(err.code).toBe('VALIDATION_ERROR');
      }
    });
  });

  describe('CarrierError structure', () => {
    it('exposes retryable flag correctly', () => {
      const retryable = new CarrierError('TIMEOUT_ERROR', 'timed out');
      const notRetryable = new CarrierError('VALIDATION_ERROR', 'bad input');

      expect(retryable.retryable).toBe(true);
      expect(notRetryable.retryable).toBe(false);
    });

    it('serializes to JSON with all context', () => {
      const err = new CarrierError('CARRIER_API_ERROR', 'UPS error', {
        carrier: 'UPS',
        statusCode: 400,
        upstreamErrors: [{ code: '111', message: 'bad' }],
      });
      const json = err.toJSON();

      expect(json.code).toBe('CARRIER_API_ERROR');
      expect(json.retryable).toBe(false);
      expect(json.context).toBeDefined();
    });
  });
});

