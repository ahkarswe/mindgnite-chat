import cors from 'cors';
import express, { Express } from 'express';
import helmet from 'helmet';
import { AppConfig, config as defaultConfig } from './config';
import { errorHandler } from './middleware/error-handler';
import { createRateLimiter } from './middleware/rate-limit';
import { requestIdMiddleware } from './middleware/request-id';
import { createChatRouter } from './routes/chat.routes';
import { createHealthRouter } from './routes/health.routes';
import { createSyncRouter } from './routes/sync.routes';
import { AIProvider, createAIProvider } from './services/ai.service';
import { ConversationService } from './services/conversation.service';
import { RetrievalProvider, SqliteFtsRetrievalProvider } from './services/retrieval.service';
import { WordPressService } from './services/wordpress.service';

export interface AppDependencies {
  config?: AppConfig;
  retrieval?: RetrievalProvider;
  wordpress?: WordPressService;
  ai?: AIProvider;
  conversations?: ConversationService;
}

export function createApp(deps: AppDependencies = {}): {
  app: Express;
  retrieval: RetrievalProvider;
} {
  const cfg = deps.config ?? defaultConfig;
  const retrieval = deps.retrieval ?? new SqliteFtsRetrievalProvider(cfg.sqliteDbPath);
  const wordpress =
    deps.wordpress ??
    new WordPressService({
      apiBase: cfg.wordpressApiBase,
      baseUrl: cfg.wordpressBaseUrl,
      timeoutMs: cfg.wpRequestTimeoutMs,
      maxRetries: cfg.wpMaxRetries,
    });
  const ai = deps.ai ?? createAIProvider(cfg);
  const conversations = deps.conversations ?? new ConversationService();

  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(requestIdMiddleware(cfg.logLevel));
  app.use(
    cors({
      origin(origin, callback) {
        // Allow server-to-server / curl calls with no Origin header, or explicitly allowlisted origins
        if (!origin || cfg.allowedOrigins.includes(origin.replace(/\/+$/, ''))) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
      maxAge: 600,
    })
  );
  app.use(express.json({ limit: cfg.maxRequestBodySize }));

  app.use(createHealthRouter(retrieval));
  app.use('/chat', createRateLimiter(cfg.rateLimitPerMinute));
  app.use(createChatRouter({ retrieval, ai, conversations }));
  app.use(
    createSyncRouter({
      syncToken: cfg.syncToken,
      wordpress,
      retrieval,
    })
  );

  app.use((req, res) => {
    res.status(404).json({
      error: 'Not found.',
      requestId: req.requestId,
    });
  });

  app.use(errorHandler);

  return { app, retrieval };
}

if (require.main === module) {
  const { app, retrieval } = createApp();
  const server = app.listen(defaultConfig.port, '0.0.0.0', () => {
    console.log(
      JSON.stringify({
        level: 'info',
        message: `Mindgnite chatbot backend listening on port ${defaultConfig.port}`,
        aiProvider: defaultConfig.aiProvider,
        indexedArticles: retrieval.count(),
      })
    );
  });

  const shutdown = () => {
    server.close(() => {
      retrieval.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
