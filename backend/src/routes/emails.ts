import { Router } from "express";
import { EmailStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { asyncHandler } from "../middleware/errors";
import { AuthedRequest, requireAuth } from "../middleware/auth";
import { scheduleCampaign } from "../services/scheduler";
import { searchEmails } from "../services/search";
import { getSenderUsage } from "../services/rateLimiter";
import { logger } from "../lib/logger";

const log = logger("emails");
const router = Router();
router.use(requireAuth);

const SCHEDULED: EmailStatus[] = [EmailStatus.SCHEDULED, EmailStatus.RATE_LIMITED, EmailStatus.SENDING];
const SENT: EmailStatus[] = [EmailStatus.SENT, EmailStatus.FAILED];

const listSelect = {
  id: true,
  recipient: true,
  subject: true,
  body: true,
  status: true,
  scheduledAt: true,
  sentAt: true,
  error: true,
  sender: { select: { name: true, email: true } },
} satisfies Prisma.EmailJobSelect;

const truncate = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);

// ---------- Senders + limits (for the Compose screen) ----------
router.get(
  "/senders",
  asyncHandler(async (_req, res) => {
    const senders = await prisma.sender.findMany({
      select: { id: true, name: true, email: true },
      orderBy: { createdAt: "asc" },
    });
    const withUsage = await Promise.all(
      senders.map(async (s) => ({ ...s, sentThisHour: await getSenderUsage(s.id) }))
    );
    res.json({
      senders: withUsage,
      limits: {
        maxPerHourPerSender: env.MAX_EMAILS_PER_HOUR_PER_SENDER,
        maxCampaignHourlyLimit: env.MAX_CAMPAIGN_HOURLY_LIMIT,
        minDelayBetweenEmailsMs: env.MIN_DELAY_BETWEEN_EMAILS_MS,
        maxRecipients: env.MAX_RECIPIENTS_PER_REQUEST,
      },
    });
  })
);

// ---------- Schedule ----------
const scheduleSchema = z.object({
  senderId: z.string().min(1),
  subject: z.string().trim().min(1).max(300),
  body: z.string().min(1).max(100_000),
  recipients: z.array(z.string().trim().email()).min(1),
  startTime: z.coerce.date(),
  delayBetweenEmailsSec: z.coerce.number().int().min(0).max(3600),
  hourlyLimit: z.coerce.number().int().min(1),
});

router.post(
  "/campaigns",
  asyncHandler(async (req: AuthedRequest, res) => {
    const input = scheduleSchema.parse(req.body);
    if (input.recipients.length > env.MAX_RECIPIENTS_PER_REQUEST) {
      return res.status(400).json({ error: `Max ${env.MAX_RECIPIENTS_PER_REQUEST} recipients per request` });
    }
    if (input.hourlyLimit > env.MAX_CAMPAIGN_HOURLY_LIMIT) {
      return res.status(400).json({ error: `Hourly limit cannot exceed ${env.MAX_CAMPAIGN_HOURLY_LIMIT}` });
    }
    const result = await scheduleCampaign(req.userId!, {
      senderId: input.senderId,
      subject: input.subject,
      body: input.body,
      recipients: input.recipients,
      startTime: input.startTime,
      delayBetweenEmailsMs: input.delayBetweenEmailsSec * 1000,
      hourlyLimit: input.hourlyLimit,
    });
    res.status(201).json(result);
  })
);

// ---------- Counts for the sidebar ----------
router.get(
  "/emails/counts",
  asyncHandler(async (req: AuthedRequest, res) => {
    const [scheduled, sent] = await Promise.all([
      prisma.emailJob.count({ where: { userId: req.userId, status: { in: SCHEDULED } } }),
      prisma.emailJob.count({ where: { userId: req.userId, status: { in: SENT } } }),
    ]);
    res.json({ scheduled, sent });
  })
);

// ---------- List / search ----------
const listSchema = z.object({
  type: z.enum(["scheduled", "sent"]),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().trim().optional(),
});

router.get(
  "/emails",
  asyncHandler(async (req: AuthedRequest, res) => {
    const { type, page, pageSize, q } = listSchema.parse(req.query);
    const statuses = type === "scheduled" ? SCHEDULED : SENT;
    const orderBy: Prisma.EmailJobOrderByWithRelationInput[] =
      type === "scheduled" ? [{ scheduledAt: "asc" }] : [{ sentAt: "desc" }, { updatedAt: "desc" }];

    let where: Prisma.EmailJobWhereInput = { userId: req.userId, status: { in: statuses } };

    if (q) {
      try {
        // Elasticsearch: full-text + fuzzy match across recipient, subject, body, sender
        const ids = await searchEmails(req.userId!, q, statuses, 200);
        where = { ...where, id: { in: ids } };
      } catch (err) {
        // Fallback keeps the UI working if ES is down
        log.warn("ES search failed, falling back to SQL", (err as Error).message);
        where = {
          ...where,
          OR: [
            { recipient: { contains: q, mode: "insensitive" } },
            { subject: { contains: q, mode: "insensitive" } },
          ],
        };
      }
    }

    const [total, rows] = await Promise.all([
      prisma.emailJob.count({ where }),
      prisma.emailJob.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: listSelect,
      }),
    ]);
    res.json({
      items: rows.map(({ body, ...r }) => ({ ...r, preview: truncate(body) })),
      total,
      page,
      pageSize,
    });
  })
);

router.get(
  "/emails/:id",
  asyncHandler(async (req: AuthedRequest, res) => {
    const email = await prisma.emailJob.findFirst({
      where: { id: req.params.id, userId: req.userId },
      include: { sender: { select: { name: true, email: true } } },
    });
    if (!email) return res.status(404).json({ error: "Email not found" });
    res.json(email);
  })
);

export default router;
