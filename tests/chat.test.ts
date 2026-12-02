import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../backend/src/config';
import { createApp } from '../backend/src/server';
import { SqliteFtsRetrievalProvider } from '../backend/src/services/retrieval.service';
import { ArticleRecord } from '../backend/src/types';

const sampleArticles: ArticleRecord[] = [
  {
    id: 'post:101',
    wpId: 101,
    type: 'post',
    title: 'Azure Storage Basics',
    content: 'Azure Storage provides scalable cloud object, file, queue, and table storage for modern applications.',
    excerpt: 'Azure Storage basics.',
    url: 'https://mindgnite.com/azure-storage-basics/',
    category: 'Azure',
    publishedAt: '2026-01-10T00:00:00',
    modifiedAt: '2026-01-10T00:00:00',
    language: 'en',
  },
  {
    id: 'post:102',
    wpId: 102,
    type: 'post',
    title: 'Docker အခြေခံ သင်ခန်းစာ',
    content: 'Docker သည် container များဖြင့် application များကို လွယ်ကူစွာ run နိုင်သော နည်းပညာဖြစ်သည်။',
    excerpt: 'Docker အခြေခံ',
    url: 'https://mindgnite.com/docker-basics-my/',
    category: 'DevOps',
    publishedAt: '2026-01-11T00:00:00',
    modifiedAt: '2026-01-11T00:00:00',
    language: 'my',
  },
];

describe('Chat Endpoint Validation, Fallback & Source URLs', () => {
  it('rejects empty or invalid chat requests with 400', async () => {
    const retrieval = new SqliteFtsRetrievalProvider(':memory:');
    const { app } = createApp({
      config: loadConfig({ AI_PROVIDER: 'mock' }),
      retrieval,
    });

    const emptyRes = await request(app).post('/chat').send({ message: '   ' });
    expect(emptyRes.status).toBe(400);

    const badLang = await request(app).post('/chat').send({ message: 'Hello', language: 'fr' });
    expect(badLang.status).toBe(400);
    retrieval.close();
  });

  it('returns source links when matching article exists', async () => {
    const retrieval = new SqliteFtsRetrievalProvider(':memory:');
    retrieval.upsertArticles(sampleArticles);
    const { app } = createApp({
      config: loadConfig({ AI_PROVIDER: 'mock' }),
      retrieval,
    });

    const res = await request(app).post('/chat').send({
      message: 'What is Azure Storage?',
      language: 'en',
    });

    expect(res.status).toBe(200);
    expect(res.body.language).toBe('en');
    expect(res.body.conversationId).toBeTruthy();
    expect(res.body.sources).toEqual([
      {
        title: 'Azure Storage Basics',
        url: 'https://mindgnite.com/azure-storage-basics/',
        category: 'Azure',
      },
    ]);
    expect(res.body.answer).toContain('https://mindgnite.com/azure-storage-basics/');
    retrieval.close();
  });

  it('returns safe no-source fallback when no article matches', async () => {
    const retrieval = new SqliteFtsRetrievalProvider(':memory:');
    retrieval.upsertArticles(sampleArticles);
    const { app } = createApp({
      config: loadConfig({ AI_PROVIDER: 'mock' }),
      retrieval,
    });

    const enRes = await request(app).post('/chat').send({
      message: 'What is quantum teleportation?',
      language: 'en',
    });
    expect(enRes.status).toBe(200);
    expect(enRes.body.sources).toEqual([]);
    expect(enRes.body.answer).toContain('does not currently contain enough information');

    const myRes = await request(app).post('/chat').send({
      message: 'ကွမ်တမ် တယ်လီပို့တေးရှင်း ဆိုတာ ဘာလဲ',
      language: 'auto',
    });
    expect(myRes.status).toBe(200);
    expect(myRes.body.language).toBe('my');
    expect(myRes.body.sources).toEqual([]);
    expect(myRes.body.answer).toContain('Mindgnite');
    retrieval.close();
  });
});
