import type { RequestHandler } from "express";
import { createClient } from "redis";
import { env } from "../config/env.js";
import { ApiError } from "../utils/apierror.js";

const redis = env.REDIS_URL
  ? createClient({
      url: env.REDIS_URL,
      socket: { connectTimeout: 1000, reconnectStrategy: false },
    })
  : null;
let connectPromise: Promise<void> | undefined;
let redisWarningLogged = false;
const localWindows = new Map<string, { count: number; expiresAt: number }>();

const incrementLocalWindow = (key: string, windowMs: number): number => {
  const now = Date.now();
  const current = localWindows.get(key);

  if (!current || current.expiresAt <= now) {
    localWindows.set(key, { count: 1, expiresAt: now + windowMs });

    // Bound memory use if a development server receives many distinct IPs.
    if (localWindows.size > 10_000) {
      for (const [entryKey, entry] of localWindows) {
        if (entry.expiresAt <= now) localWindows.delete(entryKey);
      }
      while (localWindows.size > 10_000) {
        const oldestKey = localWindows.keys().next().value;
        if (oldestKey === undefined) break;
        localWindows.delete(oldestKey);
      }
    }

    return 1;
  }

  current.count += 1;
  return current.count;
};

const warnRedisFallback = (error: unknown): void => {
  if (redisWarningLogged) return;
  redisWarningLogged = true;
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`Rate-limit Redis unavailable; using local development limits: ${message}`);
};

redis?.on("error", (error: Error) => {
  if (env.NODE_ENV === "development") {
    warnRedisFallback(error);
  } else {
    console.error("Rate-limit Redis error:", error.message);
  }
});

const ensureRedisConnected = async () => {
  if (!redis) throw new Error("Rate-limit Redis is not configured");
  if (redis.isOpen) return;
  connectPromise ??= redis.connect().then(() => undefined).finally(() => {
    connectPromise = undefined;
  });
  await connectPromise;
};

// Increment and set the expiry atomically so concurrent requests and multiple
// API instances share one fixed window per client IP.
const INCREMENT_WITH_EXPIRY = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then
    redis.call('PEXPIRE', KEYS[1], ARGV[1])
  end
  return count
`;

interface RateLimitOptions {
  name: string;
  windowMs: number;
  maxAttempts: number;
  limitMessage: string;
  unavailableMessage: string;
}

const createRateLimit = ({
  name,
  windowMs,
  maxAttempts,
  limitMessage,
  unavailableMessage,
}: RateLimitOptions): RequestHandler => {
  return async (req, _res, next) => {
    const clientKey = req.ip || req.socket.remoteAddress || "unknown";
    try {
      if (!redis) throw new Error("Rate-limit Redis is not configured");
      await ensureRedisConnected();
      const count = await redis.eval(INCREMENT_WITH_EXPIRY, {
        keys: [`rate-limit:${name}:${clientKey}`],
        arguments: [String(windowMs)],
      });
      if (Number(count) > maxAttempts) {
        throw new ApiError(429, limitMessage);
      }
      next();
    } catch (error) {
      if (error instanceof ApiError) return next(error);
      if (env.NODE_ENV !== "development") {
        return next(new ApiError(503, unavailableMessage));
      }

      warnRedisFallback(error);
      const count = incrementLocalWindow(`${name}:${clientKey}`, windowMs);
      if (count > maxAttempts) {
        return next(new ApiError(429, limitMessage));
      }
      next();
    }
  };
};

export const loginRateLimit = createRateLimit({
  name: "login",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 10,
  limitMessage: "Too many login attempts. Try again later.",
  unavailableMessage: "Login is temporarily unavailable.",
});

// Each registration can buffer two images, run bcrypt and upload to
// Cloudinary, so keep this much tighter than login.
export const registerRateLimit = createRateLimit({
  name: "register",
  windowMs: 60 * 60 * 1000,
  maxAttempts: 5,
  limitMessage: "Too many registration attempts. Try again later.",
  unavailableMessage: "Registration is temporarily unavailable.",
});

export const closeLoginRateLimitRedis = async (): Promise<void> => {
  if (redis?.isOpen) await redis.quit();
};
