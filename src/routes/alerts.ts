import { Router } from 'express';
import { store } from '../store';

const router = Router();

router.get('/alerts', (_req, res) => {
  res.json(store.alerts);
});

export default router;
