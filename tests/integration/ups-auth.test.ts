import { describe, it, expect, vi } from 'vitest';
import { UpsAuthManager } from '../../src/carriers/ups/ups-auth.js';
import { CarrierError } from '../../src/errors/carrier-error.js';
import type { HttpTransport, HttpResponse } from '../../src/carriers/http-client.js';

/**
 * Creates a stub HTTP transport that returns the given responses in order.
 */
function createStubTransport(
  responses: Array<Partial<HttpResponse>>,
): HttpTransport & { calls: Array<{ url: string; headers?: Record<string, string>; body?: unknown }> } {
  const calls: Array<{ url: string; headers?: Record<string, string>; body?: unknown }> = [];
  let callIndex = 0;

  return {
    calls,
    async request(options) {
      calls.push({ url: options.url, headers: options.headers, body: options.body });
      const response = responses[callIndex++];
      if (!response) throw new Error('No more stub responses');
      return {
        status: response.status ?? 200,
        data: response.data ?? {},
        headers: response.headers ?? {},
      };
    },
  };
}

describe('UpsAuthManager', () => {
  const BASE_URL = 'https://wwwcie.ups.com';
  const CLIENT_ID = 'test-client-id';
  const CLIENT_SECRET = 'test-client-secret';

  it('acquires a token via client credentials flow', async () => {
    const transport = createStubTransport([
      {
        status: 200,
        data: { access_token: 'tok_abc123', expires_in: 3600, token_type: 'Bearer' },
      },
    ]);

    const auth = new UpsAuthManager(transport, BASE_URL, CLIENT_ID, CLIENT_SECRET);
    const token = await auth.getToken();

    expect(token).toBe('tok_abc123');

    // Verify the request was correctly formed
    expect(transport.calls).toHaveLength(1);
    const call = transport.calls[0]!;
    expect(call.url).toBe(`${BASE_URL}/security/v1/oauth/token`);
    expect(call.headers?.['Content-Type']).toBe('application/x-www-form-urlencoded');

    // Verify Basic auth header
    const expectedBasic = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64');
    expect(call.headers?.Authorization).toBe(`Basic ${expectedBasic}`);
  });

  it('caches the token and does not re-request', async () => {
    const transport = createStubTransport([
      {
        status: 200,
        data: { access_token: 'tok_cached', expires_in: 3600 },
      },
    ]);

    const auth = new UpsAuthManager(transport, BASE_URL, CLIENT_ID, CLIENT_SECRET);

    const token1 = await auth.getToken();
    const token2 = await auth.getToken();

    expect(token1).toBe('tok_cached');
    expect(token2).toBe('tok_cached');
    expect(transport.calls).toHaveLength(1); // Only one HTTP call
  });

  it('refreshes the token after expiry', async () => {
    const transport = createStubTransport([
      {
        status: 200,
        data: { access_token: 'tok_first', expires_in: 1 }, // expires in 1 second
      },
      {
        status: 200,
        data: { access_token: 'tok_refreshed', expires_in: 3600 },
      },
    ]);

    // Set expiry buffer to 0 so the 1-second token will expire very quickly
    const auth = new UpsAuthManager(transport, BASE_URL, CLIENT_ID, CLIENT_SECRET, 0);

    const token1 = await auth.getToken();
    expect(token1).toBe('tok_first');

    // Wait for expiry
    await new Promise((resolve) => setTimeout(resolve, 1100));

    const token2 = await auth.getToken();
    expect(token2).toBe('tok_refreshed');
    expect(transport.calls).toHaveLength(2);
  });

  it('refreshes the token after invalidation', async () => {
    const transport = createStubTransport([
      {
        status: 200,
        data: { access_token: 'tok_original', expires_in: 3600 },
      },
      {
        status: 200,
        data: { access_token: 'tok_after_invalidate', expires_in: 3600 },
      },
    ]);

    const auth = new UpsAuthManager(transport, BASE_URL, CLIENT_ID, CLIENT_SECRET);

    const token1 = await auth.getToken();
    expect(token1).toBe('tok_original');

    auth.invalidate();

    const token2 = await auth.getToken();
    expect(token2).toBe('tok_after_invalidate');
    expect(transport.calls).toHaveLength(2);
  });

  it('throws AUTH_ERROR on failed token request', async () => {
    const transport = createStubTransport([
      {
        status: 401,
        data: { error: 'invalid_client' },
      },
    ]);

    const auth = new UpsAuthManager(transport, BASE_URL, CLIENT_ID, CLIENT_SECRET);

    await expect(auth.getToken()).rejects.toThrow(CarrierError);

    try {
      await auth.getToken();
    } catch (error) {
      // After a failed attempt, cache is cleared so this also fails
      expect(error).toBeInstanceOf(CarrierError);
    }
  });

  it('serializes concurrent token requests (no stampede)', async () => {
    let callCount = 0;
    const transport: HttpTransport = {
      async request() {
        callCount++;
        // Simulate network delay
        await new Promise((resolve) => setTimeout(resolve, 50));
        return {
          status: 200,
          data: { access_token: 'tok_single', expires_in: 3600 },
          headers: {},
        };
      },
    };

    const auth = new UpsAuthManager(transport, BASE_URL, CLIENT_ID, CLIENT_SECRET);

    // Fire 5 concurrent requests
    const results = await Promise.all([
      auth.getToken(),
      auth.getToken(),
      auth.getToken(),
      auth.getToken(),
      auth.getToken(),
    ]);

    // All should get the same token
    expect(results.every((t) => t === 'tok_single')).toBe(true);
    // Only one HTTP call should have been made
    expect(callCount).toBe(1);
  });
});

