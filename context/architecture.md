# Architecture Context

## Stack

| Layer       | Technology              | Role                                                      |
| ----------- | ----------------------- | --------------------------------------------------------- |
| Runtime     | Node.js (LTS)           | Server runtime                                            |
| Language    | TypeScript (strict)     | Type safety across all modules                            |
| Framework   | Express.js              | HTTP routing and request/response handling                |
| HTTP Client | axios                   | Outbound proxy health-check probes                        |
| Storage     | In-memory (plain Maps)  | Proxy pool, alert archive, webhook registry, config       |
| Background  | setInterval             | Continuous monitoring loop driven by check_interval_seconds |
| Package Mgr | npm                     | Dependency management                                     |

## System Boundaries

- `src/routes/` — Express routers, one file per endpoint group; no business logic here
- `src/services/monitor.ts` — Background monitoring loop: probe logic, status transitions, alert engine
- `src/services/webhook.ts` — Webhook and integration delivery with retry on transient failures
- `src/store/index.ts` — All in-memory state as a single exported singleton
- `src/types/index.ts` — TypeScript interfaces: Proxy, Alert, Webhook, Integration, Config, Metrics
- `src/utils/` — proxyId extraction, timestamp helpers, Slack/Discord payload builders
- `src/index.ts` — Entry point: create Express app, mount routers, start monitor loop

## Storage Model

- **proxyPool** (`Map<string, ProxyState>`): keyed by proxy ID; holds id, url, status, last_checked_at, consecutive_failures, total_checks, history[]
- **alerts** (`Alert[]`): append-only archive of all Alert objects (active and resolved)
- **webhooks** (`Webhook[]`): registered webhook receivers `{ webhook_id, url }`
- **integrations** (`Integration[]`): registered Slack/Discord integrations `{ id, type, webhook_url, username, events[] }`
- **config** (`Config`): `{ check_interval_seconds, request_timeout_ms }` — mutable, applied immediately
- **metrics** (counters): `total_checks`, `webhook_deliveries` (pool size and alert counts are derived)

## Auth and Access Model

- No authentication or authorization — pure API service, all endpoints are public
- Evaluation is black-box HTTP only; no identity layer is required or needed

## Invariants

1. Background monitoring runs on `setInterval` driven by `config.check_interval_seconds` — never triggered by read endpoints
2. Proxy status transitions come exclusively from real HTTP probes to the actual proxy URL — never mocked, hardcoded, or cached
3. At most one alert is active at any time; a new breach while an alert is already active must not create a second active alert
4. `failed_proxy_ids` always equals the current set of proxies with `status: "down"`
5. `GET /proxies`, `GET /alerts`, and webhook payloads must agree on `failed_proxy_ids`, `total_proxies`, `failed_proxies`, and `threshold`
6. Replacing or clearing the proxy pool must not delete or modify existing alerts
7. `alert_id` is stable for the lifetime of an alert — it never changes after being minted
8. Exactly one successful webhook delivery per event per receiver — no duplicates even during a sustained breach
9. When `check_interval_seconds` changes via `POST /config`, the current interval must be **cleared and restarted** immediately with the new cadence — not applied on the next natural tick
10. During a re-breach, webhook events must be delivered **in order**: `alert.fired` (old alert), then `alert.resolved` (old alert), then `alert.fired` (new alert) — never out of sequence
11. For an **active** alert, `failed_proxy_ids` and `failed_proxies` count must be updated each monitor cycle to reflect the current set of down proxies. `total_proxies` is a **fire-time snapshot** and must not change after the alert is minted
