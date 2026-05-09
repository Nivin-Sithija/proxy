
5.1 What ProxyMaze Must Do
1. Accept runtime configuration for monitoring cadence and request timeout, and apply it
immediately.
2. Accept proxy URLs and monitor them continuously, in the background, on its own
schedule, not only when somebody asks.
```
3. Track every proxy as pending, up, or down, classified strictly from real HTTP probes.
```
4. Compute the pool failure rate as down
total .
5. Fire an alert the moment the failure rate reaches the threshold, and resolve that same
alert when the pool recovers below the threshold.
6. Deliver alert.fired and alert.resolved webhook events to registered receivers, in-
cluding under transient failures of the receiver.
7. Keep every endpoint and every webhook payload telling exactly the same story about
exactly the same monitoring state.
8. Speak Slack and Discord, so the people who actually run Torch Labs (the ones with
phones, not log readers) get a useful message instead of raw JSON.

ProxyMaze ' 26  The Torch Labs Challenge 8
6 Score Summary
Category Points
Service bootstrap and configuration 10
Proxy pool ingestion and background monitoring 45
Single failure behavior 30
Threshold breach alerts and webhook delivery 90
Alert resolution 20
Re-breach lifecycle integrity 30
Pool operations and observability 25
Core T otal 250
Slack integration (bonus) +10
Discord integration (bonus) +10
Maximum Score 270
Passing Score 186
P

