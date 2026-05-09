# Progress Tracker

Update this file after every meaningful implementation change.

## Current Phase

- Not started

## Current Goal

- Set up project skeleton: `package.json`, `tsconfig.json`, `src/index.ts`, `src/store`, `src/types`

## Completed

- None yet.

## In Progress

- None yet.

## Next Up

1. **Project skeleton** — `package.json` (Express, axios, TypeScript, ts-node), `tsconfig.json`, `src/index.ts`, `src/store/index.ts`, `src/types/index.ts`
2. **Ch.01–03** — `GET /health`, `POST /config`, `GET /config` (10 pts)
3. **Ch.04–05** — `POST /proxies`, `GET /proxies` + background monitor loop (45 + 30 pts)
4. **Ch.06–07** — `GET /proxies/{id}`, `GET /proxies/{id}/history` (part of pool observability)
5. **Ch.08** — `DELETE /proxies` (4 pts, trivial)
6. **Ch.09 + alert engine** — `GET /alerts` + alert fire/resolve logic inside monitor loop (90 + 20 pts)
7. **Ch.10** — `POST /webhooks` + webhook delivery with retry (part of alert score)
8. **Ch.11** — `POST /integrations` + Slack and Discord payloads (bonus +20 pts)
9. **Ch.12** — `GET /metrics` (part of observability score)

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
- Passing score is 186/270. Maximum is 270 (250 core + 20 bonus Slack/Discord).
- `threshold` is hardcoded at `0.20` — never configurable.
- Proxy ID = final path segment of proxy URL (e.g. `px-101` from `.../proxy/px-101`).
- All timestamps must be ISO 8601 UTC (`new Date().toISOString()`).
- `pending` proxies must NOT count as `down` in the failure_rate calculation.
  - `failure_rate = down / (up + down)` — pending proxies are excluded from the denominator per spec intent ("classified strictly from real HTTP probes").
  - **Clarification needed**: Re-read spec. Spec says `failure_rate = down / total`. Confirm whether `total` includes pending proxies. Safest interpretation: total = all proxies in pool including pending.
