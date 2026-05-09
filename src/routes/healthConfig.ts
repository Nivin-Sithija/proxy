import { Router } from 'express';
import { store } from '../store';
import { startMonitor } from '../services/monitor';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

router.post('/config', (req, res) => {
  const { check_interval_seconds, request_timeout_ms } = req.body as {
    check_interval_seconds: number;
    request_timeout_ms: number;
  };
  store.config = { check_interval_seconds, request_timeout_ms };
  startMonitor();
  res.json(store.config);
});

router.get('/config', (_req, res) => {
  res.json(store.config);
});

export default router;
