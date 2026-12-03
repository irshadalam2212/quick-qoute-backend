import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({
  // Slow-query and connection problems show up as warnings/errors in the server log.
  log: [
    { emit: "stdout", level: "warn" },
    { emit: "stdout", level: "error" },
  ],
  // Fail a stuck transaction instead of holding a pooled connection indefinitely.
  transactionOptions: { maxWait: 5_000, timeout: 15_000 },
});

export default prisma;
