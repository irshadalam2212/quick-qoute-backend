import prisma from "./prisma.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** True when the database answers a trivial query within the timeout. */
export const checkDatabase = async (timeoutMs = 3_000): Promise<boolean> => {
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      sleep(timeoutMs).then(() => {
        throw new Error("Database check timed out");
      }),
    ]);
    return true;
  } catch {
    return false;
  }
};

/**
 * Connects at startup with a few retries (managed databases can take a moment to wake
 * up or accept connections) and throws a clear error if it never succeeds.
 */
export const connectWithRetry = async (attempts = 5, baseDelayMs = 1_000): Promise<void> => {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      await prisma.$connect();
      if (await checkDatabase(5_000)) return;
      lastError = new Error("Connected, but the test query failed");
    } catch (error) {
      lastError = error;
    }
    if (attempt < attempts) {
      const delay = baseDelayMs * 2 ** (attempt - 1);
      console.warn(`Database not ready (attempt ${attempt}/${attempts}); retrying in ${delay}ms...`);
      await sleep(delay);
    }
  }
  const reason = lastError instanceof Error ? lastError.message.split("\n").pop() : String(lastError);
  throw new Error(`Could not connect to the database after ${attempts} attempts: ${reason}`);
};
