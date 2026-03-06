import type { HttpTransport } from '../http-client.js';
import { CarrierError } from '../../errors/carrier-error.js';

/**
 * Cached token state.
 */
interface TokenCache {
  accessToken: string;
  expiresAt: number; // Unix timestamp in ms
}

/**
 * UPS OAuth 2.0 client-credentials token manager.
 *
 * Responsibilities:
 *   1. Acquire tokens via POST /security/v1/oauth/token
 *   2. Cache the token until it's close to expiry
 *   3. Transparently refresh when a caller asks for a token
 *   4. Serialize concurrent token requests (no stampede)
 *
 * Design notes:
 *   - We subtract a buffer (default 60s) from the expires_in so
 *     we never send a request with a token that expires mid-flight.
 *   - The refresh is lazy — we don't set timers, we just check
 *     on every getToken() call.
 */
export class UpsAuthManager {
  private cache: TokenCache | null = null;
  private pendingRefresh: Promise<string> | null = null;

  /** Buffer in ms subtracted from expires_in to avoid edge-of-expiry calls */
  private readonly expiryBufferMs: number;

  constructor(
    private readonly http: HttpTransport,
    private readonly baseUrl: string,
    private readonly clientId: string,
    private readonly clientSecret: string,
    expiryBufferMs = 60_000,
  ) {
    this.expiryBufferMs = expiryBufferMs;
  }

  /**
   * Get a valid access token, refreshing if necessary.
   *
   * Safe to call concurrently — only one refresh request will fire.
   */
  async getToken(): Promise<string> {
    if (this.cache && Date.now() < this.cache.expiresAt) {
      return this.cache.accessToken;
    }

    // Serialize concurrent callers
    if (!this.pendingRefresh) {
      this.pendingRefresh = this.acquireToken().finally(() => {
        this.pendingRefresh = null;
      });
    }

    return this.pendingRefresh;
  }

  /**
   * Force-clear the cached token (e.g. after a 401 response).
   */
  invalidate(): void {
    this.cache = null;
  }

  /**
   * Acquire a fresh token from UPS.
   */
  private async acquireToken(): Promise<string> {
    const url = `${this.baseUrl}/security/v1/oauth/token`;
    const credentials = Buffer.from(
      `${this.clientId}:${this.clientSecret}`,
    ).toString('base64');

    try {
      const response = await this.http.request<{
        access_token?: string;
        expires_in?: number;
        token_type?: string;
      }>({
        url,
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${credentials}`,
        },
        body: 'grant_type=client_credentials',
      });

      if (response.status !== 200 || !response.data.access_token) {
        throw new CarrierError(
          'AUTH_ERROR',
          `UPS OAuth token request failed with status ${response.status}`,
          {
            carrier: 'UPS',
            operation: 'auth',
            statusCode: response.status,
          },
        );
      }

      const expiresIn = response.data.expires_in ?? 3600; // default 1h
      const expiresAt = Date.now() + expiresIn * 1000 - this.expiryBufferMs;

      this.cache = {
        accessToken: response.data.access_token,
        expiresAt,
      };

      return this.cache.accessToken;
    } catch (error) {
      if (error instanceof CarrierError) throw error;

      throw new CarrierError(
        'AUTH_ERROR',
        'Failed to acquire UPS OAuth token',
        { carrier: 'UPS', operation: 'auth' },
        error instanceof Error ? error : undefined,
      );
    }
  }
}

