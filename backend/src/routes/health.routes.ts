import { Router } from 'express';
import { RetrievalProvider } from '../services/retrieval.service';

export function createHealthRouter(retrieval: RetrievalProvider): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      indexedArticles: retrieval.count(),
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}
