import { Router } from "express";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../middleware/errors";
import { AuthedRequest, requireAuth } from "../middleware/auth";
import { buildInstallUrl, completeOAuth, notifyUser, slackConfigured, verifyState } from "../services/slack";
import { logger } from "../lib/logger";

const log = logger("slack");
const router = Router();

// Browser navigations can't carry our Bearer token, so the frontend asks for a signed URL first.
router.post(
  "/install-url",
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    if (!slackConfigured()) return res.status(503).json({ error: "Slack app credentials are not configured" });
    res.json({ url: buildInstallUrl(req.userId!) });
  })
);

// Slack redirects here after the user approves (or cancels).
router.get(
  "/callback",
  asyncHandler(async (req, res) => {
    const back = (status: string) => res.redirect(`${env.FRONTEND_URL}/scheduled?slack=${status}`);
    const { code, state, error } = req.query as Record<string, string | undefined>;
    if (error || !code || !state) return back("cancelled");
    try {
      const userId = verifyState(state);
      await completeOAuth(userId, code);
      await notifyUser(userId, ":white_check_mark: *ReachInbox scheduler connected.* You'll get an alert here whenever a sender hits its hourly limit.");
      back("connected");
    } catch (err) {
      log.warn("Slack OAuth callback failed", (err as Error).message);
      back("error");
    }
  })
);

router.get(
  "/status",
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const s = await prisma.slackIntegration.findUnique({
      where: { userId: req.userId },
      select: { teamName: true, channel: true, createdAt: true },
    });
    res.json({ configured: slackConfigured(), connected: Boolean(s), ...s });
  })
);

router.post(
  "/test",
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const ok = await notifyUser(req.userId!, ":bell: Test notification from ReachInbox scheduler.");
    if (!ok) return res.status(400).json({ error: "Slack is not connected" });
    res.json({ ok });
  })
);

router.delete(
  "/",
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    await prisma.slackIntegration.deleteMany({ where: { userId: req.userId } });
    res.json({ ok: true });
  })
);

export default router;
