import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { logger } from "../lib/logger";

const log = logger("slack");
const REDIRECT_URI = () => `${env.BACKEND_URL}/api/slack/callback`;

export const slackConfigured = () => Boolean(env.SLACK_CLIENT_ID && env.SLACK_CLIENT_SECRET);

/** Build the Slack OAuth v2 authorize URL. `state` is a short-lived signed JWT carrying the userId. */
export function buildInstallUrl(userId: string) {
  const state = jwt.sign({ uid: userId, purpose: "slack_oauth" }, env.JWT_SECRET, { expiresIn: "10m" });
  const params = new URLSearchParams({
    client_id: env.SLACK_CLIENT_ID,
    scope: "incoming-webhook",
    redirect_uri: REDIRECT_URI(),
    state,
  });
  return `https://slack.com/oauth/v2/authorize?${params}`;
}

export function verifyState(state: string): string {
  const payload = jwt.verify(state, env.JWT_SECRET) as { uid: string; purpose: string };
  if (payload.purpose !== "slack_oauth") throw new Error("bad state");
  return payload.uid;
}

interface SlackOAuthResponse {
  ok: boolean;
  error?: string;
  access_token: string;
  team: { id: string; name: string };
  incoming_webhook?: { channel: string; url: string };
}

/** Exchange the OAuth code and persist the webhook for this user (replaces any previous one). */
export async function completeOAuth(userId: string, code: string) {
  const res = await fetch("https://slack.com/api/oauth.v2.access", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.SLACK_CLIENT_ID,
      client_secret: env.SLACK_CLIENT_SECRET,
      code,
      redirect_uri: REDIRECT_URI(),
    }),
  });
  const data = (await res.json()) as SlackOAuthResponse;
  if (!data.ok || !data.incoming_webhook) throw new Error(data.error ?? "Slack OAuth failed");

  const fields = {
    teamId: data.team.id,
    teamName: data.team.name,
    channel: data.incoming_webhook.channel,
    webhookUrl: data.incoming_webhook.url,
    accessToken: data.access_token,
  };
  await prisma.slackIntegration.upsert({
    where: { userId },
    update: fields,
    create: { userId, ...fields },
  });
}

async function postToWebhook(url: string, payload: object) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Slack webhook ${res.status}: ${await res.text()}`);
}

/**
 * Looked up from the DB on every call (never cached), so connecting / disconnecting
 * takes effect immediately with no redeploy. No integration → silently no-op.
 */
export async function notifyUser(userId: string, text: string, fields: Record<string, string> = {}) {
  const integration = await prisma.slackIntegration.findUnique({ where: { userId } });
  if (!integration) return false;
  try {
    await postToWebhook(integration.webhookUrl, {
      text,
      blocks: [
        { type: "section", text: { type: "mrkdwn", text } },
        ...(Object.keys(fields).length
          ? [
              {
                type: "section",
                fields: Object.entries(fields).map(([k, v]) => ({ type: "mrkdwn", text: `*${k}*\n${v}` })),
              },
            ]
          : []),
      ],
    });
    return true;
  } catch (err) {
    // Webhook revoked from Slack's side → treat as disconnected rather than failing the job.
    log.warn(`Slack notify failed for user ${userId}`, (err as Error).message);
    return false;
  }
}
