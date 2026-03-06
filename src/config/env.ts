import 'dotenv/config';

/**
 * Typed application configuration.
 *
 * Values are read from environment variables at import time.
 * The config object is frozen to prevent mutation.
 */
export interface AppConfig {
  ups: {
    clientId: string;
    clientSecret: string;
    accountNumber: string;
    baseUrl: string;
    apiVersion: string;
  };
  http: {
    timeoutMs: number;
  };
  logLevel: 'debug' | 'info' | 'warn' | 'error';
}

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function optionalEnv(key: string, fallback: string): string {
  return process.env[key] ?? fallback;
}

/**
 * Build config from environment.
 *
 * Exported as a factory so tests can override env vars and rebuild.
 */
export function buildConfig(): AppConfig {
  return Object.freeze({
    ups: Object.freeze({
      clientId: requireEnv('UPS_CLIENT_ID'),
      clientSecret: requireEnv('UPS_CLIENT_SECRET'),
      accountNumber: requireEnv('UPS_ACCOUNT_NUMBER'),
      baseUrl: optionalEnv('UPS_BASE_URL', 'https://wwwcie.ups.com'),
      apiVersion: optionalEnv('UPS_API_VERSION', 'v2409'),
    }),
    http: Object.freeze({
      timeoutMs: Number(optionalEnv('HTTP_TIMEOUT_MS', '10000')),
    }),
    logLevel: optionalEnv('LOG_LEVEL', 'info') as AppConfig['logLevel'],
  });
}

