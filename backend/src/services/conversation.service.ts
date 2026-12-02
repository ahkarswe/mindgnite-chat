import crypto from 'crypto';
import { ConversationMessage } from '../types';

export class ConversationService {
  private readonly store = new Map<string, { messages: ConversationMessage[]; updatedAt: number }>();
  private readonly maxMessagesPerConversation = 10;
  private readonly ttlMs = 30 * 60 * 1000; // 30 minutes

  getOrCreateId(conversationId?: string): string {
    const trimmed = conversationId?.trim();
    if (trimmed && /^[a-zA-Z0-9_-]{4,64}$/.test(trimmed)) {
      return trimmed;
    }
    return crypto.randomUUID();
  }

  getHistory(conversationId: string): ConversationMessage[] {
    this.pruneExpired();
    const entry = this.store.get(conversationId);
    return entry ? [...entry.messages] : [];
  }

  appendTurn(conversationId: string, userMessage: string, assistantMessage: string): void {
    this.pruneExpired();
    const now = Date.now();
    const existing = this.store.get(conversationId)?.messages ?? [];
    const updated: ConversationMessage[] = [
      ...existing,
      { role: 'user' as const, content: userMessage, timestamp: now },
      { role: 'assistant' as const, content: assistantMessage, timestamp: now },
    ].slice(-this.maxMessagesPerConversation);

    this.store.set(conversationId, { messages: updated, updatedAt: now });
  }

  clear(conversationId: string): void {
    this.store.delete(conversationId);
  }

  private pruneExpired(): void {
    const cutoff = Date.now() - this.ttlMs;
    for (const [id, entry] of this.store.entries()) {
      if (entry.updatedAt < cutoff) {
        this.store.delete(id);
      }
    }
  }
}
