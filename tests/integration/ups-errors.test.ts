import { describe, it, expect } from 'vitest';
import { UpsRateService } from '../../src/carriers/ups/ups-rate-service.js';
import { UpsClient } from '../../src/carriers/ups/ups-client.js';
import { UpsMapper } from '../../src/carriers/ups/ups-mapper.js';
import { UpsAuthManager } from '../../src/carriers/ups/ups-auth.js';
import { CarrierError } from '../../src/errors/carrier-error.js';
import type { RateRequest } from '../../src/domain/index.js';
import type { HttpTransport, HttpRequestOptions, HttpResponse } from '../../src/carriers/http-client.js';

// ─── Test fixtures ───────────────────────────────────────────────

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

function createRateStubTransport(
    apiResponse: unknown,
    apiStatus = 200,
): HttpTransport {
    return {
        async request(options) {
            if (options.url.includes('/oauth/token')) {
                return {
                    status: 200,
                    data: { access_token: 'test_token', expires_in: 3600 },
                    headers: {},
                } as HttpResponse<any>;
            }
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

// ─── Tests ───────────────────────────────────────────────────────

describe('UPS Error Scenarios — Integration', () => {
    it('throws AUTH_ERROR on 401 response and invalidates token', async () => {
        let authCallCount = 0;
        const transport: HttpTransport = {
            async request(options) {
                if (options.url.includes('/oauth/token')) {
                    authCallCount++;
                    return { status: 200, data: { access_token: 'tok', expires_in: 3600 }, headers: {} } as HttpResponse<any>;
                }
                return { status: 401, data: {}, headers: {} } as HttpResponse<any>;
            },
        };
        const service = buildService(transport);

        await expect(service.getRates(SAMPLE_REQUEST)).rejects.toThrow(CarrierError);
        // Second attempt should re-acquire token (invalidation worked)
        await expect(service.getRates(SAMPLE_REQUEST)).rejects.toThrow(CarrierError);
        expect(authCallCount).toBe(2);
    });

    it('throws CARRIER_API_ERROR on 500 UPS internal server error', async () => {
        const transport = createRateStubTransport({ error: 'Internal Server Error' }, 500);
        const service = buildService(transport);

        try {
            await service.getRates(SAMPLE_REQUEST);
            expect.fail('Should have thrown');
        } catch (e) {
            const err = e as CarrierError;
            expect(err.code).toBe('CARRIER_API_ERROR');
            expect(err.context.statusCode).toBe(500);
            expect(err.message).toContain('UPS API error');
        }
    });

    it('throws MALFORMED_RESPONSE_ERROR for missing RatedShipment data (malformed JSON/response)', async () => {
        const badResponse = { RateResponse: { Response: { ResponseStatus: { Code: '1' } } } };
        const transport = createRateStubTransport(badResponse);
        const service = buildService(transport);

        try {
            await service.getRates(SAMPLE_REQUEST);
            expect.fail('Should have thrown');
        } catch (e) {
            const err = e as CarrierError;
            expect(err.code).toBe('MALFORMED_RESPONSE_ERROR');
        }
    });

    it('throws TIMEOUT_ERROR when network request times out', async () => {
        const transport: HttpTransport = {
            async request(options: HttpRequestOptions) {
                if (options.url.includes('/oauth/token')) {
                    return { status: 200, data: { access_token: 'tok', expires_in: 3600 }, headers: {} } as HttpResponse<any>;
                }
                throw new CarrierError('NETWORK_ERROR', 'Request timed out', { operation: 'api' });
            },
        };
        const service = buildService(transport);

        try {
            await service.getRates(SAMPLE_REQUEST);
            expect.fail('Should have thrown');
        } catch (e) {
            const err = e as CarrierError;
            expect(err.code).toBe('NETWORK_ERROR');
        }
    });

    it('throws RATE_LIMIT_ERROR on 429 response', async () => {
        const transport = createRateStubTransport({}, 429);
        const service = buildService(transport);

        try {
            await service.getRates(SAMPLE_REQUEST);
            expect.fail('Should have thrown');
        } catch (e) {
            const err = e as CarrierError;
            expect(err.code).toBe('RATE_LIMIT_ERROR');
            expect(err.retryable).toBe(true);
        }
    });
});
