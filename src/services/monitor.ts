import axios from 'axios';
import { randomBytes } from 'crypto';
import { store } from '../store';
import { Alert, HistoryEntry, ProxyState } from '../types';
import { deliverEvent } from './webhook';

const THRESHOLD = 0.20;

let monitorInterval: ReturnType<typeof setInterval> | null = null;
let isRunning = false;

function generateAlertId(): string {
  return `alert-${randomBytes(4).toString('hex')}`;
}

function nowIso(): string {
  // Strict ISO 8601 UTC, no fractional seconds, matching spec examples like "2026-04-24T10:20:00Z"
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

async function probeProxy(proxy: ProxyState): Promise<void> {
  const { request_timeout_ms } = store.config;
  const now = nowIso();
  let isUp = false;

  try {
    const res = await axios.get(proxy.url, {
      timeout: request_timeout_ms,
      validateStatus: null,
    });
    isUp = res.status >= 200 && res.status < 300;
  } catch {
    isUp = false;
  }

  const entry: HistoryEntry = { checked_at: now, status: isUp ? 'up' : 'down' };
  proxy.history.push(entry);
  proxy.total_checks += 1;
  proxy.last_checked_at = now;
  store.metrics.total_checks += 1;

  if (isUp) {
    proxy.status = 'up';
    proxy.consecutive_failures = 0;
    proxy.up_checks += 1;
  } else {
    proxy.status = 'down';
    proxy.consecutive_failures += 1;
  }
}

function evaluateAlerts(): void {
  const proxies = Array.from(store.proxyPool.values());
  const total = proxies.length;
  if (total === 0) return;

  const downProxies = proxies.filter(p => p.status === 'down');
  const down = downProxies.length;
  const failureRate = down / total;
  const downIds = downProxies.map(p => p.id).sort();

  const activeAlert = store.alerts.find(a => a.status === 'active');

  if (failureRate >= THRESHOLD && !activeAlert) {
    const alert: Alert = {
      alert_id: generateAlertId(),
      status: 'active',
      failure_rate: failureRate,
      total_proxies: total,
      failed_proxies: down,
      failed_proxy_ids: [...downIds],
      threshold: THRESHOLD,
      fired_at: nowIso(),
      resolved_at: null,
      message: 'Proxy pool failure rate exceeded threshold',
    };
    store.alerts.push(alert);
    deliverEvent('alert.fired', alert);
  } else if (failureRate < THRESHOLD && activeAlert) {
    activeAlert.failed_proxies = down;
    activeAlert.failed_proxy_ids = [...downIds];
    activeAlert.status = 'resolved';
    activeAlert.resolved_at = nowIso();
    deliverEvent('alert.resolved', activeAlert);
  } else if (activeAlert) {
    activeAlert.failed_proxies = down;
    activeAlert.failed_proxy_ids = [...downIds];
    deliverEvent('alert.fired', activeAlert);
  }
}

async function runChecks(): Promise<void> {
  if (isRunning) {
    console.warn('[monitor] previous cycle still running, skipping this tick');
    return;
  }
  isRunning = true;
  try {
    const proxies = Array.from(store.proxyPool.values());
    if (proxies.length === 0) return;
    await Promise.all(proxies.map(probeProxy));
    evaluateAlerts();
  } finally {
    isRunning = false;
  }
}

export function startMonitor(): void {
  if (monitorInterval !== null) clearInterval(monitorInterval);
  const intervalMs = store.config.check_interval_seconds * 1000;
  console.log(`[monitor] starting with interval=${intervalMs}ms timeout=${store.config.request_timeout_ms}ms`);
  monitorInterval = setInterval(() => {
    runChecks().catch(err => console.error('[monitor] check error:', err));
  }, intervalMs);
  // Run an immediate first check so detection latency does not include a full interval.
  setImmediate(() => {
    runChecks().catch(err => console.error('[monitor] initial check error:', err));
  });
}
