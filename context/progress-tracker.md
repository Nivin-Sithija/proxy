# Progress Tracker

Update this file after every meaningful implementation change.

## Current Phase

- Implementation complete — all 13 endpoints built, tested, and passing build.

## Current Goal

- Deploy to DigitalOcean and submit for evaluation.

## Completed

- **Project skeleton** — `package.json`, `tsconfig.json`, `Dockerfile`, `.dockerignore`, `.gitignore`
- **Ch.01** — `GET /health`
- **Ch.02–03** — `POST /config`, `GET /config` (interval restarts immediately on change)
- **Ch.04–05** — `POST /proxies`, `GET /proxies` + background `setInterval` monitor loop
- **Ch.06–07** — `GET /proxies/{id}` (with `uptime_percentage`), `GET /proxies/{id}/history`
- **Ch.08** — `DELETE /proxies` (204, alerts preserved)
- **Ch.09 + alert engine** — `GET /alerts` + fire/resolve logic in monitor loop, at-most-one active alert invariant
- **Ch.10** — `POST /webhooks` + delivery with retry on 500/502/503/504, dedup via `deliveredEvents` Set
- **Ch.11** — `POST /integrations` + Slack and Discord payload builders (bonus +20 pts)
- **Ch.12** — `GET /metrics`
- **Smoke tested** — all endpoints verified locally; monitor loop, alert fire/resolve, and history all confirmed working.

## In Progress

- None.

## Next Up

1. Deploy to DigitalOcean (App Platform or Droplet + Docker)
2. Submit for evaluation

## Open Questions

- None — all requirements are fully specified in `ProxyMaze26_Challenge.md`.

## Architecture Decisions

- **In-memory only**: No database. All state (proxy pool, alerts, webhooks, config) lives in process memory. Persistence is not required by the spec.
- **Node.js + Express + TypeScript**: Simplest, most familiar stack for a pure HTTP API. No ORM, no migrations, no framework overhead.
- **setInterval for monitor loop**: Single-process, correct for in-memory monitoring. Interval is cleared and restarted when `check_interval_seconds` changes via `POST /config`.
- **axios for probes**: Handles timeouts cleanly via `timeout` config; throws on connection errors and 5xx (with `validateStatus`).
- **Webhook retry via recursive setTimeout**: No external queue needed; retries on 500/502/503/504 until success.
- **Delivery deduplication via Set**: Track delivered `(alert_id, event, webhook_id)` tuples to prevent duplicate successful deliveries.

## Session Notes

- Evaluation is purely black-box HTTP — no UI, no auth, no persistence required.
- `threshold` is hardcoded at `0.20` — never configurable.
- Proxy ID = final path segment of proxy URL (e.g. `px-101` from `.../proxy/px-101`).
- All timestamps must be ISO 8601 UTC (`new Date().toISOString()`).
- `failure_rate = down / total` where `total` = all proxies in the pool (up + down + pending). This is confirmed by the spec example: `failure_rate: 0.3 = down(3) / total(10)`. Pending proxies count toward the denominator but never toward `down`.
