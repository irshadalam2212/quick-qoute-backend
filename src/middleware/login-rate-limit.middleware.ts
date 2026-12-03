import type { Request, RequestHandler } from "express";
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

    // Bound memory use if the server receives many distinct keys.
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
  console.warn(
    `Rate-limit Redis unavailable; falling back to per-process in-memory limits: ${message}`,
  );
};

redis?.on("error", (error: Error) => warnRedisFallback(error));

const ensureRedisConnected = async () => {
  if (!redis) throw new Error("Rate-limit Redis is not configured");
  if (redis.isOpen) return;
  connectPromise ??= redis
    .connect()
    .then(() => undefined)
    .finally(() => {
      connectPromise = undefined;
    });
  await connectPromise;
};

// Increment and set the expiry atomically so concurrent requests and multiple
// API instances share one fixed window per client.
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
  /** Extra identity to throttle on besides the IP (e.g. the login email). */
  keyFn?: (req: Request) => string | undefined;
}

// After a failed attempt, skip Redis briefly so an outage does not add a connect
// timeout to every request.
const REDIS_RETRY_MS = 30_000;
let redisRetryAt = 0;

const increment = async (key: string, windowMs: number): Promise<number> => {
  if (redis && Date.now() >= redisRetryAt) {
    try {
      await ensureRedisConnected();
      const count = await redis.eval(INCREMENT_WITH_EXPIRY, {
        keys: [`rate-limit:${key}`],
        arguments: [String(windowMs)],
      });
      return Number(count);
    } catch (error) {
      // Redis outage must not take login/registration down with it; degrade to
      // per-process limits instead of failing closed for everyone.
      warnRedisFallback(error);
      redisRetryAt = Date.now() + REDIS_RETRY_MS;
    }
  }
  return incrementLocalWindow(key, windowMs);
};

const createRateLimit = ({
  name,
  windowMs,
  maxAttempts,
  limitMessage,
  keyFn,
}: RateLimitOptions): RequestHandler => {
  return async (req, _res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || "unknown";
      const keys = [`${name}:ip:${ip}`];
      const extra = keyFn?.(req);
      if (extra) keys.push(`${name}:id:${extra}`);

      const counts = await Promise.all(keys.map((key) => increment(key, windowMs)));
      if (counts.some((count) => count > maxAttempts)) {
        return next(new ApiError(429, limitMessage));
      }
      next();
    } catch (error) {
      next(error);
    }
  };
};

const emailKey = (req: Request): string | undefined => {
  const email = (req.body as { email?: unknown } | undefined)?.email;
  return typeof email === "string" && email.trim()
    ? email.trim().toLowerCase().slice(0, 191)
    : undefined;
};

export const loginRateLimit = createRateLimit({
  name: "login",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 10,
  limitMessage: "Too many login attempts. Try again later.",
  keyFn: emailKey,
});

// Each registration can buffer two images, run bcrypt and upload to
// Cloudinary, so keep this much tighter than login.
export const registerRateLimit = createRateLimit({
  name: "register",
  windowMs: 60 * 60 * 1000,
  maxAttempts: 5,
  limitMessage: "Too many registration attempts. Try again later.",
});

// Each guest login creates a throwaway account and workspace.
export const guestRateLimit = createRateLimit({
  name: "guest",
  windowMs: 60 * 60 * 1000,
  maxAttempts: 10,
  limitMessage: "Too many demo sessions started. Try again later.",
});

// Invitation links are bearer secrets; slow down guessing and account-creation abuse.
export const inviteRateLimit = createRateLimit({
  name: "invite",
  windowMs: 60 * 60 * 1000,
  maxAttempts: 30,
  limitMessage: "Too many invitation attempts. Try again later.",
});

// Customer-facing share links: opening is cheap, answering should be rare.
export const publicViewRateLimit = createRateLimit({
  name: "public-view",
  windowMs: 10 * 60 * 1000,
  maxAttempts: 120,
  limitMessage: "Too many requests. Try again in a few minutes.",
});

export const publicRespondRateLimit = createRateLimit({
  name: "public-respond",
  windowMs: 60 * 60 * 1000,
  maxAttempts: 20,
  limitMessage: "Too many responses from this address. Try again later.",
});

export const refreshRateLimit = createRateLimit({
  name: "refresh",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 60,
  limitMessage: "Too many token refresh attempts. Try again later.",
});

// Every call spends Gemini quota; throttle per signed-in user as well as per IP.
export const aiRateLimit = createRateLimit({
  name: "ai",
  windowMs: 10 * 60 * 1000,
  maxAttempts: 30,
  limitMessage: "Too many AI requests. Please wait a few minutes.",
  keyFn: (req) => (req.user ? String(req.user.id) : undefined),
});

/** Used by the readiness check: "not_configured", "ok" or "unavailable". */
export const pingRedis = async (): Promise<"not_configured" | "ok" | "unavailable"> => {
  if (!redis) return "not_configured";
  try {
    await ensureRedisConnected();
    await redis.ping();
    redisRetryAt = 0;
    return "ok";
  } catch {
    return "unavailable";
  }
};

export const closeLoginRateLimitRedis = async (): Promise<void> => {
  if (redis?.isOpen) await redis.quit();
};
