import { Router, Request, Response } from 'express';
import { store } from '../store';

const router = Router();

let webhookCounter = 0;

router.post('/webhooks', (req: Request, res: Response) => {
  const { url } = req.body as { url: string };
  webhookCounter += 1;
  const webhook = { webhook_id: `wh-${webhookCounter}`, url };
  store.webhooks.push(webhook);
  res.status(201).json(webhook);
});

export default router;
