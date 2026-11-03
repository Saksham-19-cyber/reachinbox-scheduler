import { Router } from "express";
import { OAuth2Client } from "google-auth-library";
import { z } from "zod";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../middleware/errors";
import { AuthedRequest, requireAuth, signSession } from "../middleware/auth";

const router = Router();
const google = new OAuth2Client(env.GOOGLE_CLIENT_ID);

/**
 * The frontend completes Google OAuth (NextAuth) and sends us the Google ID token.
 * We verify its signature + audience with Google, upsert the user, and issue our own session JWT.
 */
router.post(
  "/google",
  asyncHandler(async (req, res) => {
    const { idToken } = z.object({ idToken: z.string().min(10) }).parse(req.body);
    const ticket = await google.verifyIdToken({ idToken, audience: env.GOOGLE_CLIENT_ID }).catch(() => null);
    const p = ticket?.getPayload();
    if (!p?.sub || !p.email) return res.status(401).json({ error: "Invalid Google token" });

    const user = await prisma.user.upsert({
      where: { googleId: p.sub },
      update: { name: p.name ?? p.email, avatarUrl: p.picture, email: p.email },
      create: { googleId: p.sub, email: p.email, name: p.name ?? p.email, avatarUrl: p.picture },
    });
    res.json({ token: signSession(user.id), user });
  })
);

router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json(user);
  })
);

export default router;
