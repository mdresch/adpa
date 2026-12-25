# ADR-026: Azure AI Gateway as an AI Provider & Fallback Integration

- **Status**: Accepted
- **Date**: 2026-12-08
- **Related**:
  - [ADR-016: Multi-Provider AI Strategy and Failover Architecture](./ADR-016-multi-provider-ai-strategy-and-failover-architecture.md)
  - [ADPA AI Provider Management Skill](../../.agents/skills/adpa-ai-provider-management/SKILL.md)

---

## 1. Context & Problem Statement

ADPA's AI layer currently connects to individual model providers (e.g., `openai`, `google`, `anthropic`) managed via `/ai-providers` and orchestrated through `aiService.generateWithFallback` and `aiService.generateStreamWithFallback`.

As ADPA scales across multiple teams and models, managing separate provider keys, rate limits, token quotas, and model-routing policies per provider creates operational overhead. **Azure AI Gateway** (Azure API Management configured as an AI Gateway) provides a unified, governed proxy in front of multiple backend AI models (Azure OpenAI, AI Foundry models, and external OpenAI-compatible endpoints) with built-in token-limit policies, semantic caching, content safety, and load balancing.

We need an architectural decision on:
1. What is required to connect ADPA to **Azure AI Gateway** as a first-class AI provider.
2. How **Azure AI Gateway** integrates into ADPA's **AI provider fallback mechanism**.

---

## 2. Decision

We will add **`azure-ai-gateway`** as a supported AI provider type in ADPA's AI Provider Management system, using an OpenAI-compatible client adapter configured with Azure APIM's gateway endpoint and subscription/Entra authentication, and register it as a first-class participant in `fallbackProviders`.

---

## 3. Requirements to Connect to Azure AI Gateway

### 3.1 Provider Configuration, Auth Precedence & Security
The provider entity (stored in the AI providers table and surfaced on `/ai-providers`) requires:
- **Provider Type**: `azure-ai-gateway`
- **Base URL / Endpoint**: `https://<apim-service-name>.azure-api.net/<api-prefix>` (e.g., `/openai` or `/ai-gateway/v1`)
- **Authentication & Precedence**:
  - Explicit `auth_mode` (`subscription_key` | `entra_id`). If both credentials are present without an explicit mode, **Microsoft Entra ID** (`Authorization: Bearer <token>`) takes precedence over `Ocp-Apim-Subscription-Key`.
  - **Token Refresh & Credential Source**: Short-lived Entra ID tokens are acquired via **Managed Identity** in Azure-hosted environments (or **Service Principal** `tenantId`/`clientId`/`clientSecret` via `DefaultAzureCredential` in local/non-Azure environments) and cached with pre-expiry refresh so outbound generation requests are not blocked. Secrets are stored in environment variables / Key Vault rather than plaintext in provider `configuration`.
- **Config Hygiene**: `api-version` and custom headers are validated against an allowlist/format check before persistence and outbound request construction so secrets or malformed query strings cannot be injected.
- **Security & Redaction**: APIM subscription keys and bearer tokens are masked/redacted in `/ai-providers` API responses, application logs, and `/api/ai-providers/health` output.

### 3.2 Model Discovery & Syncing
Following ADPA's dynamic model discovery pattern (no hardcoded model lists):
- **`GET /api/ai-providers/:id/discover-models`**: Queries the gateway's OpenAI-compatible `/v1/models` (or `/models`) endpoint to retrieve models exposed behind the Azure AI Gateway (e.g., `gpt-4o`, `gpt-4.1`, `claude-3-5-sonnet`, `mistral-large`, `llama-3.3-70b`).
- **APIM `/models` Fallback**: Azure APIM does not synthesize an OpenAI `/models` list automatically unless an APIM policy or backend exposes it. When `discover-models` receives `404` or `405`, operators populate `configuration.models` manually/via config and persist them with **`POST /api/ai-providers/:id/sync-models`**.
- **`POST /api/ai-providers/:id/sync-models`**: Persists the discovered or configured models into `configuration.models` (`available_models` JSONB) and sets `default_model` and `max_tokens`.
- **Frontend Mapping**: Uses `p.configuration?.models || p.models` and pre-selects `default_model`.

