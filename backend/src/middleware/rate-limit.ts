import { NextFunction, Request, Response } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(maxPerMinute: number) {
  const buckets = new Map<string, Bucket>();
  const windowMs = 60_000;

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const existing = buckets.get(clientIp);

    if (!existing || existing.resetAt <= now) {
      buckets.set(clientIp, { count: 1, resetAt: now + windowMs });
      res.setHeader('X-RateLimit-Limit', String(maxPerMinute));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxPerMinute - 1)));
      next();
      return;
    }

    existing.count += 1;
    const remaining = Math.max(0, maxPerMinute - existing.count);
    res.setHeader('X-RateLimit-Limit', String(maxPerMinute));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (existing.count > maxPerMinute) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'Too many requests. Please wait a moment before trying again.',
        requestId: req.requestId,
      });
      return;
    }

    // Periodic cleanup when map grows
    if (buckets.size > 1000) {
      for (const [ip, bucket] of buckets.entries()) {
        if (bucket.resetAt <= now) buckets.delete(ip);
      }
    }

    next();
  };
}
