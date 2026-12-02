import { describe, expect, it } from 'vitest';
import { SqliteFtsRetrievalProvider } from '../backend/src/services/retrieval.service';
import { ArticleRecord } from '../backend/src/types';

describe('SQLite FTS5 Retrieval Ranking', () => {
  it('ranks title match higher than incidental body mention', () => {
    const retrieval = new SqliteFtsRetrievalProvider(':memory:');
    const articles: ArticleRecord[] = [
      {
        id: 'post:1',
        wpId: 1,
        type: 'post',
        title: 'Linux Networking Overview',
        content: 'Basic Linux commands. You can also deploy Docker containers on Linux servers.',
        excerpt: 'Linux networking',
        url: 'https://mindgnite.com/linux-networking/',
        category: 'Linux',
        publishedAt: '2026-01-01',
        modifiedAt: '2026-01-01',
        language: 'en',
      },
      {
        id: 'post:2',
        wpId: 2,
        type: 'post',
        title: 'Docker Containers Explained',
        content: 'Docker packages applications into portable containers with isolated dependencies.',
        excerpt: 'Docker explained',
        url: 'https://mindgnite.com/docker-explained/',
        category: 'Docker',
        publishedAt: '2026-01-02',
        modifiedAt: '2026-01-02',
        language: 'en',
      },
    ];

    retrieval.upsertArticles(articles);
    const results = retrieval.search('Docker', 2);

    expect(results.length).toBe(2);
    expect(results[0].article.id).toBe('post:2');
    retrieval.close();
  });
});
