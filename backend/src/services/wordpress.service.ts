import { ArticleRecord, SupportedLanguage } from '../types';

export interface WordPressServiceOptions {
  apiBase: string;
  baseUrl: string;
  timeoutMs?: number;
  maxRetries?: number;
  fetchImpl?: typeof fetch;
}

interface WpCategory {
  id: number;
  name: string;
}

interface WpPostOrPage {
  id: number;
  status?: string;
  link?: string;
  date?: string;
  modified?: string;
  title?: { rendered?: string };
  content?: { rendered?: string };
  excerpt?: { rendered?: string };
  categories?: number[];
  lang?: string;
}

interface WpSearchItem {
  id: number;
  title?: string;
  url?: string;
  type?: string;
  subtype?: string;
}

const MYANMAR_CHAR_REGEX = /[\u1000-\u109F\uA9E0-\uA9FF\uAA60-\uAA7F]/;

export function detectLanguage(text: string): SupportedLanguage {
  return MYANMAR_CHAR_REGEX.test(text) ? 'my' : 'en';
}

export function stripHtml(html: string): string {
  if (!html) return '';
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

const IGNORED_URL_PATTERNS = [
  /\/wp-admin/i,
  /\/wp-login/i,
  /\/feed\/?$/i,
  /\/comments\/?$/i,
  /\/author\//i,
  /[?&]s=/i,
  /\/search\//i,
];

export function isAllowedPublicUrl(url: string, baseUrl: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const base = new URL(baseUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.hostname !== base.hostname) return false;
    return !IGNORED_URL_PATTERNS.some((pattern) => pattern.test(url));
  } catch {
    return false;
  }
}

export class WordPressService {
  private readonly apiBase: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: WordPressServiceOptions) {
    this.apiBase = options.apiBase.replace(/\/+$/, '');
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? 10000;
    this.maxRetries = options.maxRetries ?? 2;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private async fetchWithRetry(url: string): Promise<Response> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const res = await this.fetchImpl(url, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'User-Agent': 'MindgniteChatbot/1.0 (read-only)',
          },
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (res.ok) {
          return res;
        }
        // Do not retry 4xx client errors (e.g. 400 out-of-range page, 404)
        if (res.status >= 400 && res.status < 500) {
          return res;
        }
        lastError = new Error(`WordPress API HTTP ${res.status}`);
      } catch (err) {
        clearTimeout(timer);
        lastError = err;
      }
    }
    throw lastError instanceof Error ? lastError : new Error('WordPress API request failed');
  }

  async fetchCategories(): Promise<Map<number, string>> {
    const map = new Map<number, string>();
    let page = 1;
    let totalPages = 1;

    while (page <= totalPages) {
      const url = `${this.apiBase}/categories?per_page=100&page=${page}`;
      const res = await this.fetchWithRetry(url);
      if (!res.ok) break;

      const headerPages = Number(res.headers.get('x-wp-totalpages') || '1');
      if (Number.isFinite(headerPages) && headerPages > 0) {
        totalPages = headerPages;
      }

      const items = (await res.json()) as WpCategory[];
      if (!Array.isArray(items) || items.length === 0) break;

      for (const cat of items) {
        if (typeof cat.id === 'number' && typeof cat.name === 'string') {
          map.set(cat.id, stripHtml(cat.name));
        }
      }
      page += 1;
    }

    return map;
  }

  async fetchAllContent(): Promise<ArticleRecord[]> {
    const categoryMap = await this.fetchCategories().catch(() => new Map<number, string>());
    const [posts, pages] = await Promise.all([
      this.fetchPaginatedResource('posts', categoryMap),
      this.fetchPaginatedResource('pages', categoryMap),
    ]);

    const seenUrls = new Set<string>();
    const deduped: ArticleRecord[] = [];

    for (const item of [...posts, ...pages]) {
      const normalizedUrl = item.url.replace(/\/+$/, '');
      if (seenUrls.has(normalizedUrl)) continue;
      seenUrls.add(normalizedUrl);
      deduped.push(item);
    }

    return deduped;
  }

  private async fetchPaginatedResource(
    resource: 'posts' | 'pages',
    categoryMap: Map<number, string>
  ): Promise<ArticleRecord[]> {
    const records: ArticleRecord[] = [];
    let page = 1;
    let totalPages = 1;

    while (page <= totalPages) {
      const url = `${this.apiBase}/${resource}?per_page=50&page=${page}&status=publish`;
      const res = await this.fetchWithRetry(url);
      if (!res.ok) {
        if (res.status === 400) break;
        throw new Error(`Failed to fetch WordPress ${resource}: HTTP ${res.status}`);
      }

      const headerPages = Number(res.headers.get('x-wp-totalpages') || '1');
      if (Number.isFinite(headerPages) && headerPages > 0) {
        totalPages = headerPages;
      }

      const items = (await res.json()) as WpPostOrPage[];
      if (!Array.isArray(items) || items.length === 0) break;

      for (const item of items) {
        if (item.status && item.status !== 'publish') continue;
        const itemUrl = (item.link || '').trim();
        if (!isAllowedPublicUrl(itemUrl, this.baseUrl)) continue;

        const title = stripHtml(item.title?.rendered || '');
        const content = stripHtml(item.content?.rendered || '');
        const excerpt = stripHtml(item.excerpt?.rendered || '');
        if (!title || !content) continue;

        const firstCatId = Array.isArray(item.categories) ? item.categories[0] : undefined;
        const category = (firstCatId !== undefined ? categoryMap.get(firstCatId) : undefined) || 'General';
        const language: SupportedLanguage =
          item.lang === 'my' || item.lang === 'en'
            ? item.lang
            : detectLanguage(`${title} ${content.slice(0, 300)}`);

        records.push({
          id: `${resource === 'posts' ? 'post' : 'page'}:${item.id}`,
          wpId: item.id,
          type: resource === 'posts' ? 'post' : 'page',
          title,
          content,
          excerpt: excerpt || content.slice(0, 240),
          url: itemUrl,
          category,
          publishedAt: item.date || '',
          modifiedAt: item.modified || item.date || '',
          language,
        });
      }

      page += 1;
    }

    return records;
  }

  async searchPublicEndpoint(query: string, limit = 5): Promise<WpSearchItem[]> {
    const encoded = encodeURIComponent(query.trim());
    if (!encoded) return [];
    const url = `${this.apiBase}/search?search=${encoded}&per_page=${Math.min(limit, 10)}`;
    const res = await this.fetchWithRetry(url);
    if (!res.ok) return [];
    const items = (await res.json()) as WpSearchItem[];
    return Array.isArray(items)
      ? items.filter((item) => item.url && isAllowedPublicUrl(item.url, this.baseUrl))
      : [];
  }
}
