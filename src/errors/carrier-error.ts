/**
 * Error codes covering every failure mode in carrier integration.
 *
 * Callers can switch on `code` to decide how to respond:
 *   - VALIDATION_ERROR → 400, show field-level messages
 *   - AUTH_ERROR → retry with fresh credentials or fail
 *   - RATE_LIMIT_ERROR → back off and retry
 *   - NETWORK_ERROR / TIMEOUT_ERROR → retry with exponential backoff
 *   - CARRIER_API_ERROR → carrier returned a business-level rejection
 *   - MALFORMED_RESPONSE_ERROR → carrier returned unparseable data
 */
export type CarrierErrorCode =
  | 'VALIDATION_ERROR'
  | 'AUTH_ERROR'
  | 'RATE_LIMIT_ERROR'
  | 'NETWORK_ERROR'
  | 'TIMEOUT_ERROR'
  | 'CARRIER_API_ERROR'
  | 'MALFORMED_RESPONSE_ERROR';

export interface CarrierErrorContext {
  /** Which carrier produced the error (e.g. "UPS") */
  carrier?: string;

  /** Which operation was being performed (e.g. "rate", "auth") */
  operation?: string;

  /** HTTP status code, if applicable */
  statusCode?: number;

  /** Carrier-assigned transaction ID for support escalation */
  transactionId?: string;

  /** Upstream error details (sanitized — no secrets) */
  upstreamErrors?: Array<{
    code: string;
    message: string;
  }>;

  /** Field-level validation failures */
  fieldErrors?: Array<{
    field: string;
    message: string;
  }>;
}

/**
 * Structured error for all carrier integration failures.
 *
 * Extends native Error so it works with try/catch, instanceof,
 * and structured logging out of the box.
 */
export class CarrierError extends Error {
  public readonly code: CarrierErrorCode;
  public readonly context: CarrierErrorContext;
  public readonly retryable: boolean;

  constructor(
    code: CarrierErrorCode,
    message: string,
    context: CarrierErrorContext = {},
    cause?: Error,
  ) {
    super(message, { cause });
    this.name = 'CarrierError';
    this.code = code;
    this.context = context;
    this.retryable = CarrierError.isRetryable(code);
  }

  /**
   * Determine whether a given error code is worth retrying.
   */
  private static isRetryable(code: CarrierErrorCode): boolean {
    switch (code) {
      case 'NETWORK_ERROR':
      case 'TIMEOUT_ERROR':
      case 'RATE_LIMIT_ERROR':
        return true;
      default:
        return false;
    }
  }

  /**
   * Create a structured JSON representation for logging / API responses.
   */
  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      retryable: this.retryable,
      context: this.context,
      ...(this.cause instanceof Error && { causedBy: this.cause.message }),
    };
  }
}

