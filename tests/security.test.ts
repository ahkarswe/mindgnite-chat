import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../backend/src/config';
import { createApp } from '../backend/src/server';
import { SqliteFtsRetrievalProvider } from '../backend/src/services/retrieval.service';

describe('Security: Rate Limiting & CORS', () => {
  it('enforces per-IP rate limiting on POST /chat', async () => {
    const retrieval = new SqliteFtsRetrievalProvider(':memory:');
    const { app } = createApp({
      config: loadConfig({ AI_PROVIDER: 'mock', RATE_LIMIT_PER_MINUTE: '2' }),
      retrieval,
    });

    const r1 = await request(app).post('/chat').send({ message: 'Hello 1' });
    const r2 = await request(app).post('/chat').send({ message: 'Hello 2' });
    const r3 = await request(app).post('/chat').send({ message: 'Hello 3' });

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    retrieval.close();
  });

  it('allows CORS for allowlisted origin and blocks disallowed origin', async () => {
    const retrieval = new SqliteFtsRetrievalProvider(':memory:');
    const { app } = createApp({
      config: loadConfig({
        AI_PROVIDER: 'mock',
        ALLOWED_ORIGINS: 'https://mindgnite.com',
      }),
      retrieval,
    });

    const allowed = await request(app)
      .get('/health')
      .set('Origin', 'https://mindgnite.com');
    expect(allowed.headers['access-control-allow-origin']).toBe('https://mindgnite.com');

    const blocked = await request(app)
      .get('/health')
      .set('Origin', 'https://evil.example.com');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
    retrieval.close();
  });
});
