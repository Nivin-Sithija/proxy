# Code Standards

## General

- Keep each module single-purpose: routes handle HTTP, services contain logic, store manages state
- Fix root causes — do not add workarounds around broken invariants
- Unknown fields in any JSON request body must be accepted and silently ignored — never cause a 400
- All timestamps are ISO 8601 UTC strings (e.g. `2026-04-24T10:15:30Z`) — use `new Date().toISOString()`
- All request and response bodies are JSON — `Content-Type: application/json` on every response; parse every request body as JSON
- Proxy IDs are extracted from the final path segment of the proxy URL — no other derivation
- The same proxy ID must appear consistently across `POST /proxies`, `GET /proxies`, `GET /proxies/{id}`, `GET /proxies/{id}/history`, `failed_proxy_ids` on alerts, and every webhook payload that mentions a failing proxy — the ID never changes once assigned

## TypeScript

- Strict mode enabled throughout (`"strict": true` in tsconfig)
- Avoid `any` — use explicit interfaces defined in `src/types/index.ts`
- Validate only what the spec requires at system boundaries; do not over-validate
- All interfaces are defined centrally in `src/types/index.ts` and imported where needed

## Express.js

- One router file per logical endpoint group — mount all routers in `src/index.ts`
- Route handlers are thin: parse input → call service/store → return response
- Always use `res.json()` which sets `Content-Type: application/json` automatically
- Return the exact HTTP status codes specified: `200`, `201`, `204`, `404`
- Never trigger background work (probes, alert evaluation) inside a route handler

## API Contract Rules

- `POST /proxies` returns `201`; response includes `accepted` count and `proxies[]` with `status: "pending"`
- `POST /webhooks` returns `201`; response includes `webhook_id` and `url`
- `DELETE /proxies` returns `204 No Content` — empty body
- `GET /proxies/{id}` and `GET /proxies/{id}/history` return `404` for unknown IDs
- `GET /proxies/{id}/history` response body is a **JSON array**, not an object
- `failure_rate = down_count / total_count`; `0` if the pool is empty; `total_count` = all proxies in pool (up + down + pending)
- `threshold` is always `0.20` — hardcoded, never configurable
- `consecutive_failures` resets to `0` when a proxy transitions back to `up`
- `uptime_percentage = (up_check_count / total_checks) * 100` — derived from the proxy's check history; `0` if no checks yet
- `last_checked_at` is `null` for proxies with `status: "pending"` (not yet probed)
- `GET /proxies` top-level aggregate must include `total`, `up`, `down`, `failure_rate`; there is no required `pending` summary count field

## Webhook Payload Shapes

- `alert.fired` payload: `{ event, alert_id, fired_at, failure_rate, total_proxies, failed_proxies, failed_proxy_ids, threshold, message }`
- `alert.resolved` payload: `{ event, alert_id, resolved_at }` — **only these three fields**; not the full alert object
- For Slack/Discord integrations, when delivering `alert.resolved`, look up the alert by `alert_id` to populate the required fields (e.g. `Fired At`, `Failure Rate`)

## Alert and Webhook Logic

- Alert fires when `failure_rate >= 0.20` AND no alert is currently `active`
- Alert resolves when `failure_rate < 0.20` AND an alert is currently `active`
- On resolution, mutate the existing alert object: set `resolved_at` and `status: "resolved"` — do NOT create a new object
- Webhook delivery: `POST` with `Content-Type: application/json`; retry indefinitely on `500/502/503/504`
- Track delivery state per (alert_id, event_type, webhook_id) — no duplicate successful deliveries
- Both `alert.fired` and `alert.resolved` must be delivered within 60 seconds of the state transition

## File Organization

- `src/routes/` — Express routers (healthConfig, proxies, alerts, webhooks, integrations, metrics)
- `src/services/monitor.ts` — setInterval loop, probe logic, alert engine
- `src/services/webhook.ts` — delivery function with retry; Slack/Discord payload builders
- `src/store/index.ts` — all in-memory state exported as a singleton
- `src/types/index.ts` — all TypeScript interfaces
- `src/utils/` — `proxyId.ts` (URL → ID), any other pure helpers
- `src/index.ts` — app entry: Express setup, router mounting, monitor start
