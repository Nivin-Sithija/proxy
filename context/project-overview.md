# ProxyMaze '26

## Overview

ProxyMaze is a real-time proxy intelligence and monitoring service for Torch Labs. It continuously health-checks a pool of HTTP proxy endpoints in the background, tracks per-proxy status (pending / up / down), computes pool failure rates, fires and resolves threshold-based alerts, and delivers webhook notifications — including Slack and Discord formatted payloads. The system is evaluated entirely as a black-box HTTP API with 13 endpoints. No UI, no auth, pure API contract compliance.

## Goals

1. Deliver a correct, contract-compliant HTTP API that passes all black-box test cases
2. Keep implementation simple, focused, and correct — no over-engineering

## Core API Flow

1. `POST /config` — set check_interval_seconds and request_timeout_ms
2. `POST /proxies` — load proxy URLs; background monitoring begins immediately
3. `GET /proxies` — observe live pool status and failure_rate
4. `POST /webhooks` — register a receiver URL for alert events
5. Alerts fire automatically when failure_rate ≥ 0.20 and resolve when it drops below 0.20
6. `GET /alerts` — inspect full alert archive (active and resolved)
7. `GET /metrics` — view aggregate operational stats

## Features

### Proxy Pool Management
- Load proxy URLs via `POST /proxies` with optional `replace` semantics (append or clear-and-reload)
- Extract deterministic proxy ID from the final URL path segment (e.g. `px-101` from `.../proxy/px-101`)
- Clear the pool via `DELETE /proxies` without affecting alert history
- New proxies start as `pending` until their first real HTTP probe completes

### Continuous Background Monitoring
- Health-check every proxy on the configured `check_interval_seconds` interval
- `up`: 2xx response within `request_timeout_ms`
- `down`: timeout, connection error, connection refusal, or any 5xx response
- Track per-proxy: `status`, `last_checked_at`, `consecutive_failures`, `total_checks`, `uptime_percentage`, `history`

### Alert Lifecycle
- Fire alert when `failure_rate` ≥ 0.20 (threshold is fixed)
- At most one active alert at any time — no duplicates during sustained breach
- Resolve when `failure_rate` drops below 0.20; set `resolved_at` and `status: "resolved"`
- Each new breach after resolution mints a brand-new `alert_id`
- All resolved alerts remain in the archive permanently

### Webhook Delivery
- Register receivers via `POST /webhooks`
- Deliver `alert.fired` and `alert.resolved` JSON payloads within 60 seconds
- Retry on transient receiver failures (500, 502, 503, 504)
- Exactly one successful delivery per event per receiver — no duplicates

### Slack Integration 
- Register via `POST /integrations` with `type: "slack"`
- Deliver Slack-formatted payload: `username`, `text`, `attachments[0].color` (#RRGGBB), `attachments[0].fields` (must include Alert ID, Failure Rate, Failed Proxies, Threshold, Failed IDs, Fired At), `attachments[0].footer`, `attachments[0].ts` (Unix epoch integer)

### Discord Integration 
- Register via `POST /integrations` with `type: "discord"`
- Deliver Discord-formatted payload: `embeds[0].title`, `embeds[0].description`, `embeds[0].color` (integer 0–16777215), `embeds[0].fields` (must include Alert ID, Failure Rate, Failed Proxies, Threshold, Failed IDs), `embeds[0].footer.text`

### Observability
- `GET /health` — liveness check → `{ "status": "ok" }`
- `GET /config` — current runtime config
- `GET /proxies/{id}` — per-proxy dossier with history
- `GET /proxies/{id}/history` — raw check history array
- `GET /metrics` — `total_checks`, `current_pool_size`, `active_alerts`, `total_alerts`, `webhook_deliveries`

## Scope

### In Scope
- HTTP REST API: 13 endpoints across 12 chapters
- In-memory state (no persistence required)
- Background monitoring loop
- Webhook delivery with retry logic
- Slack and Discord integration payloads

### Out of Scope
- Any frontend or UI
- Authentication or authorization
- Database or disk persistence
- Multi-node or distributed deployment

## Success Criteria

1. All 13 endpoints respond with correct HTTP status codes and exact JSON shapes
2. Background monitoring runs continuously without being triggered by read endpoints
3. Alert lifecycle (fire → resolve → re-fire) is correct; no duplicate active alerts
4. Webhook delivery reaches receivers within 60 seconds with retry on transient failures
5. `GET /proxies`, `GET /alerts`, and webhook payloads agree on `failed_proxy_ids`, `total_proxies`, `failed_proxies`, and `threshold`
6. Slack and Discord payloads contain all required fields with correct types

