import { Client } from "@elastic/elasticsearch";
import type { EmailJob } from "@prisma/client";
import { env } from "../config/env";
import { logger } from "../lib/logger";

const log = logger("search");
export const es = new Client({ node: env.ELASTICSEARCH_URL });
const INDEX = env.ELASTICSEARCH_INDEX;

const stripHtml = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

const toDoc = (e: EmailJob & { senderEmail?: string }) => ({
  id: e.id,
  userId: e.userId,
  campaignId: e.campaignId,
  senderId: e.senderId,
  senderEmail: e.senderEmail,
  recipient: e.recipient,
  subject: e.subject,
  body: stripHtml(e.body),
  status: e.status,
  scheduledAt: e.scheduledAt,
  sentAt: e.sentAt,
});

export async function ensureIndex() {
  try {
    const exists = await es.indices.exists({ index: INDEX });
    if (exists) return;
    await es.indices.create({
      index: INDEX,
      mappings: {
        properties: {
          id: { type: "keyword" },
          userId: { type: "keyword" },
          campaignId: { type: "keyword" },
          senderId: { type: "keyword" },
          senderEmail: { type: "keyword" },
          recipient: {
            type: "text",
            analyzer: "simple",
            fields: { keyword: { type: "keyword" } },
          },
          subject: { type: "text" },
          body: { type: "text" },
          status: { type: "keyword" },
          scheduledAt: { type: "date" },
          sentAt: { type: "date" },
        },
      },
    });
    log.info(`Created index "${INDEX}"`);
  } catch (err) {
    log.warn("Elasticsearch unavailable — search disabled until it comes up", (err as Error).message);
  }
}

/** Indexing is best-effort: Postgres is the source of truth, search must never block sending. */
export async function indexEmails(emails: (EmailJob & { senderEmail?: string })[]) {
  if (!emails.length) return;
  try {
    const CHUNK = 1000;
    for (let i = 0; i < emails.length; i += CHUNK) {
      const ops = emails
        .slice(i, i + CHUNK)
        .flatMap((e) => [{ index: { _index: INDEX, _id: e.id } }, toDoc(e)]);
      await es.bulk({ operations: ops, refresh: false });
    }
  } catch (err) {
    log.warn("Bulk index failed", (err as Error).message);
  }
}

export async function updateEmailDoc(id: string, partial: Partial<ReturnType<typeof toDoc>>) {
  try {
    await es.update({ index: INDEX, id, doc: partial, retry_on_conflict: 3 });
  } catch (err) {
    log.warn(`Index update failed for ${id}`, (err as Error).message);
  }
}

export async function searchEmails(userId: string, q: string, statuses?: string[], size = 50) {
  const result = await es.search<ReturnType<typeof toDoc>>({
    index: INDEX,
    size,
    query: {
      bool: {
        filter: [
          { term: { userId } },
          ...(statuses?.length ? [{ terms: { status: statuses } }] : []),
        ],
        must: [
          {
            multi_match: {
              query: q,
              fields: ["recipient^3", "subject^2", "body", "senderEmail"],
              type: "bool_prefix",
              fuzziness: "AUTO",
            },
          },
        ],
      },
    },
    sort: [{ _score: {order: "desc"}}, { scheduledAt: {order: "desc"} }],
  });
  return result.hits.hits.map((h) => h._source!.id);
}
