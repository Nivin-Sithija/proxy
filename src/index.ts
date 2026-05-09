import express from 'express';
import healthConfigRouter from './routes/healthConfig';
import proxiesRouter from './routes/proxies';
import alertsRouter from './routes/alerts';
import webhooksRouter from './routes/webhooks';
import integrationsRouter from './routes/integrations';
import metricsRouter from './routes/metrics';
import { startMonitor } from './services/monitor';

const app = express();
app.use(express.json());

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
