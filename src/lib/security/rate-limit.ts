interface RateLimitBucket {
  timestamps: number[];
}

const globalForRateLimit = globalThis as unknown as {
  __aetherRateLimitBuckets?: Map<string, RateLimitBucket>;
};

const buckets =
  globalForRateLimit.__aetherRateLimitBuckets ??
  new Map<string, RateLimitBucket>();

if (!globalForRateLimit.__aetherRateLimitBuckets) {
  globalForRateLimit.__aetherRateLimitBuckets = buckets;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs = 60_000,
): RateLimitResult {
  const now = Date.now();
  const windowStart = now - windowMs;
  const existing = buckets.get(key);
  const recent = existing
    ? existing.timestamps.filter((ts) => ts > windowStart)
    : [];

  if (recent.length >= limit) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, { timestamps: recent });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  recent.push(now);
  buckets.set(key, { timestamps: recent });

  // Opportunistic prune so memory never grows unboundedly
  if (buckets.size > 5000) {
    for (const [entryKey, bucket] of buckets.entries()) {
      if (bucket.timestamps.every((ts) => ts <= windowStart)) {
        buckets.delete(entryKey);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - recent.length),
    retryAfterSeconds: 0,
  };
}

export function getClientIdentifier(request: Request, userId?: string): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const ip = forwardedFor?.split(",")[0]?.trim() || "local";
  return userId ? `${userId}:${ip}` : ip;
}
