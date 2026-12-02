import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../backend/src/config';
import { createApp } from '../backend/src/server';
import { SqliteFtsRetrievalProvider } from '../backend/src/services/retrieval.service';

describe('Health & Sync Endpoints', () => {
  it('GET /health returns ok and indexed article count', async () => {
    const retrieval = new SqliteFtsRetrievalProvider(':memory:');
    const { app } = createApp({
      config: loadConfig({ AI_PROVIDER: 'mock', ALLOWED_ORIGINS: 'https://mindgnite.com' }),
      retrieval,
    });

    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.indexedArticles).toBe(0);
    expect(typeof res.body.timestamp).toBe('string');
    retrieval.close();
  });

  it('GET /internal/status requires valid SYNC_TOKEN', async () => {
    const retrieval = new SqliteFtsRetrievalProvider(':memory:');
    const { app } = createApp({
      config: loadConfig({ AI_PROVIDER: 'mock', SYNC_TOKEN: 'secret-sync-token' }),
      retrieval,
    });

    const unauth = await request(app).get('/internal/status');
    expect(unauth.status).toBe(401);

    const auth = await request(app)
      .get('/internal/status')
      .set('Authorization', 'Bearer secret-sync-token');
    expect(auth.status).toBe(200);
    expect(auth.body.totalArticles).toBe(0);
    retrieval.close();
  });
});
