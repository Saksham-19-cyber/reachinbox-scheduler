import IORedis from "ioredis";
import { env } from "../config/env";

/**
 * BullMQ requires maxRetriesPerRequest = null on its connections.
 * One shared connection is used for queues + our own rate-limit counters.
 */
export const redis = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });

export const createRedisConnection = () =>
  new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });
