# Azure AI Gateway Integration — BRD, FDD & User Stories

- **Related ADR**: [ADR-026: Azure AI Gateway as an AI Provider & Fallback Integration](./ADR-026-azure-ai-gateway-provider-integration.md) (Accepted)
- **Date**: 2026-12-08

---

## 1. Business Requirements Document (BRD)

### 1.1 Executive Summary
ADPA currently integrates directly with individual AI model providers (`openai`, `google`, `anthropic`, etc.). To centralize enterprise AI governance, rate limiting, semantic caching, cost tracking, and multi-model routing, ADPA will add **Azure AI Gateway** (Azure API Management) as a first-class AI provider and integrate it into ADPA's existing AI provider fallback mechanism.

### 1.2 Business Objectives
- **Centralized Governance**: Route AI traffic through a single governed Azure APIM gateway with enforced token limits, content safety, and auditability.
- **Multi-Model Access**: Expose multiple backend models (Azure OpenAI, AI Foundry, and external OpenAI-compatible models) through one provider configuration.
- **High Availability**: Ensure resilient document generation by participating in ADPA's automatic fallback chain (`generateWithFallback` and `generateStreamWithFallback`).
- **Zero Secret Leakage**: Ensure all gateway credentials (subscription keys, Entra ID tokens) are masked in UI responses, health checks, and logs.

### 1.3 Scope
- **In Scope**:
  - `azure-ai-gateway` provider type in `/ai-providers` management UI and backend `aiService`.
  - Subscription key (`Ocp-Apim-Subscription-Key`) and Microsoft Entra ID (`DefaultAzureCredential`) authentication.
  - Dynamic model discovery (`discover-models`) with `404`/`405` fallback to manual `sync-models`.
  - Non-streaming and SSE streaming fallback, deterministic model ID resolution, and circuit-breaker cool-down.
  - APIM correlation ID logging (`x-ms-apim-trace-id`, `x-request-id`).
- **Out of Scope**:
  - Provisioning or configuring Azure APIM instances/policies themselves (handled by infrastructure/Azure IaC).
  - Changing the core `fallbackProviders` architecture for non-AI services.

### 1.4 Business Requirements
| ID | Requirement | Priority |
|---|---|---|
| **BR-01** | Administrators can configure `azure-ai-gateway` as an AI provider in `/ai-providers` with either Subscription Key or Entra ID auth. | Must Have |
| **BR-02** | ADPA can discover models from the gateway's `/v1/models` endpoint, or fall back to operator-configured models when APIM returns `404`/`405`. | Must Have |
| **BR-03** | `azure-ai-gateway` can act as both a primary provider and a fallback target in `fallbackProviders` for both `generate` and `generate-stream`. | Must Have |
| **BR-04** | Transient errors (`429`, `5xx`, `ETIMEDOUT`) trigger fallback and a 60s cool-down (or `Retry-After`); `400`/`401`/`403` fail fast. | Must Have |
| **BR-05** | Credentials are never exposed in plaintext in API responses, health endpoints, or logs; APIM correlation IDs are recorded for diagnostics. | Must Have |

---

## 2. Functional Design Document (FDD)

### 2.1 Provider Configuration & Authentication
- **Provider Type**: `azure-ai-gateway`
- **Fields**: `name`, `type`, `base_url` (`https://<apim-service>.azure-api.net/<prefix>`), `auth_mode` (`subscription_key` | `entra_id`), `api_version` (validated), `custom_headers` (allowlist-validated), `default_model`, `max_tokens`, `configuration.models`.
- **Auth Precedence**:
  - Uses `auth_mode` explicitly. If both credentials exist without an explicit mode, **Entra ID** (`Authorization: Bearer <token>`) takes precedence over `Ocp-Apim-Subscription-Key`.
  - **Entra ID Token Caching**: Acquired via `DefaultAzureCredential` (Managed Identity in Azure; Service Principal `tenantId`/`clientId`/`clientSecret` from env/Key Vault locally) and cached with pre-expiry refresh.
