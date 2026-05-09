import { Router, Request, Response } from 'express';
import { store } from '../store';
import { extractProxyId } from '../utils/proxyId';
import { ProxyState } from '../types';

const router = Router();

router.post('/proxies', (req: Request, res: Response) => {
  const { proxies: urls, replace } = req.body as {
    proxies: string[];
    replace?: boolean;
  };

  if (replace === true) {
    store.proxyPool.clear();
  }

  const result: Array<{ id: string; url: string; status: string }> = [];

  for (const url of urls) {
    const id = extractProxyId(url);
    if (!store.proxyPool.has(id)) {
      const proxy: ProxyState = {
        id,
        url,
        status: 'pending',
        last_checked_at: null,
        consecutive_failures: 0,
        total_checks: 0,
        up_checks: 0,
        history: [],
      };
      store.proxyPool.set(id, proxy);
    }
    const p = store.proxyPool.get(id)!;
    result.push({ id: p.id, url: p.url, status: p.status });
  }

  res.status(201).json({ accepted: result.length, proxies: result });
});

router.get('/proxies', (_req: Request, res: Response) => {
  const proxies = Array.from(store.proxyPool.values());
  const total = proxies.length;
  const up = proxies.filter(p => p.status === 'up').length;
  const down = proxies.filter(p => p.status === 'down').length;
  const failure_rate = total === 0 ? 0 : down / total;

  res.json({
    total,
    up,
    down,
    failure_rate,
    proxies: proxies.map(p => ({
      id: p.id,
      url: p.url,
      status: p.status,
      last_checked_at: p.last_checked_at,
      consecutive_failures: p.consecutive_failures,
    })),
  });
});

router.get('/proxies/:id', (req: Request, res: Response) => {
  const proxy = store.proxyPool.get(req.params.id);
  if (!proxy) {
    res.status(404).json({ error: 'Proxy not found' });
    return;
  }

  const uptime_percentage =
    proxy.total_checks === 0 ? 0 : (proxy.up_checks / proxy.total_checks) * 100;

  res.json({
    id: proxy.id,
    url: proxy.url,
    status: proxy.status,
    last_checked_at: proxy.last_checked_at,
    consecutive_failures: proxy.consecutive_failures,
    total_checks: proxy.total_checks,
    uptime_percentage,
    history: proxy.history,
  });
});

router.get('/proxies/:id/history', (req: Request, res: Response) => {
  const proxy = store.proxyPool.get(req.params.id);
  if (!proxy) {
    res.status(404).json({ error: 'Proxy not found' });
    return;
  }
  res.json(proxy.history);
});

router.delete('/proxies', (_req: Request, res: Response) => {
  store.proxyPool.clear();
  res.status(204).send();
});

export default router;
