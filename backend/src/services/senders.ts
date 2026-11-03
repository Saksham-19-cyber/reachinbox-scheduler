import nodemailer, { Transporter } from "nodemailer";
import type { Sender } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { logger } from "../lib/logger";

const log = logger("senders");
const DEFAULT_NAMES = ["Oliver Brown", "Amanda Clark", "Sarah Wilson", "John Smith"];

/**
 * Make sure there are Ethereal sender accounts in the DB.
 * Uses ETHEREAL_SENDERS if provided, else creates fresh Ethereal test accounts once.
 */
export async function ensureSenders() {
  if (env.ETHEREAL_SENDERS.trim()) {
    const list = JSON.parse(env.ETHEREAL_SENDERS) as { name?: string; user: string; pass: string }[];
    for (const [i, s] of list.entries()) {
      await prisma.sender.upsert({
        where: { email: s.user },
        update: { smtpPass: s.pass, name: s.name ?? DEFAULT_NAMES[i % DEFAULT_NAMES.length] },
        create: {
          name: s.name ?? DEFAULT_NAMES[i % DEFAULT_NAMES.length],
          email: s.user,
          smtpHost: "smtp.ethereal.email",
          smtpPort: 587,
          smtpUser: s.user,
          smtpPass: s.pass,
        },
      });
    }
    return;
  }

  process.env.ETHEREAL_CACHE = "no";
  const existing = await prisma.sender.count();
  for (let i = existing; i < env.ETHEREAL_SENDER_COUNT; i++) {
    const acc = await nodemailer.createTestAccount();
    if (await prisma.sender.findUnique({ where: { email: acc.user } })) continue;
    await prisma.sender.create({
      data: {
        name: DEFAULT_NAMES[i % DEFAULT_NAMES.length],
        email: acc.user,
        smtpHost: acc.smtp.host,
        smtpPort: acc.smtp.port,
        smtpUser: acc.user,
        smtpPass: acc.pass,
      },
    });
    log.info(`Created Ethereal sender ${acc.user} (login at https://ethereal.email with pass ${acc.pass})`);
  }
}

// One pooled transporter per sender, reused across jobs in this process.
const transporters = new Map<string, Transporter>();

export function getTransporter(sender: Sender): Transporter {
  let t = transporters.get(sender.id);
  if (!t) {
    t = nodemailer.createTransport({
      host: sender.smtpHost,
      port: sender.smtpPort,
      secure: sender.smtpPort === 465,
      auth: { user: sender.smtpUser, pass: sender.smtpPass },
      pool: true,
      maxConnections: 3,
    });
    transporters.set(sender.id, t);
  }
  return t;
}

export async function sendViaEthereal(
  sender: Sender,
  opts: { emailJobId: string; to: string; subject: string; html: string }
) {
  const info = await getTransporter(sender).sendMail({
    from: `"${sender.name}" <${sender.email}>`,
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
    // Deterministic Message-ID: a duplicate delivery would be recognisable downstream.
    messageId: `<${opts.emailJobId}@reachinbox.scheduler>`,
  });
  return { messageId: info.messageId as string, previewUrl: nodemailer.getTestMessageUrl(info) || null };
}
