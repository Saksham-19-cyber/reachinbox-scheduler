/**
 * Schedules N emails for the same moment to demonstrate rate limiting under load.
 *
 *   npm run load-test -- you@gmail.com 1000 20
 *     arg1: email of a user who has logged in once (owner of the campaign)
 *     arg2: number of recipients (default 1000)
 *     arg3: campaign hourly limit (default 20, low so the limit trips quickly)
 *
 * Recipients are fake @example.com addresses; Ethereal captures everything, nothing is delivered.
 */
import { prisma } from "../src/lib/prisma";
import { redis } from "../src/lib/redis";
import { scheduleCampaign } from "../src/services/scheduler";
import { emailQueue } from "../src/queues/emailQueue";

async function main() {
  const [email, nArg, limitArg] = process.argv.slice(2);
  if (!email) throw new Error("Usage: npm run load-test -- <your-login-email> [count] [hourlyLimit]");
  const n = Number(nArg ?? 1000);
  const hourlyLimit = Number(limitArg ?? 20);

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw new Error(`No user ${email} — log in through the dashboard once first`);
  const sender = await prisma.sender.findFirst({ orderBy: { createdAt: "asc" } });
  if (!sender) throw new Error("No senders — start the API once so it creates Ethereal senders");

  const recipients = Array.from({ length: n }, (_, i) => `lead${i + 1}@example.com`);
  const t0 = Date.now();
  const res = await scheduleCampaign(user.id, {
    senderId: sender.id,
    subject: `Load test — ${n} emails at once`,
    body: "<p>Hi there,</p><p>This is a load-test email from the ReachInbox scheduler.</p>",
    recipients,
    startTime: new Date(Date.now() + 5_000),
    delayBetweenEmailsMs: 0, // all due at the same moment
    hourlyLimit,
  });
  console.log(`Scheduled ${res.count} emails in ${Date.now() - t0}ms (campaign ${res.campaignId}).`);
  console.log(`Expect ${hourlyLimit} sends this hour, the rest moved to following hour windows + a Slack alert.`);
  await emailQueue.close();
  await redis.quit();
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
