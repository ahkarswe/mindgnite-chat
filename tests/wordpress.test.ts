import { describe, expect, it } from 'vitest';
import { WordPressService } from '../backend/src/services/wordpress.service';

describe('WordPress Service Pagination, Filtering & Timeouts', () => {
  it('fetches paginated posts and pages, deduplicates, and filters non-public/ignored URLs', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/categories')) {
        return new Response(JSON.stringify([{ id: 5, name: 'Cloud' }]), {
          status: 200,
          headers: { 'x-wp-totalpages': '1' },
        });
      }
      if (url.includes('/posts') && url.includes('page=1')) {
        return new Response(
          JSON.stringify([
            {
              id: 1,
              status: 'publish',
              link: 'https://mindgnite.com/aws-iam-guide/',
              date: '2026-01-01',
              modified: '2026-01-02',
              title: { rendered: 'AWS IAM Guide' },
              content: { rendered: '<p>IAM controls access to AWS resources.</p>' },
              excerpt: { rendered: 'IAM guide' },
              categories: [5],
            },
            {
              id: 2,
              status: 'draft',
              link: 'https://mindgnite.com/draft-post/',
              title: { rendered: 'Draft' },
              content: { rendered: '<p>Should be ignored</p>' },
            },
          ]),
          { status: 200, headers: { 'x-wp-totalpages': '2' } }
        );
      }
      if (url.includes('/posts') && url.includes('page=2')) {
        return new Response(
          JSON.stringify([
            {
              id: 3,
              status: 'publish',
              link: 'https://mindgnite.com/terraform-intro/',
              date: '2026-01-03',
              modified: '2026-01-03',
              title: { rendered: 'Terraform Intro' },
              content: { rendered: '<p>Terraform is an IaC tool.</p>' },
              categories: [5],
            },
            {
              id: 4,
              status: 'publish',
              link: 'https://mindgnite.com/wp-admin/secret',
              title: { rendered: 'Admin' },
              content: { rendered: '<p>Ignored</p>' },
            },
          ]),
          { status: 200, headers: { 'x-wp-totalpages': '2' } }
        );
      }
      if (url.includes('/pages')) {
        return new Response(
          JSON.stringify([
            {
              id: 10,
              status: 'publish',
              link: 'https://mindgnite.com/about/',
              title: { rendered: 'About Mindgnite' },
              content: { rendered: '<p>Mindgnite teaches cloud and DevOps.</p>' },
            },
          ]),
          { status: 200, headers: { 'x-wp-totalpages': '1' } }
        );
      }
      return new Response('[]', { status: 200 });
    };

    const wp = new WordPressService({
      apiBase: 'https://mindgnite.com/wp-json/wp/v2',
      baseUrl: 'https://mindgnite.com',
      fetchImpl: mockFetch,
    });

    const articles = await wp.fetchAllContent();
    expect(articles.map((a) => a.id)).toEqual(['post:1', 'post:3', 'page:10']);
    expect(articles[0].category).toBe('Cloud');
  });

  it('aborts and retries on WordPress API timeout', async () => {
    let attempts = 0;
    const slowFetch: typeof fetch = (_input, init) => {
      attempts += 1;
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new Error('Aborted due to timeout'));
        });
      });
    };

    const wp = new WordPressService({
      apiBase: 'https://mindgnite.com/wp-json/wp/v2',
      baseUrl: 'https://mindgnite.com',
      timeoutMs: 30,
      maxRetries: 1,
      fetchImpl: slowFetch,
    });

    await expect(wp.fetchAllContent()).rejects.toThrow(/timeout/i);
    expect(attempts).toBeGreaterThanOrEqual(2);
  });
});
