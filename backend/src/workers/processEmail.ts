import { DelayedError, Job } from "bullmq";
import { EmailStatus } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { logger } from "../lib/logger";
import type { EmailJobData } from "../queues/emailQueue";
import { nextWindowSlot, reserveSendSlot, shouldNotifyLimit } from "../services/rateLimiter";
import { sendViaEthereal } from "../services/senders";
import { updateEmailDoc } from "../services/search";
import { notifyUser } from "../services/slack";

const log = logger("worker");

export async function processEmail(job: Job<EmailJobData>, token?: string) {
  const { emailJobId } = job.data;
  const email = await prisma.emailJob.findUnique({
    where: { id: emailJobId },
    include: { sender: true, campaign: true },
  });

  // ---- Idempotency guard 1: already finished → nothing to do ----
  if (!email) return { skipped: "missing" };
  if (email.status === EmailStatus.SENT || email.status === EmailStatus.FAILED) {
    return { skipped: email.status };
  }

  // ---- Crash during a previous send: delivery state unknown → at-most-once ----
  // (On a normal SMTP error we reset the row to SCHEDULED before rethrowing, so SENDING
  //  only survives if the process died mid-send.)
  if (email.status === EmailStatus.SENDING) {
    await prisma.emailJob.update({
      where: { id: email.id },
      data: { status: EmailStatus.FAILED, error: "Worker stopped mid-send; not retried to avoid a duplicate" },
    });
    await updateEmailDoc(email.id, { status: EmailStatus.FAILED });
    return { skipped: "uncertain" };
  }

  // ---- Hourly rate limit (Redis counters, safe across workers/instances) ----
  const { result, window } = await reserveSendSlot(email.senderId, email.campaignId, email.campaign.hourlyLimit);
  if (result !== "ok") {
    const scope = result === "sender_limit" ? `sender:${email.senderId}` : `campaign:${email.campaignId}`;
    const nextTs = await nextWindowSlot(scope, window);

    await prisma.emailJob.update({
      where: { id: email.id },
      data: { status: EmailStatus.RATE_LIMITED, scheduledAt: new Date(nextTs) },
    });
    await updateEmailDoc(email.id, { status: EmailStatus.RATE_LIMITED, scheduledAt: new Date(nextTs) });

    if (await shouldNotifyLimit(`${scope}:u:${email.userId}`, window)) {
      const limit = result === "sender_limit" ? env.MAX_EMAILS_PER_HOUR_PER_SENDER : email.campaign.hourlyLimit;
      const what = result === "sender_limit" ? "Sender" : "Campaign";
      await notifyUser(
        email.userId,
        `:warning: *${what} hourly limit reached* — remaining emails were moved to the next hour window.`,
        {
          Sender: email.sender.email,
          Campaign: email.campaign.subject,
          Limit: `${limit} emails / hour`,
          "Resumes at": new Date(nextTs).toUTCString(),
        }
      );
    }

    log.info(`${email.id} rate-limited (${result}) → ${new Date(nextTs).toISOString()}`);
    // Reschedule the SAME job (same jobId) — never dropped, never failed.
    await job.moveToDelayed(nextTs, token);
    throw new DelayedError();
  }

  // ---- Idempotency guard 2: atomic claim. Only one worker can flip the row to SENDING ----
  const claim = await prisma.emailJob.updateMany({
    where: { id: email.id, status: { in: [EmailStatus.SCHEDULED, EmailStatus.RATE_LIMITED] } },
    data: { status: EmailStatus.SENDING },
  });
  if (claim.count === 0) return { skipped: "claimed-elsewhere" };

  try {
    const { messageId, previewUrl } = await sendViaEthereal(email.sender, {
      emailJobId: email.id,
      to: email.recipient,
      subject: email.subject,
      html: email.body,
    });
    const sentAt = new Date();
    await prisma.emailJob.update({
      where: { id: email.id },
      data: { status: EmailStatus.SENT, sentAt, messageId, previewUrl, error: null },
    });
    await updateEmailDoc(email.id, { status: EmailStatus.SENT, sentAt });
    log.info(`Sent ${email.id} → ${email.recipient}`);
    return { messageId, previewUrl };
  } catch (err) {
    const finalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    const status = finalAttempt ? EmailStatus.FAILED : EmailStatus.SCHEDULED;
    await prisma.emailJob.update({
      where: { id: email.id },
      data: { status, error: (err as Error).message, ...(finalAttempt ? { sentAt: new Date() } : {}) },
    });
    await updateEmailDoc(email.id, { status });
    throw err; // BullMQ retries with exponential backoff
  }
}
