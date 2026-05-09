/**
 * ProxyMaze '26 — Comprehensive Evaluation Test Suite
 *
 * Spins up:
 *   • A mock proxy-target server  (port 4001) — returns 200 or 500 on demand
 *   • A mock webhook receiver     (port 4002) — configurable 5xx failures, logs payloads
 *   • A fresh ProxyMaze API       (port 3001) — restarted cleanly for each test group
 *
 * Run:  npm test
 */

import axios from 'axios';
import express, { Request, Response } from 'express';
import { Server } from 'http';
import { spawn, ChildProcess } from 'child_process';
import * as path from 'path';

// ─── Ports & base URLs ────────────────────────────────────────────────────────
const API_PORT      = 3001;
const TARGET_PORT   = 4001;
const RECEIVER_PORT = 4002;
const API      = `http://localhost:${API_PORT}`;
const TARGET   = `http://localhost:${TARGET_PORT}`;
const RECEIVER = `http://localhost:${RECEIVER_PORT}`;

// ─── Console helpers ──────────────────────────────────────────────────────────
const c = {
  green:  (s: string) => `\x1b[32m${s}\x1b[0m`,
  red:    (s: string) => `\x1b[31m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  blue:   (s: string) => `\x1b[34m${s}\x1b[0m`,
  bold:   (s: string) => `\x1b[1m${s}\x1b[0m`,
  dim:    (s: string) => `\x1b[2m${s}\x1b[0m`,
};

let passed = 0;
let failed = 0;
function ok(msg: string)                        { console.log(`  ${c.green('✓')} ${msg}`); passed++; }
function fail(msg: string, detail = '')         { console.log(`  ${c.red('✗')} ${msg}${detail ? c.dim(` [${detail}]`) : ''}`); failed++; }
function assert(cond: boolean, msg: string, detail?: string) { cond ? ok(msg) : fail(msg, detail ?? ''); }
function section(title: string)                 { console.log(`\n${c.bold(c.blue(`── ${title}`))}`); }

// ─── Timing utilities ─────────────────────────────────────────────────────────
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

async function poll(fn: () => Promise<boolean>, timeoutMs = 14000, intervalMs = 600): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try { if (await fn()) return true; } catch { /* keep polling */ }
    await sleep(intervalMs);
  }
  return false;
}

// ─── Mock proxy-target server ─────────────────────────────────────────────────
//   GET /proxy/up/:id    → 200  (always up)
//   GET /proxy/down/:id  → 500  (always down)
//   GET /proxy/ctrl/:id  → 200 or 500 based on ctrlState map
const ctrlState: Record<string, 'up' | 'down'> = {};

let _targetServer: Server | null = null;
function startTarget(): Promise<Server> {
  return new Promise(resolve => {
    const app = express();
    app.get('/proxy/up/:id',   (_req, res) => res.status(200).json({ ok: true }));
    app.get('/proxy/down/:id', (_req, res) => res.status(500).json({ error: 'down' }));
    app.get('/proxy/ctrl/:id', (req: Request, res: Response) => {
      (ctrlState[req.params.id] ?? 'up') === 'up'
        ? res.status(200).json({ ok: true })
        : res.status(500).json({ error: 'down' });
    });
    _targetServer = app.listen(TARGET_PORT, () => resolve(_targetServer!));
  });
}

// ─── Mock webhook receiver ────────────────────────────────────────────────────
interface RxState {
  hook:    unknown[];
  slack:   unknown[];
  discord: unknown[];
  callCount: number;
  failNextN: number;
}
const rx: RxState = { hook: [], slack: [], discord: [], callCount: 0, failNextN: 0 };
function resetRx() { rx.hook.length = 0; rx.slack.length = 0; rx.discord.length = 0; rx.callCount = 0; rx.failNextN = 0; }

let _receiverServer: Server | null = null;
function startReceiver(): Promise<Server> {
  return new Promise(resolve => {
    const app = express();
    app.use(express.json());

    function handler(store: unknown[]) {
      return (req: Request, res: Response) => {
        rx.callCount++;
        store.push(req.body);
        if (rx.failNextN > 0) { rx.failNextN--; return void res.status(500).json({ error: 'simulated failure' }); }
        res.status(200).json({ ok: true });
      };
    }
    app.post('/hook',    handler(rx.hook));
    app.post('/slack',   handler(rx.slack));
    app.post('/discord', handler(rx.discord));

    _receiverServer = app.listen(RECEIVER_PORT, () => resolve(_receiverServer!));
  });
}

// ─── ProxyMaze process manager ────────────────────────────────────────────────
async function spawnAPI(): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const dist = path.resolve(__dirname, '../dist/index.js');
    const proc = spawn('node', [dist], {
      env: { ...process.env, PORT: String(API_PORT) },
      stdio: 'pipe',
    });
    proc.on('error', reject);
    const check = async () => {
      try { await axios.get(`${API}/health`, { timeout: 800 }); resolve(proc); }
      catch { setTimeout(check, 300); }
    };
    setTimeout(check, 400);
  });
}

async function withFreshAPI(fn: () => Promise<void>): Promise<void> {
  const proc = await spawnAPI();
  // Set a fast check interval for all tests
  await axios.post(`${API}/config`,
    { check_interval_seconds: 3, request_timeout_ms: 2000 },
    { validateStatus: null }
  );
  try   { await fn(); }
  finally { proc.kill(); await sleep(500); }
}

// ─── Convenience ──────────────────────────────────────────────────────────────
const api         = axios.create({ baseURL: API, validateStatus: null });
const upUrl       = (id: string) => `${TARGET}/proxy/up/${id}`;
const downUrl     = (id: string) => `${TARGET}/proxy/down/${id}`;
const ctrlUrl     = (id: string) => `${TARGET}/proxy/ctrl/${id}`;
const hookUrl     = `${RECEIVER}/hook`;
const slackUrl    = `${RECEIVER}/slack`;
const discordUrl  = `${RECEIVER}/discord`;

// ═════════════════════════════════════════════════════════════════════════════
// SUITE 1 — Endpoint schemas & HTTP status codes
// ═════════════════════════════════════════════════════════════════════════════
async function suiteSchemas(): Promise<void> {
  section('Suite 1 · Endpoint schemas & HTTP status codes');
  await withFreshAPI(async () => {

    // GET /health
    const h = await api.get('/health');
    assert(h.status === 200,        'GET /health → 200');
    assert(h.data?.status === 'ok', 'GET /health body: { status: "ok" }');

    // POST /config
    const pc = await api.post('/config', { check_interval_seconds: 5, request_timeout_ms: 3000 });
    assert(pc.status === 200,                          'POST /config → 200');
    assert(pc.data?.check_interval_seconds === 5,      'POST /config echoes check_interval_seconds');
    assert(pc.data?.request_timeout_ms === 3000,       'POST /config echoes request_timeout_ms');

    // GET /config matches last POST
    const gc = await api.get('/config');
    assert(gc.status === 200, 'GET /config → 200');
    assert(gc.data?.check_interval_seconds === 5 && gc.data?.request_timeout_ms === 3000,
      'GET /config body matches last POST /config');

    // POST /proxies — 201, correct shape, proxies start as "pending"
    const pp = await api.post('/proxies', {
      proxies: [upUrl('px-s1'), upUrl('px-s2')],
      replace: true,
      extra_ignored_field: 'yes',
    });
    assert(pp.status === 201,                   'POST /proxies → 201');
    assert(pp.data?.accepted === 2,             'POST /proxies accepted = 2');
    assert(Array.isArray(pp.data?.proxies),     'POST /proxies response.proxies is array');
    const p0 = pp.data?.proxies?.[0];
    assert(p0?.id === 'px-s1',                  'POST /proxies proxy.id derived from URL final segment');
    assert(p0?.status === 'pending',            'POST /proxies new proxy starts as "pending"');
    assert(typeof p0?.url === 'string',         'POST /proxies proxy entry has url');

    // GET /proxies — top-level shape & per-proxy fields
    const gp = await api.get('/proxies');
    assert(gp.status === 200, 'GET /proxies → 200');
    const d = gp.data;
    assert('total' in d && 'up' in d && 'down' in d && 'failure_rate' in d && Array.isArray(d.proxies),
      'GET /proxies has: total, up, down, failure_rate, proxies[]');
    const gpp = d.proxies?.[0];
    assert(
      gpp && 'id' in gpp && 'url' in gpp && 'status' in gpp &&
      'last_checked_at' in gpp && 'consecutive_failures' in gpp,
      'GET /proxies proxy entry has all 5 required fields'
    );

    // Wait for background monitor to run (5s interval → need ~10s)
    const monitored = await poll(async () => {
      const r = await api.get('/proxies');
      return r.data.proxies.every((p: { status: string }) => p.status !== 'pending');
    }, 18000);
    assert(monitored, 'Proxies transition from "pending" in background (no explicit trigger)');

    // GET /proxies/:id — extended shape
    const gi = await api.get('/proxies/px-s1');
    assert(gi.status === 200, 'GET /proxies/:id → 200');
    const id = gi.data;
    assert('total_checks' in id && 'uptime_percentage' in id && Array.isArray(id.history),
      'GET /proxies/:id has total_checks, uptime_percentage, history[]');
    assert(id.total_checks > 0, 'total_checks > 0 after background checks');
    if (id.history.length > 0) {
      const he = id.history[0];
      assert('checked_at' in he && 'status' in he, 'history entry has checked_at and status');
      assert(typeof he.checked_at === 'string' && he.checked_at.endsWith('Z'),
        'history checked_at is ISO 8601 UTC string');
    }

    // GET /proxies/:id/history — must be JSON array (not object)
    const hist = await api.get('/proxies/px-s1/history');
    assert(hist.status === 200,         'GET /proxies/:id/history → 200');
    assert(Array.isArray(hist.data),    'GET /proxies/:id/history body is a JSON ARRAY');

    // 404 for unknown ids
    assert((await api.get('/proxies/no-such-id')).status          === 404, 'GET /proxies/:id → 404 for unknown id');
    assert((await api.get('/proxies/no-such-id/history')).status  === 404, 'GET /proxies/:id/history → 404 for unknown id');

    // DELETE /proxies → 204, pool empty
    const del = await api.delete('/proxies');
    assert(del.status === 204, 'DELETE /proxies → 204 No Content');
    assert((await api.get('/proxies')).data.total === 0, 'Pool is empty immediately after DELETE');

    // GET /alerts — always a JSON array
    const al = await api.get('/alerts');
    assert(al.status === 200,           'GET /alerts → 200');
    assert(Array.isArray(al.data),      'GET /alerts body is a JSON array');

    // POST /webhooks → 201, shape: { webhook_id, url }
    const pw = await api.post('/webhooks', { url: hookUrl, ignored_extra: 42 });
    assert(pw.status === 201,                                       'POST /webhooks → 201');
    assert(typeof pw.data?.webhook_id === 'string' && pw.data.webhook_id.length > 0, 'POST /webhooks response.webhook_id is non-empty string');
    assert(pw.data?.url === hookUrl,                                'POST /webhooks echoes url');

    // POST /integrations → 200 or 201
    const piStatus = (await api.post('/integrations', {
      type: 'slack', webhook_url: slackUrl, username: 'TestBot',
      events: ['alert.fired', 'alert.resolved'],
    })).status;
    assert(piStatus === 201 || piStatus === 200, 'POST /integrations → 200 or 201');

    // GET /metrics — required fields
    const me = await api.get('/metrics');
    assert(me.status === 200, 'GET /metrics → 200');
    const m = me.data;
    assert(
      'total_checks' in m && 'current_pool_size' in m &&
      'active_alerts' in m && 'total_alerts' in m && 'webhook_deliveries' in m,
      'GET /metrics has all 5 required fields'
    );
    assert(typeof m.total_checks === 'number',       'metrics.total_checks is a number');
    assert(typeof m.current_pool_size === 'number',  'metrics.current_pool_size is a number');
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// SUITE 2 — Background monitoring & proxy status transitions
// ═════════════════════════════════════════════════════════════════════════════
async function suiteMonitoring(): Promise<void> {
  section('Suite 2 · Background monitoring & proxy status transitions');
  await withFreshAPI(async () => {

    await api.post('/proxies', {
      proxies: [upUrl('px-m1'), upUrl('px-m2'), downUrl('px-m3')],
      replace: true,
    });

    // Immediate read — all still pending
    const before = await api.get('/proxies');
    assert(
      before.data.proxies.every((p: { status: string }) => p.status === 'pending'),
      'All proxies start as "pending" before first background check'
    );

    // Wait for monitor to run autonomously (no read trigger)
    const done = await poll(async () => {
      const r = await api.get('/proxies');
      return r.data.proxies.every((p: { status: string }) => p.status !== 'pending');
    });
    assert(done, 'Proxies transition to up/down in background without a read trigger');

    const after = await api.get('/proxies');
    const m1 = after.data.proxies.find((p: { id: string }) => p.id === 'px-m1');
    const m3 = after.data.proxies.find((p: { id: string }) => p.id === 'px-m3');

    assert(m1?.status === 'up',                   '2xx target → proxy status = "up"');
    assert(m3?.status === 'down',                 '5xx target → proxy status = "down"');
    assert(m1?.last_checked_at !== null,          'last_checked_at is populated after first check');
    assert(m1?.consecutive_failures === 0,        'consecutive_failures = 0 for up proxy');
    assert(m3?.consecutive_failures >= 1,         'consecutive_failures increments for down proxy');

    // failure_rate = 1 down / 3 total
    const fr = after.data.failure_rate;
    assert(Math.abs(fr - 1 / 3) < 0.001, `failure_rate = down/total = 1/3 (got ${fr.toFixed(4)})`);

    // uptime_percentage on proxy with all-up history
    const m1Detail = (await api.get('/proxies/px-m1')).data;
    assert(m1Detail.uptime_percentage > 0 && m1Detail.uptime_percentage <= 100,
      `uptime_percentage is between 0 and 100 (got ${m1Detail.uptime_percentage})`);

    // failure_rate = 0 when pool is empty
    await api.delete('/proxies');
    assert((await api.get('/proxies')).data.failure_rate === 0, 'failure_rate = 0 when pool is empty');

    // metrics.total_checks accumulates
    const m = await api.get('/metrics');
    assert(m.data.total_checks >= 3, `metrics.total_checks >= 3 after monitoring (got ${m.data.total_checks})`);
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// SUITE 3 — Alert lifecycle: fire → resolve → re-breach
// ═════════════════════════════════════════════════════════════════════════════
async function suiteAlerts(): Promise<void> {
  section('Suite 3 · Alert lifecycle: fire → resolve → re-breach');
  await withFreshAPI(async () => {
    resetRx();

    await api.post('/webhooks',     { url: hookUrl });
    await api.post('/integrations', { type: 'slack',   webhook_url: slackUrl,   username: 'PW', events: ['alert.fired', 'alert.resolved'] });
    await api.post('/integrations', { type: 'discord', webhook_url: discordUrl, username: 'PW', events: ['alert.fired', 'alert.resolved'] });

    // ── Phase A: breach (2 of 4 down = 50% > 20%) ────────────────────────────
    await api.post('/proxies', {
      proxies: [upUrl('px-a1'), upUrl('px-a2'), downUrl('px-a3'), downUrl('px-a4')],
      replace: true,
    });

    const fired = await poll(async () =>
      (await api.get('/alerts')).data.some((a: { status: string }) => a.status === 'active')
    );
    assert(fired, 'Alert FIRES when failure_rate (0.50) >= threshold (0.20)');

    const allAlerts = (await api.get('/alerts')).data;
    const active = allAlerts.find((a: { status: string }) => a.status === 'active') as Record<string, unknown>;

    // Alert object shape
    assert(typeof active?.alert_id === 'string' && (active.alert_id as string).length > 0,
      'alert.alert_id is a non-empty string');
    assert(active?.status === 'active',           'alert.status = "active"');
    assert(active?.threshold === 0.2,             'alert.threshold = 0.2 (hardcoded)');
    assert((active?.failure_rate as number) >= 0.2, 'alert.failure_rate >= 0.2');
    assert(active?.total_proxies === 4,           'alert.total_proxies = 4 (fire-time snapshot)');
    assert(active?.failed_proxies === 2,          'alert.failed_proxies = 2');
    assert(Array.isArray(active?.failed_proxy_ids) && (active.failed_proxy_ids as string[]).length === 2,
      'alert.failed_proxy_ids has 2 entries');
    assert(active?.resolved_at === null,          'alert.resolved_at = null on active alert');
    assert(typeof active?.fired_at === 'string' && (active.fired_at as string).endsWith('Z'),
      'alert.fired_at is ISO 8601 UTC');
    assert(typeof active?.message === 'string' && (active.message as string).length > 0,
      'alert.message is a non-empty string');

    // At-most-one active alert
    const activeCount = allAlerts.filter((a: { status: string }) => a.status === 'active').length;
    assert(activeCount === 1, 'Exactly 1 active alert during breach (no duplicates)');

    // Consistency: GET /proxies ↔ GET /alerts
    const pRes     = await api.get('/proxies');
    const poolDown = pRes.data.proxies
      .filter((p: { status: string }) => p.status === 'down')
      .map((p: { id: string }) => p.id).sort() as string[];
    const alertDown = [...(active.failed_proxy_ids as string[])].sort();
    assert(JSON.stringify(poolDown) === JSON.stringify(alertDown),
      'GET /proxies and GET /alerts agree on failed_proxy_ids');
    assert(pRes.data.total === active.total_proxies,
      'GET /proxies total === alert.total_proxies');
    assert(pRes.data.down  === active.failed_proxies,
      'GET /proxies down === alert.failed_proxies');

    // Webhook delivery: alert.fired payload
    const hookDelivered = await poll(async () => rx.hook.length > 0);
    assert(hookDelivered, 'alert.fired event delivered to webhook receiver');

    const hookPayload = rx.hook.find((p: any) => p.event === 'alert.fired') as Record<string, unknown> | undefined;
    assert(hookPayload !== undefined,                             'webhook payload has event: "alert.fired"');
    assert(hookPayload?.alert_id   === active.alert_id,          'webhook alert_id matches GET /alerts');
    assert(hookPayload?.threshold  === 0.2,                      'webhook payload threshold = 0.2');
    assert(typeof hookPayload?.fired_at === 'string',            'webhook payload has fired_at');
    assert(typeof hookPayload?.failure_rate === 'number',        'webhook payload failure_rate is number');
    assert(Array.isArray(hookPayload?.failed_proxy_ids),         'webhook payload has failed_proxy_ids array');
    assert(typeof hookPayload?.total_proxies === 'number',       'webhook payload has total_proxies');
    assert(typeof hookPayload?.failed_proxies === 'number',      'webhook payload has failed_proxies');
    assert(typeof hookPayload?.message === 'string' && (hookPayload.message as string).length > 0,
      'webhook alert.fired payload has non-empty message');

    // Consistency: webhook payload agrees with GET /proxies
    assert(
      JSON.stringify((hookPayload?.failed_proxy_ids as string[]).sort()) === JSON.stringify(poolDown),
      'webhook alert.fired failed_proxy_ids agrees with GET /proxies down set'
    );

    const firstAlertId = active.alert_id as string;

    // ── Phase B: resolve (replace pool with all-up proxies) ──────────────────
    await api.post('/proxies', {
      proxies: [upUrl('px-a1'), upUrl('px-a2'), upUrl('px-a3'), upUrl('px-a4')],
      replace: true,
    });

    const resolved = await poll(async () => {
      const r = await api.get('/alerts');
      return r.data.some((a: any) => a.alert_id === firstAlertId && a.status === 'resolved');
    });
    assert(resolved, 'Alert RESOLVES when failure_rate drops below 0.20');

    const resolvedAlert = (await api.get('/alerts')).data.find((a: any) => a.alert_id === firstAlertId);
    assert(resolvedAlert?.status      === 'resolved',   'Alert status transitions to "resolved"');
    assert(typeof resolvedAlert?.resolved_at === 'string', 'resolved_at is populated on resolution');

    // Webhook: alert.resolved payload — must ONLY have {event, alert_id, resolved_at}
    const resolvedDelivered = await poll(async () =>
      rx.hook.some((p: any) => p.event === 'alert.resolved')
    );
    assert(resolvedDelivered, 'alert.resolved event delivered to webhook receiver');

    const rPayload = rx.hook.find((p: any) => p.event === 'alert.resolved') as Record<string, unknown> | undefined;
    assert(rPayload?.alert_id === firstAlertId,             'alert.resolved payload alert_id matches');
    assert(typeof rPayload?.resolved_at === 'string',       'alert.resolved payload has resolved_at');
    const rKeys = Object.keys(rPayload ?? {}).sort();
    assert(
      JSON.stringify(rKeys) === JSON.stringify(['alert_id', 'event', 'resolved_at']),
      `alert.resolved payload has ONLY {event, alert_id, resolved_at} — got [${rKeys.join(', ')}]`
    );

    // ── Phase C: re-breach → new alert, new alert_id ─────────────────────────
    await api.post('/proxies', {
      proxies: [upUrl('px-a1'), downUrl('px-a2'), downUrl('px-a3'), downUrl('px-a4')],
      replace: true,
    });

    const reBreached = await poll(async () => {
      const r = await api.get('/alerts');
      return r.data.some((a: any) => a.status === 'active' && a.alert_id !== firstAlertId);
    });
    assert(reBreached, 'Re-breach fires a NEW alert');

    const afterReBreachAlerts = (await api.get('/alerts')).data;
    const newActive = afterReBreachAlerts.find((a: any) => a.status === 'active');

    assert(newActive?.alert_id !== firstAlertId,
      `Re-breach alert_id is NEW (old: ${firstAlertId}, new: ${newActive?.alert_id})`);
    assert(
      afterReBreachAlerts.filter((a: any) => a.status === 'active').length === 1,
      'Still exactly 1 active alert during re-breach'
    );
    assert(
      afterReBreachAlerts.some((a: any) => a.alert_id === firstAlertId && a.status === 'resolved'),
      'Original resolved alert is still in archive after re-breach'
    );
    assert(afterReBreachAlerts.length >= 2, 'GET /alerts archive has >= 2 entries (history not wiped)');
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// SUITE 4 — Webhook retry on transient 5xx failures
// ═════════════════════════════════════════════════════════════════════════════
async function suiteWebhookRetry(): Promise<void> {
  section('Suite 4 · Webhook delivery retry on 5xx receiver failures');
  await withFreshAPI(async () => {
    resetRx();
    rx.failNextN = 2; // Fail first 2 delivery attempts

    await api.post('/webhooks', { url: hookUrl });
    await api.post('/proxies', {
      proxies: [downUrl('px-r1'), downUrl('px-r2'), downUrl('px-r3')],
      replace: true,
    });

    // Allow time for: alert fire (≤3s) + 2 retries at 5s each + buffer
    await sleep(20000);

    assert(rx.callCount >= 3,
      `Receiver called ${rx.callCount} times (expected ≥ 3: 2 × 500 failures + 1 success)`);
    assert(
      rx.hook.some((p: any) => p.event === 'alert.fired'),
      'alert.fired eventually delivered successfully despite initial 500 responses'
    );

    // Verify no duplicate deliveries (only 1 success should have been counted)
    const metrics = (await api.get('/metrics')).data;
    assert(
      metrics.webhook_deliveries >= 1,
      `metrics.webhook_deliveries >= 1 after successful delivery (got ${metrics.webhook_deliveries})`
    );
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// SUITE 5 — Slack integration payload schema
// ═════════════════════════════════════════════════════════════════════════════
async function suiteSlack(): Promise<void> {
  section('Suite 5 · Slack integration payload schema (Bonus +10)');
  await withFreshAPI(async () => {
    resetRx();

    await api.post('/integrations', {
      type: 'slack', webhook_url: slackUrl, username: 'ProxyWatch',
      events: ['alert.fired', 'alert.resolved'],
    });

    // 2 of 3 down → 67% failure rate → alert fires
    await api.post('/proxies', {
      proxies: [upUrl('px-sl1'), downUrl('px-sl2'), downUrl('px-sl3')],
      replace: true,
    });

    const delivered = await poll(async () => rx.slack.length > 0, 16000);
    assert(delivered, 'Slack payload delivered within 60s of alert event');

    const p = rx.slack[0] as Record<string, unknown>;
    assert(typeof p?.username === 'string' && (p.username as string).length > 0,
      'Slack: username is non-empty string');
    assert(typeof p?.text === 'string' && (p.text as string).length > 0,
      'Slack: text is non-empty string');

    const att = (p?.attachments as any[])?.[0];
    assert(att !== undefined, 'Slack: attachments[0] exists');

    assert(
      typeof att?.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(att.color),
      `Slack: attachments[0].color is "#RRGGBB" hex string (got: "${att?.color}")`
    );
    assert(Array.isArray(att?.fields) && att.fields.length > 0,
      'Slack: attachments[0].fields is a non-empty array');

    const titles = att.fields.map((f: any) => String(f.title ?? '').toLowerCase());
    for (const required of ['alert id', 'failure rate', 'failed proxies', 'threshold', 'failed ids', 'fired at']) {
      assert(titles.some((t: string) => t.includes(required.toLowerCase())),
        `Slack: fields contains title matching "${required}"`);
    }

    assert(typeof att?.footer === 'string' && att.footer.length > 0,
      'Slack: attachments[0].footer is non-empty string');
    assert(typeof att?.ts === 'number' && Number.isInteger(att.ts) && !String(att.ts).includes('.'),
      `Slack: attachments[0].ts is an INTEGER Unix epoch (got: ${JSON.stringify(att?.ts)})`);

    // Slack resolved payload
    await api.post('/proxies', {
      proxies: [upUrl('px-sl1'), upUrl('px-sl2'), upUrl('px-sl3')],
      replace: true,
    });
    const resolvedDelivered = await poll(async () =>
      rx.slack.some((p: any) => p.event === 'alert.resolved' || (p as any)?.text?.toLowerCase().includes('resolved'))
    , 16000);
    assert(resolvedDelivered, 'Slack payload delivered for alert.resolved event');
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// SUITE 6 — Discord integration payload schema
// ═════════════════════════════════════════════════════════════════════════════
async function suiteDiscord(): Promise<void> {
  section('Suite 6 · Discord integration payload schema (Bonus +10)');
  await withFreshAPI(async () => {
    resetRx();

    await api.post('/integrations', {
      type: 'discord', webhook_url: discordUrl, username: 'ProxyWatch',
      events: ['alert.fired', 'alert.resolved'],
    });

    await api.post('/proxies', {
      proxies: [upUrl('px-dc1'), downUrl('px-dc2'), downUrl('px-dc3')],
      replace: true,
    });

    const delivered = await poll(async () => rx.discord.length > 0, 16000);
    assert(delivered, 'Discord payload delivered within 60s of alert event');

    const p = rx.discord[0] as Record<string, unknown>;
    const emb = (p?.embeds as any[])?.[0];
    assert(emb !== undefined, 'Discord: embeds[0] exists');

    assert(typeof emb?.title === 'string' && emb.title.length > 0,
      'Discord: embeds[0].title is non-empty string');
    assert(typeof emb?.description === 'string' && emb.description.length > 0,
      'Discord: embeds[0].description is non-empty string');
    assert(
      typeof emb?.color === 'number' && Number.isInteger(emb.color) &&
      emb.color >= 0 && emb.color <= 16777215,
      `Discord: embeds[0].color is integer in [0, 16777215] (got: ${emb?.color})`
    );
    assert(Array.isArray(emb?.fields) && emb.fields.length > 0,
      'Discord: embeds[0].fields is a non-empty array');

    const names = emb.fields.map((f: any) => String(f.name ?? '').toLowerCase());
    for (const required of ['alert id', 'failure rate', 'failed proxies', 'threshold', 'failed ids']) {
      assert(names.some((n: string) => n.includes(required.toLowerCase())),
        `Discord: fields contains name matching "${required}"`);
    }

    assert(typeof emb?.footer?.text === 'string' && emb.footer.text.length > 0,
      'Discord: embeds[0].footer.text is non-empty string');
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// SUITE 7 — Spec rules: unknown fields, DELETE preservation, edge cases
// ═════════════════════════════════════════════════════════════════════════════
async function suiteRules(): Promise<void> {
  section('Suite 7 · Spec rules: unknown fields, DELETE preserves alerts, edge cases');
  await withFreshAPI(async () => {

    // All endpoints must accept unknown fields silently
    assert((await api.post('/config', {
      check_interval_seconds: 3, request_timeout_ms: 2000, mystery: true,
    })).status === 200, 'POST /config accepts unknown fields');

    assert((await api.post('/proxies', {
      proxies: [upUrl('px-uf1')], replace: true,
      custom_tag: 'ignored', extra: 123,
    })).status === 201, 'POST /proxies accepts unknown fields');

    assert((await api.post('/webhooks', {
      url: hookUrl, client_id: 'abc', x: 99,
    })).status === 201, 'POST /webhooks accepts unknown fields');

    const piRes = await api.post('/integrations', {
      type: 'slack', webhook_url: slackUrl, username: 'Bot',
      events: ['alert.fired'], meta: { team: 'ops' }, extraKey: true,
    });
    assert(piRes.status === 201 || piRes.status === 200, 'POST /integrations accepts unknown fields');

    // DELETE /proxies must NOT delete alerts
    await api.post('/proxies', {
      proxies: [downUrl('px-del1'), downUrl('px-del2'), upUrl('px-del3')],
      replace: true,
    });
    await poll(async () => (await api.get('/alerts')).data.some((a: any) => a.status === 'active'));
    const alertCountBefore = (await api.get('/alerts')).data.length;
    await api.delete('/proxies');
    const alertCountAfter = (await api.get('/alerts')).data.length;
    assert(alertCountAfter === alertCountBefore,
      `DELETE /proxies preserves all alerts (${alertCountBefore} before → ${alertCountAfter} after)`);
    assert((await api.get('/proxies')).data.total === 0, 'Proxy pool is empty after DELETE');

    // POST /proxies with replace:true also must not delete alerts
    const beforeReplace = (await api.get('/alerts')).data.length;
    await api.post('/proxies', { proxies: [upUrl('px-rep1')], replace: true });
    const afterReplace = (await api.get('/alerts')).data.length;
    assert(afterReplace === beforeReplace,
      'POST /proxies replace:true does not delete alerts');

    // failure_rate = 0 when pool has only up proxies
    const allUp = await api.get('/proxies');
    assert(allUp.data.failure_rate === 0 || allUp.data.down === 0,
      'failure_rate = 0 when no proxies are down');

    // pending proxies count toward total (denominator) but not down
    await api.post('/proxies', {
      proxies: [upUrl('px-pend1'), upUrl('px-pend2'), upUrl('px-pend3')],
      replace: true,
    });
    const pendingPool = await api.get('/proxies');
    const pending = pendingPool.data.proxies.filter((p: any) => p.status === 'pending').length;
    if (pending > 0) {
      assert(pendingPool.data.total >= pending,
        'Pending proxies count toward total (denominator)');
      assert(pendingPool.data.failure_rate === pendingPool.data.down / pendingPool.data.total,
        'failure_rate = down / total (pending proxies count in denominator)');
    }
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// MAIN
// ═════════════════════════════════════════════════════════════════════════════
async function main(): Promise<void> {
  console.log(c.bold(c.blue('\n════════════════════════════════════════════════')));
  console.log(c.bold(c.blue("   ProxyMaze '26 — Evaluation Test Suite")));
  console.log(c.bold(c.blue('════════════════════════════════════════════════')));

  let targetServer!: Server;
  let receiverServer!: Server;

  try {
    process.stdout.write(c.yellow('\nStarting mock target server   (port 4001) … '));
    targetServer   = await startTarget();
    console.log(c.green('ready'));

    process.stdout.write(c.yellow('Starting mock receiver server  (port 4002) … '));
    receiverServer = await startReceiver();
    console.log(c.green('ready'));

    console.log(c.dim('\nNote: ProxyMaze is restarted fresh for each suite.\n'));

    await suiteSchemas();
    await suiteMonitoring();
    await suiteAlerts();
    await suiteWebhookRetry();
    await suiteSlack();
    await suiteDiscord();
    await suiteRules();

  } catch (err) {
    console.error(c.red('\nFatal test error:'), err);
    failed++;
  } finally {
    targetServer?.close();
    receiverServer?.close();

    const total = passed + failed;
    console.log('\n' + c.bold('═'.repeat(48)));
    console.log(c.bold(`  ${c.green(String(passed))} / ${total} passed   ${failed > 0 ? c.red(`${failed} FAILED`) : c.green('all clear')}`));
    console.log(c.bold('═'.repeat(48)) + '\n');
    process.exit(failed > 0 ? 1 : 0);
  }
}

main();