ProxyMaze ' 26  The Torch Labs Challenge 9
7 Proxy Identifiers and Ground Rules
Proxy IDs must be deterministic and externally addressable . For a proxy URL whose
path ends in a final segment, that segment is the proxy id :
```
https://proxy-provider.example/proxy/px-101
```
↓
px-101
```
The same ID must appear consistently across POST /proxies , GET /proxies , GET /proxies/{id} ,
GET /proxies/{id}/history , the failed_proxy_ids field on alerts, and every webhook pay load that mentions a failing proxy.

All timestamps are ISO 8601 UTC , e.g. 2026-04-24T10:15:30Z . All request and response
bodies are JSON unless otherwise stated. The threshold for the pool failure rate is 0.20 .


---

PART TWO
The Operational Contract
Sachin slid a printed document across the table to the team, and across this document to you.
Thirteen endpoints. Each one a piece of the system that Hirusha had needed at 11:47 PM and
did not have. Each one will be exercised, in ways that are not announced in advance.
The chapters that follow define what ProxyMaze must do. Not how. The how is your job.

CHAPTER 01 GET /health
Proof of Life
Before you can monitor anything, prove that you exist.
Returns service health. Response 200 OK :
```
{
```
"status": "ok"
```
}
```
CHAPTER 02 POST /config
The Heartbeat
Set the pace. Every watchman has a frequency.
Sets the runtime monitoring configuration. The values must apply to all subsequent health
checks, immediately . Response 200 OK .
```
{
```
"check_interval_seconds": 15,
"request_timeout_ms": 3000
```
}
```
CHAPTER 03 GET /config
The Memory
Repeat back what you heard. Trust, but verify.
Returns the currently active runtime configuration. Response 200 OK , body matches the
most recently accepted POST /config .

---

CHAPTER 04 POST /proxies
Building the Pool
Load the targets. The watch begins the moment you accept them.
Loads proxy URLs into the monitoring pool.
Request:
```
{
```
"proxies": [
```
"https://proxy-provider.example/proxy/px-101",
"https://proxy-provider.example/proxy/px-102"
```
],
"replace": true
```
}
```
Rules:
 replace omitted or false : append the provided proxies to the current pool.
 replace: true : clear the current pool first, then load the provided proxies.
 Newly accepted proxies start as pending until their first check completes. They must
```
transition to up or down on their own, from real probes, without being asked.
```
 Replacing or clearing the pool must not delete previous alerts.
 Additional fields not listed above may appear in the request body. They must be ignored
cleanly: they must not cause the request to fail.
Response 201 Created :
```
{
```
"accepted": 2,
"proxies": [
```
{ "id": "px-101", "url": "...", "status": "pending" },
{ "id": "px-102", "url": "...", "status": "pending" }
```
]
```
}
```
CHAPTER 05 GET /proxies
The Watchtower
Survey the entire pool at a glance.
Returns the live pool summary and per-proxy state. Response 200 OK :
```
{
```
"total": 10,
"up": 7,
"down": 3,
"failure_rate": 0.3,
"proxies": [
```
{
```
"id": "px-101",
"url": "https://proxy-provider.example/proxy/px-101",
```
"status": "up",
"last_checked_at": "2026-04-24T10:15:30Z",
"consecutive_failures": 0
```
}
```
]
```
}
```
Each proxy entry must carry, at minimum: id , url , status , last_checked_at , consecutive_failures .
The values must reflect the latest background check, not a check freshly triggered by this request.
```
CHAPTER 06 GET /proxies/{id}
```
The Dossier
Every proxy has a story. This is where you read it.
Returns details for a single proxy. Return 404 Not Found for unknown IDs. Response 200
OK :
```
{
```
"id": "px-101",
```
"url": "https://proxy-provider.example/proxy/px-101",
```
"status": "up",
"last_checked_at": "2026-04-24T10:15:30Z",
"consecutive_failures": 0,
"total_checks": 12,
"uptime_percentage": 91.7,
"history": [
```
{ "checked_at": "2026-04-24T10:15:30Z", "status": "up" }
```
]
```
}
The full set of required fields is the five from GET /proxies , plus total_checks , uptime_percentage ,
and history .

CHAPTER 07 GET /proxies/{id}/history
```
The Chronicle
The paper trail that proves what happened, and when.
Returns the check history for a single proxy. The response body must be a JSON array .
Return 404 Not Found for unknown IDs. Response 200 OK :
[
```
{ "checked_at": "2026-04-24T10:15:30Z", "status": "up" },
{ "checked_at": "2026-04-24T10:16:00Z", "status": "down" }
```
]


---

CHAPTER 08 DELETE /proxies
The Graveyard
Clear the board. History survives the purge.
Clears the current proxy pool. Response: 204 No Content .
 The proxy pool becomes empty.
 Existing alerts must remain accessible through GET /alerts .
 Alert history must not be deleted.
CHAPTER 09 GET /alerts
The Alert Archive
Every crisis, recorded. Active and resolved, nothing forgotten.
Returns all alerts, both active and resolved. Response 200 OK , body is a JSON array:
[
```
{
```
"alert_id": "alert-a1b2c3",
"status": "active",
"failure_rate": 0.3,
"total_proxies": 10,
"failed_proxies": 3,
"failed_proxy_ids": ["px-103", "px-104", "px-105"],
"threshold": 0.2,
"fired_at": "2026-04-24T10:20:00Z",
"resolved_at": null,
"message": "Proxy pool failure rate exceeded threshold"
```
}
```
]
7.0.1 Alert object: required fields
 alert_id : non-empty, stable for the lifetime of the alert. A new alert_id is minted on
every fresh breach.
 status : "active" while the breach holds, "resolved" after recovery.
 failure_rate : the rate that justified the alert ( ≥ 0.20).
 total_proxies : the size of the pool at fire time.
 failed_proxies : count of proxies currently down .
 failed_proxy_ids : IDs of the proxies currently down .
 threshold : 0.2 .
 fired_at : ISO 8601 UTC, the moment the breach began.
 resolved_at : ISO 8601 UTC once resolved, otherwise null .

---


 message : a short, non-empty human-readable summary.
Alert lifecycle. An alert is a lifecycle, not a counter. At most one alert is active at any
time. While the breach continues, that single alert and its single alert_id must persist:
no second active alert may appear, no matter how long the breach lasts. After resolution,
a fresh breach mints a brand-new alert_id ; the previously resolved alert remains in the
archive unchanged.
CHAPTER 10 POST /webhooks
The Messenger
When the alarm fires, somebody gets woken up.
Registers a URL to receive alert webhook notifications. The request body is a JSON object.
The url field is required; additional fields may be present and must be accepted (and
ignored) without error .
Request example:
```
{
"url": "https://receiver.example/proxywatch-webhook"
}
```
Response 201 Created :
```
{
```
"webhook_id": "wh-123",
```
"url": "https://receiver.example/proxywatch-webhook"
}
```
7.0.2 alert.fired payload
```
{
```
"event": "alert.fired",
"alert_id": "alert-a1b2c3",
"fired_at": "2026-04-24T10:20:00Z",
"failure_rate": 0.3,
"total_proxies": 10,
"failed_proxies": 3,
"failed_proxy_ids": ["px-103", "px-104", "px-105"],
"threshold": 0.2,
"message": "Proxy pool failure rate exceeded threshold"
```
}
```
7.0.3 alert.resolved payload
```
{
```
"event": "alert.resolved",
"alert_id": "alert-a1b2c3",
"resolved_at": "2026-04-24T10:30:00Z"
```
}

7.0.4 Delivery requirements
 Send each event with header Content-Type: application/json .
 Deliver each event to every registered receiver within 60 seconds of the underlying state
transition.
 If the receiver responds with a transient failure ( 500 , 502 , 503 , or 504 ), retry until the
delivery succeeds.
 For each state transition, exactly one successful delivery must reach the receiver. No
duplicates, even if the breach persists for an extended period.
CHAPTER 11 POST /integrations
The Integration Layer
Speak the language of the team. Slack for ops. Discord for engineering.
Registers a Slack or Discord formatted alert integration. Response: 200 OK or 201 Created .
Detailed payload requirements appear in Part F our: Bonus Integrations .
Slack request:
```
{
```
"type": "slack",
```
"webhook_url": "https://receiver.example/slack",
```
"username": "ProxyWatch",
"events": ["alert.fired", "alert.resolved"]
```
}
```
Discord request:
```
{
```
"type": "discord",
```
"webhook_url": "https://receiver.example/discord",
```
"username": "ProxyWatch",
"events": ["alert.fired", "alert.resolved"]
```
}
```
CHAPTER 12 GET /metrics
The Control Room
What gets measured, gets managed.
Returns operational monitoring data. The response body must be valid, non-empty JSON.
Response 200 OK :
```
{
```
"total_checks": 120,
"current_pool_size": 10,
"active_alerts": 1,
"total_alerts": 3,
"webhook_deliveries": 4
```
}
```

---

PART THREE
The Laws of ProxyMaze
Every system has rules. These are not suggestions. They are the behavioural constraints that
determine whether ProxyMaze actually solves the problem Sachin wrote on the whiteboard.




---


8 Behavioral Rules
▶ Monitoring runs continuously , in the background , on the cadence set by
check_interval_seconds . A service that only checks proxies when a read endpoint
is called does not satisfy the requirement.
```
▶ Proxy status is derived from real HTTP probes to the submitted proxy URLs,
never from mocked, hardcoded, or cached data.
```
▶ A 2xx response received within request_timeout_ms ⇒ up .
▶ A timeout, connection failure, connection refusal, or any 5xx response ⇒ down .
Both timeout-style failures and 5xx-style failures must classify the proxy as down;
both must appear in failed_proxy_ids during a breach.
▶ The alert threshold is 0.20 . The alert fires when the failure rate is ≥ 0.20 and resolves
when the failure rate drops below 0.20 .
▶ Only one alert is active at a time. A continuous breach must not produce duplicate
active alerts and must not produce duplicate successful alert.fired deliveries to a
registered receiver.
▶ After an alert resolves, a fresh breach creates a new alert with a brand-new
alert_id . The previously resolved alert stays in the archive.
▶ For each transition, the webhook events must be observable in order: alert.fired
for the prior alert, then alert.resolved for the prior alert, then alert.fired for
the new alert.
▶ failed_proxy_ids must always equal the set of proxies currently classified as down .
▶ GET /proxies , GET /alerts , and any webhook payload describing an active breach
must agree exactly on the failed proxy set, on total_proxies , on failed_proxies ,
and on threshold .
▶ All request bodies that contain a JSON object must accept unknown fields without
error. Reject only on genuinely malformed input.
▶ Sample proxy URLs, IDs, orderings, timings, and failure modes used during evalua-
```
tion may differ from any examples in this document. The contract is what matters,
```
not the specific examples.
8.1 Alert Lifecycle
Normal Active Alert Resolved New Alert
rate ≥ 0.20 rate < 0.20 rate ≥ 0.20



---

PART FOUR
Bonus Integrations
ProxyMaze's core works without these. But the people who actually run Torch Labs (Hirusha,
```
the customer success team, the engineers in the #noc channel) live in Slack and Discord. A
```
system that speaks their language gets used. One that doesn 't gets ignored, no matter how well
it works underneath.

BONUS INTEGRA TION 01 Slack | +10 pts
SLACK FORMA TTED ALER TS
On every alert.fired (and alert.resolved ) event, POST a Slack-style payload to the
registered webhook_url , with Content-Type: application/json . The payload must
contain:
 username : non-empty string.
 text : non-empty string summarising the event.
```
 attachments[0].color : a hex string of the form "#RRGGBB" .
 attachments[0].fields : array of {title, value} entries. The title s collectively
```
must include (case-insensitive substring match): Alert ID , Failure Rate , Failed Prox-
ies , Threshold , Failed IDs , and Fired At .
 attachments[0].footer : non-empty string.
 attachments[0].ts : a Unix epoch timestamp expressed as an integer (number of
whole seconds; not a float and not a string).
The Slack payload must be delivered to the registered Slack webhook URL within 60
seconds of the underlying alert event.

BONUS INTEGRA TION 02 Discord | +10 pts
DISCORD FORMA TTED ALER TS
On every alert event, POST a Discord-style payload to the registered webhook_url , with
Content-Type: application/json . The payload must contain:
 embeds[0].title : non-empty string.
 embeds[0].description : non-empty string summarising the event.
 embeds[0].color : an integer in the range 0 to 16777215 inclusive.
```
 embeds[0].fields : array of {name, value} entries. The name s collectively must
```
include (case-insensitive substring match): Alert ID , Failure Rate , Failed Proxies ,
Threshold , and Failed IDs .
 embeds[0].footer.text : non-empty string.
The Discord payload must be delivered to the registered Discord webhook URL within
60 seconds of the underlying alert event.
Good luck.

