import axios from 'axios';
import { store } from '../store';
import { Alert } from '../types';

const RETRY_DELAY_MS = 3000;
const REQUEST_TIMEOUT_MS = 8000;
const MAX_RETRIES = 5;
const TRANSIENT_STATUSES = new Set([500, 502, 503, 504]);

function logSafe(url: string): string {
  try { const u = new URL(url); return `${u.protocol}//${u.host}${u.pathname}`; } catch { return '<invalid url>'; }
}

export type AlertEventType = 'alert.fired' | 'alert.resolved';

const inFlightEvents = new Set<string>();

function deliveryKey(alertId: string, event: AlertEventType, receiverId: string): string {
  return `${alertId}:${event}:${receiverId}`;
}

function buildFiredPayload(alert: Alert) {
  return {
    event: 'alert.fired',
    alert_id: alert.alert_id,
    fired_at: alert.fired_at,
    failure_rate: alert.failure_rate,
    total_proxies: alert.total_proxies,
    failed_proxies: alert.failed_proxies,
    failed_proxy_ids: [...alert.failed_proxy_ids],
    threshold: alert.threshold,
    message: alert.message,
  };
}

function buildResolvedPayload(alert: Alert) {
  return {
    event: 'alert.resolved',
    alert_id: alert.alert_id,
    resolved_at: alert.resolved_at,
  };
}

function buildSlackPayload(event: AlertEventType, alert: Alert, username: string) {
  const isFired = event === 'alert.fired';
  const ts = Math.floor(
    new Date(isFired ? alert.fired_at : (alert.resolved_at ?? alert.fired_at)).getTime() / 1000
  );
  return {
    username,
    text: isFired
      ? 'Alert Fired: Proxy pool failure rate exceeded threshold'
      : 'Alert Resolved: Proxy pool has recovered',
    attachments: [
      {
        color: isFired ? '#FF0000' : '#36A64F',
        fields: [
          { title: 'Alert ID', value: alert.alert_id, short: true },
          { title: 'Failure Rate', value: `${(alert.failure_rate * 100).toFixed(2)}%`, short: true },
          { title: 'Failed Proxies', value: String(alert.failed_proxies), short: true },
          { title: 'Threshold', value: `${(alert.threshold * 100).toFixed(0)}%`, short: true },
          { title: 'Failed IDs', value: alert.failed_proxy_ids.join(', ') || 'none', short: false },
          { title: 'Fired At', value: alert.fired_at, short: true },
        ],
        footer: 'ProxyMaze Monitor',
        ts,
      },
    ],
  };
}

function buildDiscordPayload(event: AlertEventType, alert: Alert) {
  const isFired = event === 'alert.fired';
  return {
    embeds: [
      {
        title: isFired ? 'Alert Fired' : 'Alert Resolved',
        description: isFired
          ? 'Proxy pool failure rate exceeded threshold'
          : 'Proxy pool has recovered',
        color: isFired ? 16711680 : 3581519,
        fields: [
          { name: 'Alert ID', value: alert.alert_id, inline: true },
          { name: 'Failure Rate', value: `${(alert.failure_rate * 100).toFixed(2)}%`, inline: true },
          { name: 'Failed Proxies', value: String(alert.failed_proxies), inline: true },
          { name: 'Threshold', value: `${(alert.threshold * 100).toFixed(0)}%`, inline: true },
          { name: 'Failed IDs', value: alert.failed_proxy_ids.join(', ') || 'none', inline: false },
        ],
        footer: { text: 'ProxyMaze Monitor' },
      },
    ],
  };
}

function scheduleRetry(url: string, payload: unknown, key: string, attempt: number): void {
  if (attempt >= MAX_RETRIES) {
    console.warn(`[webhook] GIVE UP   key=${key} after ${attempt} attempts`);
    inFlightEvents.delete(key);
    return;
  }
  setTimeout(() => {
    inFlightEvents.delete(key);
    void attemptDelivery(url, payload, key, attempt + 1);
  }, RETRY_DELAY_MS);
}

async function attemptDelivery(url: string, payload: unknown, key: string, attempt = 1): Promise<void> {
  if (store.deliveredEvents.has(key)) return;
  if (inFlightEvents.has(key)) return;

  // Upgrade http → https for remote hosts (avoids 301 redirect that turns POST into GET → 405).
  // Keep localhost / 127.0.0.1 as-is so local test servers still work.
  const safeUrl = /^http:\/\/(localhost|127\.0\.0\.1)([:\/]|$)/.test(url)
    ? url
    : url.replace(/^http:\/\//, 'https://');

  inFlightEvents.add(key);
  console.log(`[webhook] POST start  key=${key} url=${logSafe(safeUrl)}`);
  try {
    const res = await axios.post(safeUrl, payload, {
      headers: { 'Content-Type': 'application/json' },
      timeout: REQUEST_TIMEOUT_MS,
      validateStatus: null,
    });
    if (TRANSIENT_STATUSES.has(res.status)) {
      console.warn(`[webhook] POST 5xx    key=${key} status=${res.status} attempt=${attempt} → retry in ${RETRY_DELAY_MS}ms`);
      scheduleRetry(url, payload, key, attempt);
      return;
    }
    inFlightEvents.delete(key);
    store.deliveredEvents.add(key);
    store.metrics.webhook_deliveries += 1;
    console.log(`[webhook] POST ok     key=${key} status=${res.status} (deliveries=${store.metrics.webhook_deliveries})`);
  } catch (err) {
    const e = err as { code?: string; message?: string };
    console.error(`[webhook] POST error  key=${key} code=${e.code ?? 'unknown'} attempt=${attempt} → retry in ${RETRY_DELAY_MS}ms`);
    scheduleRetry(url, payload, key, attempt);
  }
}

export function deliverEvent(event: AlertEventType, alert: Alert): void {
  const basePayload =
    event === 'alert.fired' ? buildFiredPayload(alert) : buildResolvedPayload(alert);

  for (const wh of store.webhooks) {
    const key = deliveryKey(alert.alert_id, event, wh.webhook_id);
    if (!store.deliveredEvents.has(key) && !inFlightEvents.has(key)) {
      void attemptDelivery(wh.url, basePayload, key);
    }
  }

  for (const integration of store.integrations) {
    if (!integration.events.includes(event)) continue;
    const key = deliveryKey(alert.alert_id, event, integration.id);
    if (store.deliveredEvents.has(key) || inFlightEvents.has(key)) continue;

    const payload =
      integration.type === 'slack'
        ? buildSlackPayload(event, alert, integration.username)
        : buildDiscordPayload(event, alert);

    void attemptDelivery(integration.webhook_url, payload, key);
  }
}
