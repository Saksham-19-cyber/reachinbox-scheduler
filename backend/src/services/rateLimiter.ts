import { redis } from "../lib/redis";
import { env } from "../config/env";

const HOUR_MS = 60 * 60 * 1000;

export const hourWindow = (ts = Date.now()) => Math.floor(ts / HOUR_MS);
export const windowStart = (window: number) => window * HOUR_MS;

/**
 * Atomically check + reserve one send slot in the current hour window for BOTH:
 *   - the sender account   (limit = MAX_EMAILS_PER_HOUR_PER_SENDER, from env)
 *   - the campaign         (limit = hourly limit the user set in Compose)
 * Counters only increment when both are under their limits, so concurrent workers on
 * any number of instances can never overshoot. Keys expire after the window passes.
 *
 * Returns 0 = allowed, 1 = sender limit hit, 2 = campaign limit hit.
 */
const RESERVE_LUA = `
local senderCount = tonumber(redis.call('GET', KEYS[1]) or '0')
local campaignCount = tonumber(redis.call('GET', KEYS[2]) or '0')
if senderCount >= tonumber(ARGV[1]) then return 1 end
if campaignCount >= tonumber(ARGV[2]) then return 2 end
redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ARGV[3])
redis.call('INCR', KEYS[2])
redis.call('EXPIRE', KEYS[2], ARGV[3])
return 0
`;

export type ReserveResult = "ok" | "sender_limit" | "campaign_limit";

export async function reserveSendSlot(
  senderId: string,
  campaignId: string,
  campaignHourlyLimit: number
): Promise<{ result: ReserveResult; window: number }> {
  const window = hourWindow();
  const res = (await redis.eval(
    RESERVE_LUA,
    2,
    `rl:sender:${senderId}:${window}`,
    `rl:campaign:${campaignId}:${window}`,
    env.MAX_EMAILS_PER_HOUR_PER_SENDER,
    campaignHourlyLimit,
    2 * 3600
  )) as number;
  return { result: res === 0 ? "ok" : res === 1 ? "sender_limit" : "campaign_limit", window };
}

/**
 * When a limit is hit, the job is pushed into the next hour window. Each overflowing job
 * takes a ticket from a Redis counter for that (scope, window) so jobs are re-spaced in the
 * order they hit the limit (which is their original schedule order), MIN_DELAY apart.
 */
export async function nextWindowSlot(scopeKey: string, currentWindow: number): Promise<number> {
  const next = currentWindow + 1;
  const key = `rl:overflow:${scopeKey}:${next}`;
  const ticket = await redis.incr(key);
  await redis.expire(key, 3 * 3600);
  const gap = Math.max(env.MIN_DELAY_BETWEEN_EMAILS_MS, 250);
  return windowStart(next) + (ticket - 1) * gap;
}

/** Returns true only for the first caller in a window → one Slack alert per sender per hour. */
export async function shouldNotifyLimit(scopeKey: string, window: number): Promise<boolean> {
  const ok = await redis.set(`rl:notified:${scopeKey}:${window}`, "1", "EX", 2 * 3600, "NX");
  return ok === "OK";
}

export async function getSenderUsage(senderId: string) {
  const v = await redis.get(`rl:sender:${senderId}:${hourWindow()}`);
  return Number(v ?? 0);
}
