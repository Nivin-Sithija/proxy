import { Router, Request, Response } from 'express';
import { store } from '../store';
import { IntegrationType } from '../types';

const router = Router();

let integrationCounter = 0;

router.post('/integrations', (req: Request, res: Response) => {
  const { type, webhook_url, username, events } = req.body as {
    type: IntegrationType;
    webhook_url: string;
    username: string;
    events?: string[];
  };

  integrationCounter += 1;
  const integration = {
    id: `int-${integrationCounter}`,
    type,
    webhook_url,
    username,
    events: events ?? ['alert.fired', 'alert.resolved'],
  };
  store.integrations.push(integration);

  res.status(201).json({
    id: integration.id,
    type: integration.type,
    webhook_url: integration.webhook_url,
    username: integration.username,
    events: integration.events,
  });
});

export default router;
