import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";

export interface AuthedRequest extends Request {
  userId?: string;
}

export const signSession = (userId: string) => jwt.sign({ uid: userId }, env.JWT_SECRET, { expiresIn: "7d" });

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return res.status(401).json({ error: "Not authenticated" });
  try {
    const payload = jwt.verify(header.slice(7), env.JWT_SECRET) as { uid?: string };
    if (!payload.uid) throw new Error("bad token");
    req.userId = payload.uid;
    next();
  } catch {
    res.status(401).json({ error: "Session expired, please log in again" });
  }
}
