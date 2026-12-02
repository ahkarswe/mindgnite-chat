import crypto from 'crypto';
import { NextFunction, Request, Response, Router } from 'express';
import { RetrievalProvider } from '../services/retrieval.service';
import { WordPressService } from '../services/wordpress.service';
import { SyncStatus } from '../types';

function verifySyncToken(expectedToken: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!expectedToken) {
      res.status(503).json({
        error: 'Internal sync is not configured.',
        requestId: req.requestId,
      });
      return;
    }

    const authHeader = req.header('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    const expectedBuf = Buffer.from(expectedToken, 'utf8');
    const providedBuf = Buffer.from(token, 'utf8');

    if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
      res.status(401).json({
        error: 'Unauthorized.',
        requestId: req.requestId,
      });
      return;
    }

    next();
  };
}

export function createSyncRouter(deps: {
  syncToken: string;
  wordpress: WordPressService;
  retrieval: RetrievalProvider;
}): Router {
  const router = Router();
  const state: SyncStatus = {
    totalArticles: deps.retrieval.count(),
    lastSyncedAt: null,
    lastSyncDurationMs: null,
    lastError: null,
    isSyncing: false,
  };

  const auth = verifySyncToken(deps.syncToken);

  router.get('/internal/status', auth, (_req, res) => {
    res.json({
      ...state,
      totalArticles: deps.retrieval.count(),
    });
  });

  router.post('/internal/sync', auth, async (req, res, next) => {
    if (state.isSyncing) {
      res.status(409).json({
        error: 'Synchronization is already in progress.',
        requestId: req.requestId,
      });
      return;
    }

    state.isSyncing = true;
    const start = Date.now();
    try {
      const articles = await deps.wordpress.fetchAllContent();
      deps.retrieval.upsertArticles(articles);
      state.totalArticles = deps.retrieval.count();
      state.lastSyncedAt = new Date().toISOString();
      state.lastSyncDurationMs = Date.now() - start;
      state.lastError = null;

      res.json({
        status: 'synced',
        fetchedArticles: articles.length,
        totalArticles: state.totalArticles,
        durationMs: state.lastSyncDurationMs,
      });
    } catch (err) {
      state.lastError = err instanceof Error ? err.message : 'Sync failed';
      next(err);
    } finally {
      state.isSyncing = false;
    }
  });

  return router;
}
