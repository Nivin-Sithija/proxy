import express, { Request, Response, NextFunction } from 'express';
import healthConfigRouter from './routes/healthConfig';
import proxiesRouter from './routes/proxies';
import alertsRouter from './routes/alerts';
import webhooksRouter from './routes/webhooks';
import integrationsRouter from './routes/integrations';
import metricsRouter from './routes/metrics';
import { startMonitor } from './services/monitor';

const app = express();
app.use(express.json());

// ── Request / Response logger ────────────────────────────────────────────────
app.use((req: Request, res: Response, next: NextFunction) => {
  const start = Date.now();
  const bodyLog =
    ['POST', 'PUT', 'PATCH'].includes(req.method) && req.body && Object.keys(req.body).length
      ? ` body=${JSON.stringify(req.body)}`
      : '';
  res.on('finish', () => {
    const ms = Date.now() - start;
    console.log(`[http] ${req.method} ${req.path} → ${res.statusCode} (${ms}ms)${bodyLog}`);
  });
  next();
});
// ─────────────────────────────────────────────────────────────────────────────

app.use(healthConfigRouter);
app.use(proxiesRouter);
app.use(alertsRouter);
app.use(webhooksRouter);
app.use(integrationsRouter);
app.use(metricsRouter);

const PORT = parseInt(process.env.PORT ?? '3000', 10);

app.listen(PORT, '0.0.0.0', () => {
  console.log(`ProxyMaze listening on port ${PORT}`);
  startMonitor();
});
