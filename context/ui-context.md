# UI Context

## Note

ProxyMaze is a **pure HTTP API service** — there is no frontend, no UI, and no browser interface.
This file is not applicable to this project.

The evaluation is entirely black-box HTTP API testing. All visual/UI concerns (themes, colors, typography, components, layouts) are **out of scope**. Do not add any frontend tooling, UI libraries, or static assets.

## Webhook / Integration Payload Colors (for reference)

These are used in Slack and Discord integration payloads — not in any UI.

| Event            | Slack color (hex) | Discord color (integer) |
| ---------------- | ----------------- | ----------------------- |
| `alert.fired`    | `#FF0000` (red)   | `16711680`              |
| `alert.resolved` | `#36A64F` (green) | `3581519`               |
