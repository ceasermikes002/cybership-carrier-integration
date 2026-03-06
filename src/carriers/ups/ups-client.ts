import type { HttpTransport, HttpResponse } from '../http-client.js';
import type { UpsAuthManager } from './ups-auth.js';
import { CarrierError } from '../../errors/carrier-error.js';
import type { UpsErrorResponse } from './ups-types.js';

/**
 * UPS API HTTP client.
 *
 * Wraps the generic HTTP transport with:
 *   - OAuth Bearer token injection
 *   - UPS-specific headers (transId, transactionSrc)
 *   - Error classification from HTTP status codes
 *   - Automatic token invalidation on 401
 */
export class UpsClient {
  constructor(
    private readonly http: HttpTransport,
    private readonly auth: UpsAuthManager,
    private readonly baseUrl: string,
    private readonly timeoutMs: number,
  ) {}

  /**
   * Make an authenticated request to the UPS API.
   */
  async request<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<T> {
    const token = await this.auth.getToken();
    const transId = crypto.randomUUID();

    const response: HttpResponse = await this.http.request({
      url: `${this.baseUrl}${path}`,
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        transId,
        transactionSrc: 'cybership',
      },
      body,
      timeoutMs: this.timeoutMs,
    });

    // Happy path
    if (response.status >= 200 && response.status < 300) {
      return response.data as T;
    }

    // 401 → invalidate token and signal auth error
    if (response.status === 401) {
      this.auth.invalidate();
      throw new CarrierError(
        'AUTH_ERROR',
        'UPS API returned 401 Unauthorized',
        {
          carrier: 'UPS',
          operation: 'api',
          statusCode: 401,
          transactionId: transId,
        },
      );
    }

    // 429 → rate limit
    if (response.status === 429) {
      throw new CarrierError(
        'RATE_LIMIT_ERROR',
        'UPS API rate limit exceeded',
        {
          carrier: 'UPS',
          operation: 'api',
          statusCode: 429,
          transactionId: transId,
        },
      );
    }

    // 4xx / 5xx → extract UPS error details
    const errorData = response.data as UpsErrorResponse | undefined;
    const upstreamErrors =
      errorData?.response?.errors?.map((e) => ({
        code: e.code,
        message: e.message,
      })) ?? [];

    throw new CarrierError(
      'CARRIER_API_ERROR',
      `UPS API error (HTTP ${response.status})`,
      {
        carrier: 'UPS',
        operation: 'api',
        statusCode: response.status,
        transactionId: transId,
        upstreamErrors,
      },
    );
  }
}

