#!/usr/bin/env bash
# Phase 8 Slack/Discord late-registration verification
# Spins up a tiny mock server and capture server, then runs the scenario

set -e
API="http://localhost:3000"
MOCK_PORT=4100
CAP_PORT=4101

echo "=== Phase 8 Verification ==="

# ── 1. Start mock proxy server (3 down, 7 up) ─────────────────────────────────
node - <<'EOF' &
const http = require('http');
http.createServer((req, res) => {
  const seg = req.url.split('/').pop();
  const n = parseInt(seg.replace('px-',''), 10);
  // px-001, px-002, px-003 → 500 (down); rest → 200 (up)
  res.writeHead(n <= 3 ? 500 : 200);
  res.end(n <= 3 ? 'error' : 'ok');
}).listen(4100, () => process.stderr.write('[mock] listening :4100\n'));
EOF
MOCK_PID=$!

# ── 2. Start capture server – records all POSTs ────────────────────────────────
node - <<'EOF' &
const http = require('http');
const received = [];
http.createServer((req, res) => {
  if (req.method === 'POST') {
    let body = '';
    req.on('data', d => body += d);
    req.on('end', () => {
      received.push({ path: req.url, body: JSON.parse(body) });
      process.stderr.write(`[capture] POST ${req.url} → event=${JSON.parse(body).event ?? '(integration)'}\n`);
      res.writeHead(200); res.end('ok');
    });
  } else if (req.method === 'GET' && req.url === '/dump') {
    res.writeHead(200, {'Content-Type':'application/json'});
    res.end(JSON.stringify(received, null, 2));
  } else { res.writeHead(404); res.end(); }
}).listen(4101, () => process.stderr.write('[capture] listening :4101\n'));
EOF
CAP_PID=$!

cleanup() { kill $MOCK_PID $CAP_PID 2>/dev/null; }
trap cleanup EXIT

sleep 1

echo ""
echo "── Step 1: Configure (5s interval) ──────────────────────────────"
curl -s -X POST $API/config -H 'Content-Type: application/json' \
  -d '{"check_interval_seconds":5,"request_timeout_ms":3000}' | python3 -m json.tool

echo ""
echo "── Step 2: Register plain webhook ───────────────────────────────"
curl -s -X POST $API/webhooks -H 'Content-Type: application/json' \
  -d "{\"url\":\"http://localhost:$CAP_PORT/webhook\"}" | python3 -m json.tool

echo ""
echo "── Step 3: Add 10 proxies (px-001..003 = down, rest = up) ───────"
PROXIES=$(python3 -c "
import json
urls = [f'http://localhost:$MOCK_PORT/proxy/px-{i:03d}' for i in range(1,11)]
print(json.dumps({'proxies': urls, 'replace': True}))
")
curl -s -X POST $API/proxies -H 'Content-Type: application/json' -d "$PROXIES" \
  | python3 -c "import sys,json; d=json.load(sys.stdin); print(f'accepted={d[\"accepted\"]}')"

echo ""
echo "── Wait 12s for alert.fired to be delivered to wh-1 ─────────────"
sleep 12

echo ""
echo "── Step 4: Register Slack + Discord AFTER breach ────────────────"
curl -s -X POST $API/integrations -H 'Content-Type: application/json' \
  -d "{\"type\":\"slack\",\"webhook_url\":\"http://localhost:$CAP_PORT/slack\",\"username\":\"ProxyWatch\",\"events\":[\"alert.fired\",\"alert.resolved\"]}" \
  | python3 -c "import sys,json; d=json.load(sys.stdin); print(f'slack integration: {d[\"id\"]}')"
curl -s -X POST $API/integrations -H 'Content-Type: application/json' \
  -d "{\"type\":\"discord\",\"webhook_url\":\"http://localhost:$CAP_PORT/discord\",\"username\":\"ProxyWatch\",\"events\":[\"alert.fired\",\"alert.resolved\"]}" \
  | python3 -c "import sys,json; d=json.load(sys.stdin); print(f'discord integration: {d[\"id\"]}')"

echo ""
echo "── Wait 8s for next monitor cycle to deliver to Slack/Discord ───"
sleep 8

echo ""
echo "── Step 5: Captured payloads ─────────────────────────────────────"
curl -s http://localhost:$CAP_PORT/dump | python3 -c "
import sys, json
data = json.load(sys.stdin)
print(f'Total POSTs received: {len(data)}')
for i, item in enumerate(data):
    body = item['body']
    print(f'  [{i+1}] path={item[\"path\"]}  event={body.get(\"event\", \"N/A\")}')
    if 'blocks' in body or 'attachments' in body:
        print(f'       → Slack payload (has attachments/blocks)')
    if 'embeds' in body:
        print(f'       → Discord payload (has embeds)')
    if 'alert_id' in body:
        print(f'       → alert_id={body[\"alert_id\"]}')
"

echo ""
echo "── Step 6: Current alert state ───────────────────────────────────"
curl -s $API/alerts | python3 -c "
import sys, json
alerts = json.load(sys.stdin)
for a in alerts:
    print(f'  alert_id={a[\"alert_id\"]} status={a[\"status\"]} failed_proxies={a[\"failed_proxies\"]}')
"
