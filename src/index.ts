// Must be the first import so env vars are loaded before any config module reads them.
import "dotenv/config";

import app from "./app.js";
import prisma from "./lib/prisma.js";
import { connectWithRetry } from "./lib/db-health.js";
import { env } from "./config/env.js";
import { closeLoginRateLimitRedis } from "./middleware/login-rate-limit.middleware.js";

const PORT = env.PORT;

// Fail fast, with a clear message, if the database is unreachable at startup.
try {
  await connectWithRetry();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

const server = app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});

let shuttingDown = false;

const shutdown = async (exitCode = 0): Promise<void> => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("Shutting down...");

  // Never hang forever on stuck connections.
  const forceExit = setTimeout(() => process.exit(1), 10_000);
  forceExit.unref();

  try {
    // Stop accepting requests and let in-flight ones finish before touching the DB.
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeIdleConnections();
    });
    await prisma.$disconnect();
    await closeLoginRateLimitRedis();
  } catch (error) {
    console.error("Error during shutdown:", error);
    exitCode = 1;
  }
  process.exit(exitCode);
};

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection:", reason);
});
process.on("uncaughtException", (error) => {
  console.error("Uncaught exception:", error);
  void shutdown(1);
});
