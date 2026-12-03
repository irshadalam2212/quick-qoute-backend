import { checkDatabase } from "../lib/db-health.js";
import { pingRedis } from "../middleware/login-rate-limit.middleware.js";
import { ApiResponse } from "../utils/apiresponse.js";
import { asyncHandler } from "../utils/asynchandler.js";

/** Liveness: the process is up. Never touches dependencies, so a DB blip cannot restart the app. */
const healthCheck = asyncHandler(async (_req, res) => {
  res.status(200).json(new ApiResponse(200));
});

/**
 * Readiness: can this instance serve traffic? The database is required. Redis only backs
 * rate limiting (which falls back to memory), so its outage reports "degraded", not failure.
 */
const readinessCheck = asyncHandler(async (_req, res) => {
  const [databaseUp, redis] = await Promise.all([checkDatabase(), pingRedis()]);
  const data = {
    database: databaseUp ? "ok" : "unavailable",
    redis,
    degraded: redis === "unavailable",
  };
  res.setHeader("Cache-Control", "no-store");
  if (!databaseUp) {
    return res.status(503).json({ code: 503, success: false, message: "Database unavailable", data });
  }
  return res.status(200).json(new ApiResponse(200, data, data.degraded ? "Ready (degraded)" : "Ready"));
});

export { healthCheck, readinessCheck };
