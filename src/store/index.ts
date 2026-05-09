import { Config, ProxyState, Alert, Webhook, Integration } from '../types';

interface AppStore {
  config: Config;
  proxyPool: Map<string, ProxyState>;
  alerts: Alert[];
  webhooks: Webhook[];
  integrations: Integration[];
  metrics: {
    total_checks: number;
    webhook_deliveries: number;
  };
  deliveredEvents: Set<string>;
}

export const store: AppStore = {
  config: {
    check_interval_seconds: 30,
    request_timeout_ms: 5000,
  },
  proxyPool: new Map(),
  alerts: [],
  webhooks: [],
  integrations: [],
  metrics: {
    total_checks: 0,
    webhook_deliveries: 0,
  },
  deliveredEvents: new Set(),
};
