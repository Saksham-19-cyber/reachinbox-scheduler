import { Queue } from "bullmq";
import { redis } from "../lib/redis";

export const EMAIL_QUEUE = "email-send";

export interface EmailJobData {
  emailJobId: string; // primary key of the EmailJob row (also used as BullMQ jobId)
}

export const emailQueue = new Queue<EmailJobData>(EMAIL_QUEUE, {
  connection: redis,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 30_000 },
    // keep history around for the Bull Board, but bounded
    removeOnComplete: { age: 24 * 3600, count: 5000 },
    removeOnFail: { age: 7 * 24 * 3600 },
  },
});

/**
 * Enqueue delayed jobs. jobId === EmailJob.id, so adding the same email twice is a no-op
 * in BullMQ — this is what makes scheduling + startup reconciliation idempotent.
 */
export async function enqueueEmails(items: { id: string; scheduledAt: Date }[]) {
  const CHUNK = 500;
  const now = Date.now();
  for (let i = 0; i < items.length; i += CHUNK) {
    const chunk = items.slice(i, i + CHUNK);
    await emailQueue.addBulk(
      chunk.map((e) => ({
        name: "send-email",
        data: { emailJobId: e.id },
        opts: { jobId: e.id, delay: Math.max(0, e.scheduledAt.getTime() - now) },
      }))
    );
  }
}
