// Fixed-window rate limiter for write endpoints (PRD section 9.3 "abuse prevention").
// In-memory is enough for one web instance; with several instances this moves to Render Key Value
// (same INCR + EXPIRE pattern), which is why the key format is Redis-friendly.
export type Limit = { max: number; windowMs: number };

export class RateLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();
  constructor(private now: () => number = Date.now) {}

  /** Returns seconds to wait, or 0 when the request is allowed. */
  take(key: string, limit: Limit): number {
    const t = this.now();
    const cur = this.hits.get(key);
    if (!cur || cur.resetAt <= t) {
      this.hits.set(key, { count: 1, resetAt: t + limit.windowMs });
      if (this.hits.size > 50_000) this.sweep(t);
      return 0;
    }
    if (cur.count >= limit.max) return Math.ceil((cur.resetAt - t) / 1000);
    cur.count++;
    return 0;
  }

  private sweep(t: number) {
    for (const [k, v] of this.hits) if (v.resetAt <= t) this.hits.delete(k);
  }
}

export const WRITE_LIMITS: Record<string, Limit> = {
  vote: { max: 30, windowMs: 60_000 },
  suggest: { max: 10, windowMs: 60_000 },
  bite: { max: 10, windowMs: 60_000 },
  login: { max: 20, windowMs: 60_000 },
  other: { max: 60, windowMs: 60_000 },
};
