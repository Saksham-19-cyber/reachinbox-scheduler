import { Worker } from "bullmq";
import { env } from "./config/env";
import { createRedisConnection } from "./lib/redis";
import { prisma } from "./lib/prisma";
import { logger } from "./lib/logger";
import { EMAIL_QUEUE, EmailJobData } from "./queues/emailQueue";
import { processEmail } from "./workers/processEmail";
import { recoverPendingJobs } from "./services/scheduler";
import { ensureIndex } from "./services/search";

const log = logger("worker");

async function main() {
  await ensureIndex();
  await recoverPendingJobs();

  const worker = new Worker<EmailJobData>(EMAIL_QUEUE, processEmail, {
    connection: createRedisConnection(),
    concurrency: env.WORKER_CONCURRENCY,
    // Global (Redis-backed) limiter: at most 1 send per MIN_DELAY window across ALL workers
    // and instances → enforces the minimum delay between individual sends.
    ...(env.MIN_DELAY_BETWEEN_EMAILS_MS > 0
      ? { limiter: { max: 1, duration: env.MIN_DELAY_BETWEEN_EMAILS_MS } }
      : {}),
    // A job whose worker died is picked up again; processEmail's status checks keep it idempotent.
    stalledInterval: 30_000,
    maxStalledCount: 1,
  });

  worker.on("ready", () =>
    log.info(
      `Worker ready (concurrency=${env.WORKER_CONCURRENCY}, minDelay=${env.MIN_DELAY_BETWEEN_EMAILS_MS}ms, ` +
        `perSenderHourly=${env.MAX_EMAILS_PER_HOUR_PER_SENDER})`
    )
  );
  worker.on("failed", (job, err) => log.warn(`Job ${job?.id} failed: ${err.message}`));
  worker.on("error", (err) => log.error("Worker error", err));

  const shutdown = async (sig: string) => {
    log.info(`${sig} received — finishing in-flight jobs, then exiting`);
    await worker.close(); // waits for active jobs; delayed jobs stay safely in Redis
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  log.error("Worker failed to start", err);
  process.exit(1);
});
