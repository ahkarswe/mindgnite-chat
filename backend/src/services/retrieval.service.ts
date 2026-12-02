import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { ArticleRecord, RetrievalResult } from '../types';

export interface RetrievalProvider {
  upsertArticles(articles: ArticleRecord[]): void;
  search(query: string, limit?: number): RetrievalResult[];
  count(): number;
  clear(): void;
  close(): void;
}

function buildSafeFtsQuery(rawQuery: string): string {
  const cleaned = rawQuery
    .replace(/["'*(){}[\]:^~+-]/g, ' ')
    .trim();
  const tokens = cleaned
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) return '';
  return tokens.map((t) => `"${t}"`).join(' OR ');
}

function makeSnippet(content: string, query: string, maxLen = 450): string {
  if (content.length <= maxLen) return content;
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  const lower = content.toLowerCase();

  let bestIndex = 0;
  for (const term of terms) {
    const idx = lower.indexOf(term);
    if (idx !== -1) {
      bestIndex = Math.max(0, idx - 80);
      break;
    }
  }

  const slice = content.slice(bestIndex, bestIndex + maxLen).trim();
  return bestIndex > 0 ? `...${slice}...` : `${slice}...`;
}

export class SqliteFtsRetrievalProvider implements RetrievalProvider {
  private readonly db: Database.Database;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS articles (
        id TEXT PRIMARY KEY,
        wp_id INTEGER NOT NULL,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        excerpt TEXT NOT NULL,
        url TEXT NOT NULL UNIQUE,
        category TEXT NOT NULL,
        published_at TEXT NOT NULL,
        modified_at TEXT NOT NULL,
        language TEXT NOT NULL
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS articles_fts USING fts5(
        id UNINDEXED,
        title,
        content,
        category,
        tokenize = 'unicode61'
      );
    `);
  }

  upsertArticles(articles: ArticleRecord[]): void {
    const insertArticle = this.db.prepare(`
      INSERT INTO articles (id, wp_id, type, title, content, excerpt, url, category, published_at, modified_at, language)
      VALUES (@id, @wpId, @type, @title, @content, @excerpt, @url, @category, @publishedAt, @modifiedAt, @language)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        content = excluded.content,
        excerpt = excluded.excerpt,
        url = excluded.url,
        category = excluded.category,
        published_at = excluded.published_at,
        modified_at = excluded.modified_at,
        language = excluded.language
    `);

    const deleteFts = this.db.prepare(`DELETE FROM articles_fts WHERE id = ?`);
    const insertFts = this.db.prepare(`
      INSERT INTO articles_fts (id, title, content, category)
      VALUES (@id, @title, @content, @category)
    `);

    const tx = this.db.transaction((items: ArticleRecord[]) => {
      for (const article of items) {
        insertArticle.run(article);
        deleteFts.run(article.id);
        insertFts.run({
          id: article.id,
          title: article.title,
          content: article.content,
          category: article.category,
        });
      }
    });

    tx(articles);
  }

  search(query: string, limit = 4): RetrievalResult[] {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const ftsQuery = buildSafeFtsQuery(trimmed);
    if (ftsQuery) {
      const ftsStmt = this.db.prepare(`
        SELECT
          a.id, a.wp_id AS wpId, a.type, a.title, a.content, a.excerpt,
          a.url, a.category, a.published_at AS publishedAt,
          a.modified_at AS modifiedAt, a.language,
          bm25(articles_fts, 10.0, 1.0, 3.0) AS rank
        FROM articles_fts
        JOIN articles a ON a.id = articles_fts.id
        WHERE articles_fts MATCH ?
        ORDER BY rank ASC
        LIMIT ?
      `);

      const rows = ftsStmt.all(ftsQuery, limit) as Array<ArticleRecord & { rank: number }>;
      if (rows.length > 0) {
        return rows.map((row) => ({
          article: {
            id: row.id,
            wpId: row.wpId,
            type: row.type,
            title: row.title,
            content: row.content,
            excerpt: row.excerpt,
            url: row.url,
            category: row.category,
            publishedAt: row.publishedAt,
            modifiedAt: row.modifiedAt,
            language: row.language,
          },
          score: Math.abs(row.rank),
          snippet: makeSnippet(row.content, trimmed),
        }));
      }
    }

    // Fallback substring search for Myanmar phrases or short terms where unicode61 tokenization may not split words
    const tokens = trimmed.split(/\s+/).filter((t) => t.length >= 2).slice(0, 4);
    if (tokens.length === 0) return [];

    const conditions = tokens
      .map(() => `(title LIKE ? OR content LIKE ? OR category LIKE ?)`)
      .join(' OR ');
    const params: Array<string | number> = [];
    for (const token of tokens) {
      const pattern = `%${token}%`;
      params.push(pattern, pattern, pattern);
    }
    params.push(limit);

    const fallbackStmt = this.db.prepare(`
      SELECT
        id, wp_id AS wpId, type, title, content, excerpt,
        url, category, published_at AS publishedAt,
        modified_at AS modifiedAt, language
      FROM articles
      WHERE ${conditions}
      LIMIT ?
    `);

    const fallbackRows = fallbackStmt.all(...params) as ArticleRecord[];
    return fallbackRows.map((article, idx) => ({
      article,
      score: 1 / (idx + 1),
      snippet: makeSnippet(article.content, trimmed),
    }));
  }

  count(): number {
    const row = this.db.prepare(`SELECT COUNT(*) AS cnt FROM articles`).get() as { cnt: number };
    return row.cnt;
  }

  clear(): void {
    this.db.exec(`DELETE FROM articles_fts; DELETE FROM articles;`);
  }

  close(): void {
    this.db.close();
  }
}
