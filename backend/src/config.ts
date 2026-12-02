import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

export interface AppConfig {
  port: number;
  aiProvider: 'openai' | 'gemini' | 'mock';
  aiApiKey: string;
  aiModel: string;
  aiBaseUrl: string;
  wordpressBaseUrl: string;
  wordpressApiBase: string;
  allowedOrigins: string[];
  syncToken: string;
  rateLimitPerMinute: number;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  sqliteDbPath: string;
  maxRequestBodySize: string;
  maxOutputChars: number;
  wpRequestTimeoutMs: number;
  wpMaxRetries: number;
}

function parseOrigins(raw: string | undefined): string[] {
  if (!raw) return ['https://mindgnite.com'];
  return raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function parseProvider(raw: string | undefined): 'openai' | 'gemini' | 'mock' {
  const normalized = (raw || 'mock').toLowerCase().trim();
  if (normalized === 'openai' || normalized === 'gemini' || normalized === 'mock') {
    return normalized;
  }
  return 'mock';
}

function parseLogLevel(raw: string | undefined): 'debug' | 'info' | 'warn' | 'error' {
  const normalized = (raw || 'info').toLowerCase().trim();
  if (normalized === 'debug' || normalized === 'info' || normalized === 'warn' || normalized === 'error') {
    return normalized;
  }
  return 'info';
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const port = Number(env.PORT || 3000);
  const rateLimit = Number(env.RATE_LIMIT_PER_MINUTE || 20);

  return {
    port: Number.isFinite(port) && port > 0 ? port : 3000,
    aiProvider: parseProvider(env.AI_PROVIDER),
    aiApiKey: (env.AI_API_KEY || '').trim(),
    aiModel: (env.AI_MODEL || 'gpt-4o-mini').trim(),
    aiBaseUrl: (env.AI_BASE_URL || 'https://api.openai.com/v1').trim().replace(/\/+$/, ''),
    wordpressBaseUrl: (env.WORDPRESS_BASE_URL || 'https://mindgnite.com').trim().replace(/\/+$/, ''),
    wordpressApiBase: (env.WORDPRESS_API_BASE || 'https://mindgnite.com/wp-json/wp/v2').trim().replace(/\/+$/, ''),
    allowedOrigins: parseOrigins(env.ALLOWED_ORIGINS),
    syncToken: (env.SYNC_TOKEN || '').trim(),
    rateLimitPerMinute: Number.isFinite(rateLimit) && rateLimit > 0 ? rateLimit : 20,
    logLevel: parseLogLevel(env.LOG_LEVEL),
    sqliteDbPath: env.SQLITE_DB_PATH || path.resolve(process.cwd(), 'data', 'mindgnite.db'),
    maxRequestBodySize: '16kb',
    maxOutputChars: 3500,
    wpRequestTimeoutMs: 10000,
    wpMaxRetries: 2,
  };
}

export const config = loadConfig();
