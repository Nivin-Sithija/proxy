export interface Config {
  check_interval_seconds: number;
  request_timeout_ms: number;
}

export type ProxyStatus = 'pending' | 'up' | 'down';

export interface HistoryEntry {
  checked_at: string;
  status: 'up' | 'down';
}

export interface ProxyState {
  id: string;
  url: string;
  status: ProxyStatus;
  last_checked_at: string | null;
  consecutive_failures: number;
  total_checks: number;
  up_checks: number;
  history: HistoryEntry[];
}

export type AlertStatus = 'active' | 'resolved';

export interface Alert {
  alert_id: string;
  status: AlertStatus;
  failure_rate: number;
  total_proxies: number;
  failed_proxies: number;
  failed_proxy_ids: string[];
  threshold: number;
  fired_at: string;
  resolved_at: string | null;
  message: string;
}

export interface Webhook {
  webhook_id: string;
  url: string;
}

export type IntegrationType = 'slack' | 'discord';

export interface Integration {
  id: string;
  type: IntegrationType;
  webhook_url: string;
  username: string;
  events: string[];
}
