# ProxyMaze

> Built for **ProxyMaze '26** — The Real-Time Proxy Intelligence Challenge by [Torch Labs Sri Lanka](https://torchproxies.com). Scored **270/270** (250 core + 20 bonus).

Real-time proxy pool monitoring API built with Node.js, Express, and TypeScript.

## Stack

- **Runtime:** Node.js 20 + TypeScript (strict)
- **Framework:** Express.js
- **HTTP client:** axios
- **Storage:** In-memory (Maps, arrays)

## Features

- Background polling of proxy endpoints at configurable intervals
- Automatic alerting when failure rate exceeds 20% threshold
- Webhook delivery with retry on transient 5xx errors (exactly-once semantics)
- Slack and Discord integration payloads
- 13 REST endpoints — no database, no UI

## Project Structure

```
src/
├── index.ts              # App entry point
├── store/index.ts        # In-memory store singleton
├── types/index.ts        # TypeScript interfaces
├── utils/proxyId.ts      # Proxy ID extraction from URL
├── services/
│   ├── monitor.ts        # Background polling + alert engine
│   └── webhook.ts        # Webhook delivery + Slack/Discord payloads
└── routes/
    ├── healthConfig.ts   # GET /health, POST|GET /config
    ├── proxies.ts        # POST|GET|DELETE /proxies, GET /proxies/:id
    ├── alerts.ts         # GET /alerts
    ├── webhooks.ts       # POST /webhooks
    ├── integrations.ts   # POST /integrations
    └── metrics.ts        # GET /metrics
```

## Running

```bash
npm install
npm run build
npm start        # production
npm run dev      # ts-node watch
```

Environment variable `PORT` defaults to `3000`.
