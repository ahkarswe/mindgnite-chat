import { Router } from 'express';
import { z } from 'zod';
import { AIProvider, buildNoSourceFallback } from '../services/ai.service';
import { ConversationService } from '../services/conversation.service';
import { RetrievalProvider } from '../services/retrieval.service';
import { detectLanguage } from '../services/wordpress.service';
import { ArticleSource, ChatResponse, SupportedLanguage } from '../types';

const chatRequestSchema = z.object({
  message: z.string().trim().min(1, 'Message is required').max(1000, 'Message is too long (max 1000 chars)'),
  conversationId: z.string().trim().max(64).optional(),
  language: z.enum(['my', 'en', 'auto']).default('auto'),
});

export function createChatRouter(deps: {
  retrieval: RetrievalProvider;
  ai: AIProvider;
  conversations: ConversationService;
}): Router {
  const router = Router();

  router.post('/chat', async (req, res, next) => {
    try {
      const parsed = chatRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid chat request.',
          details: parsed.error.issues.map((i) => i.message),
          requestId: req.requestId,
        });
        return;
      }

      const { message, conversationId: rawConversationId, language: requestedLang } = parsed.data;
      const conversationId = deps.conversations.getOrCreateId(rawConversationId);
      const targetLanguage: SupportedLanguage =
        requestedLang === 'auto' ? detectLanguage(message) : requestedLang;

      const retrieved = deps.retrieval.search(message, 4);

      if (retrieved.length === 0) {
        const fallbackAnswer = buildNoSourceFallback(targetLanguage);
        deps.conversations.appendTurn(conversationId, message, fallbackAnswer);
        const payload: ChatResponse = {
          answer: fallbackAnswer,
          language: targetLanguage,
          sources: [],
          conversationId,
        };
        res.json(payload);
        return;
      }

      const history = deps.conversations.getHistory(conversationId);
      const answer = await deps.ai.generateAnswer({
        question: message,
        targetLanguage,
        retrieved,
        history,
      });

      const seenUrls = new Set<string>();
      const sources: ArticleSource[] = [];
      for (const item of retrieved) {
        if (seenUrls.has(item.article.url)) continue;
        seenUrls.add(item.article.url);
        sources.push({
          title: item.article.title,
          url: item.article.url,
          category: item.article.category,
        });
      }

      deps.conversations.appendTurn(conversationId, message, answer);

      const payload: ChatResponse = {
        answer,
        language: targetLanguage,
        sources,
        conversationId,
      };
      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
