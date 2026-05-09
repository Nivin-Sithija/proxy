import { Router } from 'express';
import { store } from '../store';

const router = Router();

router.get('/metrics', (_req, res) => {
  res.json({
    total_checks: store.metrics.total_checks,
    current_pool_size: store.proxyPool.size,
    active_alerts: store.alerts.filter(a => a.status === 'active').length,
    total_alerts: store.alerts.length,
    webhook_deliveries: store.metrics.webhook_deliveries,
  });
});

export default router;
