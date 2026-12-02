export type SupportedLanguage = 'my' | 'en';
export type RequestedLanguage = SupportedLanguage | 'auto';

export interface ArticleRecord {
  id: string;
  wpId: number;
  type: 'post' | 'page';
  title: string;
  content: string;
  excerpt: string;
  url: string;
  category: string;
  publishedAt: string;
  modifiedAt: string;
  language: SupportedLanguage;
}

export interface ArticleSource {
  title: string;
  url: string;
  category: string;
}

export interface RetrievalResult {
  article: ArticleRecord;
  score: number;
  snippet: string;
}

export interface ChatRequest {
  message: string;
  conversationId?: string;
  language: RequestedLanguage;
}

export interface ChatResponse {
  answer: string;
  language: SupportedLanguage;
  sources: ArticleSource[];
  conversationId: string;
}

export interface ConversationMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

export interface SyncStatus {
  totalArticles: number;
  lastSyncedAt: string | null;
  lastSyncDurationMs: number | null;
  lastError: string | null;
  isSyncing: boolean;
}
