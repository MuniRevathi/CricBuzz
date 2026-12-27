import { Router } from 'express';

/** GET /api/health. Used by the hosting platform and the evaluator. */
export function healthRouter(): Router {
  const router = Router();
  router.get('/', (_req, res) => {
    res.json({ status: 'ok' });
  });
  return router;
}
