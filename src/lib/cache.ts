import { Redis } from "@upstash/redis";

interface MemCacheEntry {
  value: unknown;
  expiresAt: number;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const MAX_L1_ENTRIES = 500;

declare global {
  var __regFormRedisClient: Redis | null | undefined;
  var __regFormMemCache: Map<string, MemCacheEntry> | undefined;
  var __regFormRateLimitMap: Map<string, RateLimitEntry> | undefined;
}

function getMemCache(): Map<string, MemCacheEntry> {
  if (!globalThis.__regFormMemCache) {
    globalThis.__regFormMemCache = new Map();
  }
  return globalThis.__regFormMemCache;
}

function getRateLimitMap(): Map<string, RateLimitEntry> {
  if (!globalThis.__regFormRateLimitMap) {
    globalThis.__regFormRateLimitMap = new Map();
  }
  return globalThis.__regFormRateLimitMap;
}

export function getRedis(): Redis | null {
  if (globalThis.__regFormRedisClient !== undefined) {
    return globalThis.__regFormRedisClient;
  }

  const url =
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";

  if (!url || !token) {
    globalThis.__regFormRedisClient = null;
    return null;
  }

  globalThis.__regFormRedisClient = new Redis({ url, token });
  return globalThis.__regFormRedisClient;
}

function setL1(key: string, value: unknown, ttlSeconds: number): void {
  const map = getMemCache();
  if (map.size >= MAX_L1_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
}

function getL1<T>(key: string): T | undefined {
  const map = getMemCache();
  const entry = map.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return undefined;
  }
  return entry.value as T;
}

/**
 * Two-tier read-through cache:
 * L1 = fast per-instance in-memory Map (short TTL)
 * L2 = distributed Upstash Redis (longer TTL)
 * L3 = Postgres / origin loader
 */
export async function cachedFetch<T>(
  key: string,
  loader: () => Promise<T>,
  options: { l1TtlSeconds?: number; redisTtlSeconds?: number } = {}
): Promise<T> {
  const l1Ttl = options.l1TtlSeconds ?? 15;
  const redisTtl = options.redisTtlSeconds ?? 120;

  // 1. L1 In-Memory hit
  const l1Hit = getL1<T>(key);
  if (l1Hit !== undefined) {
    return l1Hit;
  }

  // 2. L2 Upstash Redis hit
  const redis = getRedis();
  if (redis) {
    try {
      const redisHit = await redis.get<T>(key);
      if (redisHit !== null && redisHit !== undefined) {
        setL1(key, redisHit, l1Ttl);
        return redisHit;
      }
    } catch (err) {
      console.warn("[cache] Redis get failed, falling back to DB:", err);
    }
  }

  // 3. Origin DB load + backfill L1 & L2
  const fresh = await loader();
  setL1(key, fresh, l1Ttl);

  if (redis && fresh !== null && fresh !== undefined) {
    try {
      await redis.set(key, fresh, { ex: redisTtl });
    } catch (err) {
      console.warn("[cache] Redis set failed:", err);
    }
  }

  return fresh;
}

export async function invalidateCacheKeys(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const map = getMemCache();
  for (const k of keys) {
    map.delete(k);
  }
  const redis = getRedis();
  if (redis) {
    try {
      await redis.del(...keys);
    } catch (err) {
      console.warn("[cache] Redis del failed:", err);
    }
  }
}

export function clearL1ByPrefix(prefix: string): void {
  const map = getMemCache();
  for (const key of map.keys()) {
    if (key.startsWith(prefix)) {
      map.delete(key);
    }
  }
}

export const CACHE_KEYS = {
  ALL_STUDENTS: "reg:students:all",
  STUDENT_BY_BOARD: (boardRoll: string) =>
    `reg:student:board:${boardRoll.trim().toLowerCase()}`,
  STUDENT_BY_REF: (refNo: string) =>
    `reg:student:ref:${refNo.trim().toUpperCase()}`,
  ALL_INCHARGES: "reg:incharges:all",
  PENDING_CORRECTIONS: "reg:corr:pending",
  LATEST_CORRECTION: (refNo: string) =>
    `reg:corr:latest:${refNo.trim().toUpperCase()}`,
};

export async function invalidateStudentCaches(opts?: {
  referenceNo?: string;
  boardRollNumber?: string;
}): Promise<void> {
  const keys = [CACHE_KEYS.ALL_STUDENTS];
  if (opts?.referenceNo) {
    keys.push(CACHE_KEYS.STUDENT_BY_REF(opts.referenceNo));
  } else {
    clearL1ByPrefix("reg:student:ref:");
  }
  if (opts?.boardRollNumber) {
    keys.push(CACHE_KEYS.STUDENT_BY_BOARD(opts.boardRollNumber));
  } else {
    clearL1ByPrefix("reg:student:board:");
  }
  await invalidateCacheKeys(keys);
}

export async function invalidateInchargeCaches(): Promise<void> {
  await invalidateCacheKeys([CACHE_KEYS.ALL_INCHARGES]);
}

export async function invalidateCorrectionCaches(
  referenceNo?: string
): Promise<void> {
  const keys = [CACHE_KEYS.PENDING_CORRECTIONS];
  if (referenceNo) {
    keys.push(CACHE_KEYS.LATEST_CORRECTION(referenceNo));
  } else {
    clearL1ByPrefix("reg:corr:latest:");
  }
  await invalidateCacheKeys(keys);
}

/**
 * Distributed rate limiter backed by Upstash Redis with in-memory fallback.
 */
export async function checkRateLimit(
  key: string,
  maxRequests: number,
  windowSeconds: number
): Promise<{ allowed: boolean; remaining: number }> {
  const redis = getRedis();
  const fullKey = `rl:${key}`;

  if (redis) {
    try {
      const count = await redis.incr(fullKey);
      if (count === 1) {
        await redis.expire(fullKey, windowSeconds);
      }
      return {
        allowed: count <= maxRequests,
        remaining: Math.max(0, maxRequests - count),
      };
    } catch (err) {
      console.warn("[ratelimit] Redis failed, using in-memory fallback:", err);
    }
  }

  const map = getRateLimitMap();
  const now = Date.now();
  const existing = map.get(fullKey);

  if (!existing || now > existing.resetAt) {
    map.set(fullKey, { count: 1, resetAt: now + windowSeconds * 1000 });
    return { allowed: true, remaining: Math.max(0, maxRequests - 1) };
  }

  if (existing.count >= maxRequests) {
    return { allowed: false, remaining: 0 };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
  };
}
