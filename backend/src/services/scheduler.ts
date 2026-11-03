import { EmailStatus } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { enqueueEmails } from "../queues/emailQueue";
import { indexEmails } from "./search";
import { logger } from "../lib/logger";

const log = logger("scheduler");

export interface ScheduleInput {
  senderId: string;
  subject: string;
  body: string;
  recipients: string[];
  startTime: Date;
  delayBetweenEmailsMs: number;
  hourlyLimit: number;
}

/**
 * 1. Persist campaign + one EmailJob row per recipient (Postgres = source of truth).
 * 2. Each email i gets scheduledAt = startTime + i * delay (the per-campaign spacing).
 * 3. Index rows in Elasticsearch, then enqueue a BullMQ delayed job per row (jobId = row id).
 * If step 3 is interrupted, recoverPendingJobs() re-enqueues on next boot — jobIds make it safe.
 */
export async function scheduleCampaign(userId: string, input: ScheduleInput) {
  const sender = await prisma.sender.findUnique({ where: { id: input.senderId } });
  if (!sender) throw Object.assign(new Error("Unknown sender"), { status: 400 });

  const recipients = [...new Set(input.recipients.map((r) => r.trim().toLowerCase()))];
  const start = Math.max(input.startTime.getTime(), Date.now());

  const campaign = await prisma.campaign.create({
    data: {
      userId,
      senderId: sender.id,
      subject: input.subject,
      body: input.body,
      startTime: new Date(start),
      delayMs: input.delayBetweenEmailsMs,
      hourlyLimit: input.hourlyLimit,
      totalCount: recipients.length,
    },
  });

  const CHUNK = 1000;
  for (let i = 0; i < recipients.length; i += CHUNK) {
    const rows = await prisma.emailJob.createManyAndReturn({
      data: recipients.slice(i, i + CHUNK).map((recipient, j) => ({
        campaignId: campaign.id,
        userId,
        senderId: sender.id,
        recipient,
        subject: input.subject,
        body: input.body,
        status: EmailStatus.SCHEDULED,
        scheduledAt: new Date(start + (i + j) * input.delayBetweenEmailsMs),
      })),
    });
    await indexEmails(rows.map((r) => ({ ...r, senderEmail: sender.email })));
    await enqueueEmails(rows);
  }

  log.info(`Campaign ${campaign.id}: ${recipients.length} emails scheduled from ${new Date(start).toISOString()}`);
  return { campaignId: campaign.id, count: recipients.length, firstSendAt: new Date(start) };
}

/**
 * Startup reconciliation. Redis (AOF) normally keeps all delayed jobs across restarts,
 * but if Redis was flushed or an enqueue was interrupted, any row still pending in Postgres
 * is re-added. Existing jobIds are ignored by BullMQ, so nothing is ever duplicated.
 */
export async function recoverPendingJobs() {
  let cursor: string | undefined;
  let total = 0;
  for (;;) {
    const batch = await prisma.emailJob.findMany({
      where: { status: { in: [EmailStatus.SCHEDULED, EmailStatus.RATE_LIMITED] } },
      select: { id: true, scheduledAt: true },
      orderBy: { id: "asc" },
      take: 1000,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    if (!batch.length) break;
    await enqueueEmails(batch);
    total += batch.length;
    cursor = batch[batch.length - 1].id;
  }
  log.info(`Recovery check complete: ${total} pending email(s) verified in queue`);
}