### 3.3 Connection Testing & Telemetry
- **`POST /api/ai-providers/:name/test`**: Verifies that the gateway URL is reachable and the subscription key / Entra token is accepted.
- **Telemetry & Correlation IDs**: Surfaces `Status` (Active/Inactive), `Last Used`, `Requests`, and `Error Rate` on `/ai-providers` and `GET /api/ai-providers/health`, and records APIM correlation/trace headers (e.g., `x-ms-apim-trace-id`, `x-request-id`) to distinguish Azure APIM gateway faults from upstream model failures.

---

## 4. Integration with the AI Provider Fallback Mechanism

ADPA's fallback mechanism (`aiService.generateWithFallback` and `aiService.generateStreamWithFallback`) handles resilient generation across both `generate` and `generate-stream` endpoints:

### 4.1 Primary/Fallback Role & Model ID Resolution
- **As Primary Provider**: ADPA sends requests to `azure-ai-gateway`, letting Azure APIM handle backend load balancing, circuit breaking, and multi-model routing internally. If the gateway returns a transient failure, ADPA's fallback mechanism routes to the next provider in `fallbackProviders`.
- **As Fallback Provider**: If a direct primary provider (e.g., `openai` or `google`) fails with a transient error, ADPA sequentially routes the request to `azure-ai-gateway` in `fallbackProviders`.
- **Deterministic Model ID Resolution**: Across any fallback hop, the target model is resolved in order:
  1. Explicit per-route or fallback model mapping (if configured).
  2. Target provider's `default_model` when the caller's requested `model` is not available on the target provider.
  3. Fail fast if neither resolves to a valid model.

### 4.2 Error Taxonomy & Circuit-Breaker State
- **Transient (Trigger Fallback)**: `429 Too Many Requests` (including APIM token-limit policy rejections), `502`/`503`/`504` and other `5xx` responses, and network timeouts (`ETIMEDOUT` / `AbortError`).
- **Non-Retriable (Do Not Fail Over)**: `400 Bad Request` (invalid payload) and `401`/`403` (auth/policy denial) are surfaced immediately and recorded in provider health metrics.
- **Circuit Breaker / Cool-Down**: On `429` (respecting `Retry-After` when present, or defaulting to **60 seconds** when absent) or **3 consecutive `5xx` responses**, `azure-ai-gateway` enters a **60-second** cool-down window (configurable) so subsequent requests skip the degraded gateway until the window expires.

### 4.3 Streaming Support (SSE)
- The `azure-ai-gateway` adapter supports Server-Sent Events (SSE) streaming for `generateStreamWithFallback`.
- **Mid-Stream Errors**: Fallback retries occur **only before any tokens are emitted** to the client. Once HTTP `200` and SSE chunks begin streaming, a downstream or APIM error mid-stream surfaces a structured stream error event rather than retrying and corrupting partial output.

---

## 5. Consequences

### Positive
- **Multi-Model Access via One Provider**: Connects ADPA to multiple underlying models through a single governed endpoint.
- **Enterprise Governance**: Enables APIM-level token rate limiting, semantic caching, content safety, and centralized cost/telemetry tracking.
- **Resilience**: Participates seamlessly in ADPA's existing `generateWithFallback` / `generateStreamWithFallback` chain with deterministic model resolution and circuit-breaker protection.

### Negative / Risks
- **Additional Network Hop**: Routing through Azure APIM adds minor latency compared to direct provider calls.
- **Operational Configuration**: Requires explicit `auth_mode` / Entra token caching and manual `sync-models` configuration when APIM does not expose `/v1/models`.

---

## 6. Testing & Rollout Checklist

- [ ] Non-streaming fallback (`generateWithFallback`) to and from `azure-ai-gateway` with cross-provider model ID resolution.
- [ ] SSE streaming fallback (`generateStreamWithFallback`) both pre-token (triggers fallback) and mid-stream (emits structured stream error).
- [ ] Error handling: `429` (with `Retry-After`), `5xx`, and `ETIMEDOUT` trigger fallback/cool-down; `400` and `401`/`403` fail fast.
- [ ] Model discovery (`discover-models` + `sync-models`) tested both with an exposed `/v1/models` endpoint and with `404`/`405` manual fallback.
- [ ] Credential redaction verified in `/ai-providers`, `/api/ai-providers/health`, and server logs.
