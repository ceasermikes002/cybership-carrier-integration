# Cybership Carrier Integration Service

## Overview

A robust, extensible shipping carrier integration service in TypeScript. This service currently integrates the UPS Rating API to calculate shipping rates, but is architected to seamlessly scale to multiple carriers (e.g., FedEx, USPS, DHL) and additional operations.

## Design Decisions

1. **Domain-Driven Design (DDD)**
   - **Internal Models:** I use strict internal domain types (`RateRequest`, `RateQuote`, etc.) validated via `Zod`. The caller never has to know about UPS-specific data structures.
   - **External Models:** Carrier logic is strictly encapsulated. 

2. **Extensible Architecture (Adapter Pattern)**
   - The orchestration layer (`RateShoppingService`) relies entirely on the abstract `CarrierAdapter` interface. 
   - Adding a new carrier like FedEx only requires implementing the adapter. The core application logic does not change.

3. **Separation of Concerns within the UPS Module**
   - `UpsClient`: Handles HTTP requests, sets required UPS headers, injects auth tokens, and normalizes HTTP-level errors (401, 429, 500).
   - `UpsAuthManager`: Transparently manages the UPS OAuth 2.0 lifecycle. It caches the Bearer token in memory, ensures I don't stampede the auth endpoint concurrently, and preemptively refreshes before expiry.
   - `UpsMapper`: A purely functional mapping layer that translates my Zod-validated domain models into raw UPS XML/JSON objects and vice versa. Zero side-effects make it easily testable.
   - `UpsRateService`: Implements the `CarrierAdapter` interface by orchestrating the tools above.

4. **Structured Error Handling**
   - The application does not swallow errors or throw raw `Error` objects. Instead, it uses a rich `CarrierError` class categorizing failures into codes like `VALIDATION_ERROR`, `AUTH_ERROR`, `RATE_LIMIT_ERROR`, or `CARRIER_API_ERROR`.
   - Errors include metadata like whether the failure is `retryable`, giving the caller actionable context.

5. **Test-Driven Integration**
   - Without live API keys, I proved the system via heavy integration tests (`vitest`). I stubbed the HTTP layer and fed it authentic request/response structures based on the UPS Rating API developer documentation.
   - The test suite rigorously asserts correct request compilation, response normalization, OAuth token expiration handling, and multi-scenario error paths (401s, 500s, malformed JSON, and timeouts).

## How to Run the Project

### 1. Install Dependencies
```bash
npm install
```

### 2. Environment Configuration
Copy the generic example environment file to `.env`:
```bash
cp .env.example .env
```
*(Note: Because this is an assessment, the dummy credentials in `.env.example` are perfectly fine for running the mocked integration tests.)*

### 3. Run Integration Tests
As there is no live API key or external UI, the best way to see the service in action is my test suite. It executes end-to-end integration scenarios using simulated network responses.

To run the test suite:
```bash
npm run test
```

To run with coverage:
```bash
npm run test:coverage
```

### 4. Type Checking
Ensure the codebase is structurally verified:
```bash
npm run typecheck
```

## What I Would Improve Given More Time

1. **Resiliency & Retries**
   - Implement an exponential backoff mechanism in the base HTTP client for transient network disruptions and `429 Too Many Requests` API limits.

2. **Distributed Token Caching**
   - The `UpsAuthManager` currently caches the OAuth token in process memory. For a horizontally scaled production deployment (e.g., Kubernetes or AWS Lambda), I would migrate the token cache to a distributed store like Redis to prevent redundant token requests.

3. **Structured Logging**
   - Introduce a high-performance logger like `pino`. This would emit JSON-structured logs containing `carrier_id` and `transaction_id` for advanced observability in Datadog/Kibana.

4. **Dedicated Unit Tests**
   - While the integration tests comprehensively validate the critical paths, I would write isolated unit tests exclusively asserting the edge-case mapping behaviors within `UpsMapper`.

5. **Scaling Operations (Interface Segregation)**
   - As I add functionalities like `Tracking` or `Labels`, rather than bloating `CarrierAdapter` into a "God Interface", I would use interface segregation (e.g., `RateShoppingAdapter`, `LabelPurchasingAdapter`).
