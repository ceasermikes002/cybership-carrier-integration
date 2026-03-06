import { CarrierError } from '../errors/carrier-error.js';

/**
 * Minimal HTTP response shape used by carrier adapters.
 */
export interface HttpResponse<T = unknown> {
  status: number;
  data: T;
  headers: Record<string, string>;
}

/**
 * HTTP request options passed to the transport.
 */
export interface HttpRequestOptions {
  url: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
}

/**
 * Pluggable HTTP transport interface.
 *
 * The default implementation uses Node's native `fetch`.
 * Tests inject a stub implementation to avoid real network calls.
 */
export interface HttpTransport {
  request<T = unknown>(options: HttpRequestOptions): Promise<HttpResponse<T>>;
}

/**
 * Default HTTP transport using Node.js built-in fetch (Node 18+).
 */
export class FetchHttpTransport implements HttpTransport {
  async request<T = unknown>(
    options: HttpRequestOptions,
  ): Promise<HttpResponse<T>> {
    const controller = new AbortController();
    const timeoutId = options.timeoutMs
      ? setTimeout(() => controller.abort(), options.timeoutMs)
      : undefined;

    try {
      const response = await fetch(options.url, {
        method: options.method,
        headers: {
          'Content-Type': 'application/json',
          ...options.headers,
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });

      // Parse response body as JSON (or empty object for 204)
      let data: T;
      const contentType = response.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        data = (await response.json()) as T;
      } else {
        // For form-encoded token responses, try JSON first
        const text = await response.text();
        try {
          data = JSON.parse(text) as T;
        } catch {
          data = text as unknown as T;
        }
      }

      // Convert headers to plain object
      const headers: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        headers[key] = value;
      });

      return { status: response.status, data, headers };
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new CarrierError('TIMEOUT_ERROR', 'Request timed out', {
          operation: 'http',
        });
      }

      // Node fetch throws TypeError for network failures
      if (error instanceof TypeError) {
        throw new CarrierError(
          'NETWORK_ERROR',
          `Network error: ${error.message}`,
          { operation: 'http' },
          error,
        );
      }

      throw error;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }
}

