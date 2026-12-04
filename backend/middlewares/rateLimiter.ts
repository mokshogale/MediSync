import type { NextFunction, Request, Response } from 'express';
import { RateLimitError } from '../utils/errors.ts';

interface RateBucket {
  count: number;
  resetAt: number;
}

const MAX_BUCKETS = 10_000;
const rateBuckets = new Map<string, RateBucket>();

function pruneExpiredBuckets(now: number): void {
  if (rateBuckets.size < MAX_BUCKETS) return;
  for (const [k, bucket] of rateBuckets.entries()) {
    if (bucket.resetAt <= now) {
      rateBuckets.delete(k);
    }
  }
  // If still oversized under heavy flood, evict oldest entries
  while (rateBuckets.size >= MAX_BUCKETS) {
    const oldestKey = rateBuckets.keys().next().value;
    if (!oldestKey) break;
    rateBuckets.delete(oldestKey);
  }
}

export function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const ip = req.ip || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      pruneExpiredBuckets(now);
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      next(new RateLimitError());
      return;
    }
    next();
  };
}

export function resetRateLimiter(): void {
  rateBuckets.clear();
}