- **Redaction**: `api_key` and bearer tokens are masked in `GET /api/ai-providers`, `GET /api/ai-providers/health`, and server logs.

### 2.2 Model Discovery & Syncing
1. `GET /api/ai-providers/:id/discover-models` calls `<base_url>/v1/models` (or `/models`).
2. If the gateway returns `200`, the discovered model IDs are returned to the UI.
3. If the gateway returns `404` or `405` (APIM does not expose `/models`), the UI allows operators to enter/select models manually.
4. `POST /api/ai-providers/:id/sync-models` persists the models into `configuration.models` and sets `default_model`.

### 2.3 Fallback, Model Resolution & Circuit Breaker
- **Deterministic Model ID Resolution**:
  1. Use explicit per-route or fallback model mapping if configured.
  2. Otherwise, if the requested `model` is not in the target provider's `configuration.models`, use the target provider's `default_model`.
  3. Fail fast if neither resolves to a valid model.
- **Error Taxonomy**:
  - **Trigger Fallback**: `429` (respecting `Retry-After`, default `60s`), `502`/`503`/`504`, `5xx`, `ETIMEDOUT`, `AbortError`.
  - **Fail Fast (No Fallback)**: `400`, `401`, `403`.
- **Circuit Breaker**: 3 consecutive `5xx` responses or a `429` trips a `60s` cool-down window (configurable) on `azure-ai-gateway`.
- **SSE Streaming**: `generateStreamWithFallback` retries on fallback **only before any tokens are emitted**. Mid-stream errors after HTTP `200` emit a structured SSE error event.

### 2.4 Telemetry & Diagnostics
- Record `Status`, `Last Used`, `Requests`, `Error Rate`, and APIM correlation headers (`x-ms-apim-trace-id`, `x-request-id`) on each request.

---

## 3. User Stories

### US-01: Configure Azure AI Gateway Provider
**As an** ADPA Administrator,  
**I want to** add and test an `azure-ai-gateway` provider in `/ai-providers` using either an APIM Subscription Key or Microsoft Entra ID,  
**So that** ADPA can route AI requests through our governed Azure API Management gateway.

**Acceptance Criteria**:
- `/ai-providers` supports creating/editing `azure-ai-gateway` with `base_url`, `auth_mode`, `api_version`, and `default_model`.
- `POST /api/ai-providers/:name/test` validates connectivity and auth, updating provider `Status`.
- Subscription keys and bearer tokens are masked in all API responses, health checks, and logs.

---

### US-02: Discover or Manually Sync Gateway Models
**As an** ADPA Administrator,  
**I want to** discover models exposed by Azure AI Gateway or manually configure them if `/models` is not exposed,  
**So that** users can select valid models and `default_model` is pre-selected.

**Acceptance Criteria**:
- `GET /api/ai-providers/:id/discover-models` fetches models from `/v1/models` when available.
- On `404`/`405`, the UI prompts for manual model entries without throwing an unhandled error.
- `POST /api/ai-providers/:id/sync-models` saves `configuration.models` and `default_model`.

---

### US-03: Resilient Non-Streaming & SSE Streaming Fallback
**As an** ADPA User generating governance documents,  
**I want** requests to automatically fall back to or from `azure-ai-gateway` on rate limits or transient outages,  
**So that** document generation succeeds without manual retries.

**Acceptance Criteria**:
- `429`, `5xx`, and `ETIMEDOUT` trigger sequential fallback via `generateWithFallback` / `generateStreamWithFallback` with deterministic model ID resolution.
- `400`, `401`, and `403` fail fast without retrying against the same provider.
- 3 consecutive `5xx` responses or a `429` trip a 60s cool-down window.
- SSE streaming only falls back before the first token is emitted; mid-stream errors emit a structured stream error event.
