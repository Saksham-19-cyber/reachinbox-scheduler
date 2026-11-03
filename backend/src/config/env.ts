import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().default(4000),
  FRONTEND_URL: z.string().default("http://localhost:3000"),
  BACKEND_URL: z.string().default("http://localhost:4000"),
  JWT_SECRET: z.string().min(8),

  DATABASE_URL: z.string(),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  ELASTICSEARCH_URL: z.string().default("http://localhost:9200"),
  ELASTICSEARCH_INDEX: z.string().default("emails"),

  GOOGLE_CLIENT_ID: z.string(),

  SLACK_CLIENT_ID: z.string().default(""),
  SLACK_CLIENT_SECRET: z.string().default(""),

  ETHEREAL_SENDERS: z.string().default(""),
  ETHEREAL_SENDER_COUNT: z.coerce.number().int().min(1).default(2),

  WORKER_CONCURRENCY: z.coerce.number().int().min(1).default(5),
  MIN_DELAY_BETWEEN_EMAILS_MS: z.coerce.number().int().min(0).default(2000),
  MAX_EMAILS_PER_HOUR_PER_SENDER: z.coerce.number().int().min(1).default(200),
  MAX_CAMPAIGN_HOURLY_LIMIT: z.coerce.number().int().min(1).default(1000),
  MAX_RECIPIENTS_PER_REQUEST: z.coerce.number().int().min(1).default(5000),

  BULL_BOARD_USER: z.string().default("admin"),
  BULL_BOARD_PASS: z.string().default("admin"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment variables:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
